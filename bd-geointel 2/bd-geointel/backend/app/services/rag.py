import json
import re
import unicodedata
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.models.intelligence import (
    AttributeDefinition,
    ClaimEvidence,
    District,
    DistrictContentCitation,
    DistrictContentDraft,
    GeographicAlias,
    ObservationEvidence,
    PublishedObservation,
    Source,
    SourceEvidence,
    Unit,
)


def _normalize(value: str) -> str:
    return re.sub(
        r"\s+",
        " ",
        unicodedata.normalize("NFC", str(value)).lower(),
    ).strip()


def _district_matches(db: Session, query: str, district_code: str | None) -> list[District]:
    if district_code:
        district = db.scalar(select(District).where(District.code == district_code))
        return [district] if district else []

    normalized_query = _normalize(query)
    districts = db.scalars(select(District).order_by(District.name)).all()
    matches = []
    for district in districts:
        terms = {_normalize(district.name), _normalize(district.code)}
        terms.update(
            _normalize(alias.name)
            for alias in db.scalars(
                select(GeographicAlias).where(GeographicAlias.district_id == district.id)
            ).all()
        )
        if any(term and re.search(rf"(?<!\w){re.escape(term)}(?!\w)", normalized_query) for term in terms):
            matches.append(district)
    return matches


def _score(text: str, query_terms: set[str]) -> int:
    normalized = _normalize(text)
    return sum(1 for term in query_terms if term in normalized)


def retrieve_context(
    db: Session,
    *,
    query: str,
    district_code: str | None = None,
    limit: int = 6,
) -> tuple[list[District], list[dict[str, Any]]]:
    districts = _district_matches(db, query, district_code)
    district_ids = {district.id for district in districts}
    query_terms = {
        term for term in re.findall(r"[a-zA-Z0-9\u0980-\u09ff]+", _normalize(query))
        if len(term) >= 3
    }
    contexts: list[dict[str, Any]] = []

    observation_rows = db.execute(
        select(PublishedObservation, District, AttributeDefinition, Unit, Source)
        .join(District, District.id == PublishedObservation.district_id)
        .join(AttributeDefinition, AttributeDefinition.id == PublishedObservation.attribute_id)
        .outerjoin(Unit, Unit.id == PublishedObservation.unit_id)
        .join(Source, Source.id == PublishedObservation.source_id)
        .where(
            PublishedObservation.status == "published",
            Source.verification_status == "verified",
        )
        .limit(500)
    ).all()

    for observation, district, attribute, unit, source in observation_rows:
        if district_ids and district.id not in district_ids:
            continue
        evidence_rows = db.execute(
            select(ClaimEvidence)
            .join(
                ObservationEvidence,
                ObservationEvidence.evidence_id == ClaimEvidence.id,
            )
            .where(ObservationEvidence.observation_id == observation.id)
            .order_by(ClaimEvidence.created_at)
            .limit(3)
        ).scalars().all()
        period = ""
        if observation.period_start:
            period = f" for {observation.period_start.year}"
        unit_text = f" {unit.symbol}" if unit and unit.symbol else ""
        text = (
            f"{district.name}: {attribute.name} is {observation.value}{unit_text}{period}. "
            " ".join(item.quotation for item in evidence_rows)
        )
        score = _score(text, query_terms)
        if districts and district.id in district_ids:
            score += 2
        for evidence in evidence_rows:
            contexts.append({
                "citation_id": f"observation:{observation.id}",
                "record_type": "observation",
                "district_code": district.code,
                "district_name": district.name,
                "text": text,
                "quote": evidence.quotation,
                "source_id": str(source.id),
                "source_title": source.title,
                "source_url": source.url,
                "page_number": evidence.page_number,
                "sheet_name": evidence.sheet_name,
                "cell_coordinate": evidence.cell_coordinate,
                "_score": score,
            })

    draft_rows = db.execute(
        select(DistrictContentDraft, District)
        .join(District, District.id == DistrictContentDraft.district_id)
        .where(DistrictContentDraft.status == "published")
        .limit(500)
    ).all()
    for draft, district in draft_rows:
        if district_ids and district.id not in district_ids:
            continue
        citation_rows = db.execute(
            select(DistrictContentCitation, SourceEvidence, Source)
            .join(SourceEvidence, SourceEvidence.id == DistrictContentCitation.evidence_id)
            .join(Source, Source.id == SourceEvidence.source_id)
            .where(
                DistrictContentCitation.content_id == draft.id,
                Source.verification_status == "verified",
            )
        ).all()
        for _citation, evidence, source in citation_rows:
            text = f"{district.name}: {draft.title}. {draft.body}"
            score = _score(text + " " + evidence.quotation, query_terms)
            if districts and district.id in district_ids:
                score += 2
            contexts.append({
                "citation_id": f"content:{draft.id}",
                "record_type": "district_content",
                "district_code": district.code,
                "district_name": district.name,
                "text": text,
                "quote": evidence.quotation,
                "source_id": str(source.id),
                "source_title": source.title,
                "source_url": source.url,
                "page_number": evidence.page_number,
                "sheet_name": evidence.sheet_name,
                "cell_coordinate": None,
                "_score": score,
            })

    contexts.sort(key=lambda item: item["_score"], reverse=True)
    selected = [item for item in contexts if item["_score"] > 0][:limit]
    for item in selected:
        item.pop("_score", None)
    return districts, selected


def answer_grounded_question(
    *,
    query: str,
    districts: list[District],
    contexts: list[dict[str, Any]],
    settings: Settings | None = None,
) -> dict[str, Any]:
    if not contexts:
        return {
            "answer": "I don't have verified published data for that question.",
            "citations": [],
            "district_ids": [str(district.id) for district in districts],
            "confidence": "none",
            "refused": True,
        }

    evidence = [
        {
            "citation_id": item["citation_id"],
            "text": item["text"],
            "quote": item["quote"],
            "source_title": item["source_title"],
        }
        for item in contexts
    ]
    current_settings = settings or get_settings()
    if current_settings.ai_base_url and current_settings.ai_api_key and current_settings.ai_model:
        endpoint = current_settings.ai_base_url.rstrip("/")
        if not endpoint.endswith("/chat/completions"):
            endpoint = f"{endpoint}/chat/completions"
        request_body = {
            "model": current_settings.ai_model,
            "temperature": 0,
            "max_tokens": 800,
            "response_format": {"type": "json_object"},
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Answer only from the supplied published evidence. "
                        "Never add facts or sources. Return JSON with answer and "
                        "citation_ids, where citation_ids contains only supplied citation IDs."
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(
                        {"question": query, "evidence": evidence},
                        ensure_ascii=False,
                    ),
                },
            ],
        }
        try:
            response = httpx.post(
                endpoint,
                headers={
                    "Authorization": f"Bearer {current_settings.ai_api_key.get_secret_value()}",
                    "Content-Type": "application/json",
                },
                json=request_body,
                timeout=30,
            )
            response.raise_for_status()
            payload = response.json()
            generated = json.loads(payload["choices"][0]["message"]["content"])
            valid_ids = {item["citation_id"] for item in contexts}
            cited_ids = generated.get("citation_ids")
            if (
                not isinstance(generated.get("answer"), str)
                or not generated["answer"].strip()
                or not isinstance(cited_ids, list)
                or not cited_ids
                or not all(isinstance(item, str) and item in valid_ids for item in cited_ids)
            ):
                raise ValueError("Invalid grounded answer")
            citations = [
                item for item in contexts
                if item["citation_id"] in set(cited_ids)
            ]
            return {
                "answer": generated["answer"].strip(),
                "citations": citations,
                "district_ids": [str(district.id) for district in districts],
                "confidence": "grounded",
                "refused": False,
            }
        except (httpx.HTTPError, KeyError, IndexError, json.JSONDecodeError, TypeError, ValueError):
            pass

    unique_citations = []
    seen = set()
    for item in contexts:
        if item["citation_id"] in seen:
            continue
        seen.add(item["citation_id"])
        unique_citations.append(item)
    answer = "\n".join(
        f"{item['district_name']}: {item['text']} [{item['citation_id']}]"
        for item in unique_citations[:4]
    )
    return {
        "answer": answer,
        "citations": unique_citations,
        "district_ids": [str(district.id) for district in districts],
        "confidence": "grounded",
        "refused": False,
    }
