import { useEffect, useMemo, useState } from 'react';
import { FileText, MapPin, Share2, X } from 'lucide-react';
import { calculateRank, findConflict, formatMetricValue } from './mapUtils';
import SourceBadge from './SourceBadge';
import ConflictPopover from './ConflictPopover';
import Timeline from './Timeline';
import { getDistrictMapString } from './strings';

const TABS = ['Overview', 'Statistics', 'History & Events', 'Sources'];

function readLastTab() {
  try {
    const saved = window.localStorage.getItem('bd-geointel:zilla-detail-tab');
    return TABS.includes(saved) ? saved : TABS[0];
  } catch {
    return TABS[0];
  }
}

function FactCard({ definition, value, source, conflict, sourcesById }) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-700 bg-slate-800/60 p-3">
      <p className="text-xs text-slate-400">{definition.label}</p>
      <p className="mt-1 break-words text-lg font-semibold text-white">
        {value ? formatMetricValue(value.value, definition) : 'Data not available'}
      </p>
      {value && <p className="mt-1 text-[11px] text-slate-400">{value.year || value.valid_from || 'Year not supplied'}</p>}
      <div className="mt-2">
        {value ? (
          <SourceBadge source={source} value={value} />
        ) : (
          <span className="text-[11px] text-slate-500">No verified record</span>
        )}
      </div>
      {value?.citation && (
        <p className="mt-2 text-xs leading-relaxed text-slate-400">{value.citation}</p>
      )}
      {value?.source_url && (
        <a className="mt-1 block break-all text-xs text-sky-300 underline" href={value.source_url} target="_blank" rel="noreferrer">
          View source
        </a>
      )}
      <div className="mt-2">
        <ConflictPopover conflict={conflict} definition={definition} sourcesById={sourcesById} />
      </div>
    </article>
  );
}

function OverviewTab({ zilla, definitions, values, sourcesById, conflicts, allZillas, valuesByCode, districtContent, language }) {
  const valuesByKey = new Map(values.map((value) => [value.attribute_key, value]));
  const latestUpdatedAt = values.map((value) => value.verified_at).filter(Boolean).sort().at(-1);
  const populationDefinition = definitions.find(({ key }) => key === 'population_total');
  const populationValue = valuesByKey.get('population_total');
  const overviews = districtContent.filter((item) => item.content_type === 'overview');
  const localizedOverviews = overviews.filter((item) => item.language === language);
  const visibleOverviews = localizedOverviews.length
    ? localizedOverviews
    : overviews.filter((item) => item.language === 'en');
  const populationRank = useMemo(() => {
    if (!populationValue) return null;
    const ranked = allZillas
      .map((item) => (valuesByCode[item.bbs_code] || [])
        .find((value) => value.attribute_key === 'population_total' && value.status === 'verified'))
      .filter(Boolean)
      .map((value) => ({ id: value.id, value: Number(value.value) }));
    return calculateRank(ranked, populationValue.id);
  }, [allZillas, populationValue, valuesByCode]);

  return (
    <div className="space-y-4">
      <section aria-label="District overview">
        <h3 className="mb-2 text-sm font-semibold text-white">Verified key facts</h3>
        {definitions.length === 0 ? (
          <p className="rounded-xl border border-slate-800 p-4 text-sm text-slate-400">No metric definitions are available.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {definitions.map((definition) => (
              <FactCard
                key={definition.key}
                definition={definition}
                value={valuesByKey.get(definition.key)}
                source={sourcesById.get(valuesByKey.get(definition.key)?.source_id)}
                conflict={findConflict(conflicts, zilla.bbs_code, definition.key)}
                sourcesById={sourcesById}
              />
            ))}
          </div>
        )}
      </section>
      {populationDefinition && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <h3 className="text-xs font-semibold text-slate-200">Population rank</h3>
          <p className="mt-1 text-sm text-slate-400">
            {populationRank
              ? `${populationRank.rank}${populationRank.rank === 1 ? 'st' : populationRank.rank === 2 ? 'nd' : populationRank.rank === 3 ? 'rd' : 'th'} of ${populationRank.total} districts`
              : 'Rank unavailable until verified population records exist.'}
          </p>
          {populationRank && (
            <div className="mt-2 h-2 rounded-full bg-slate-700" role="img" aria-label={`Population rank ${populationRank.rank} of ${populationRank.total}`}>
              <div className="h-full rounded-full bg-emerald-400" style={{ width: `${(1 - (populationRank.rank - 1) / populationRank.total) * 100}%` }} />
            </div>
          )}
        </section>
      )}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <h3 className="text-xs font-semibold text-slate-200">District overview</h3>
        {visibleOverviews.length > 0 ? visibleOverviews.map((item) => (
          <article key={item.id} className="mt-3 border-t border-slate-800 pt-3">
            <h4 className="text-sm font-medium text-slate-100">{item.title}</h4>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{item.body}</p>
            <p className="mt-2 text-[10px] text-slate-500">Human-reviewed · {item.reviewed_at || 'review date not supplied'}</p>
            {item.citations.map((citation) => (
              <p key={citation.evidence_id} className="mt-2 text-xs text-slate-400">
                “{citation.quote}” — {citation.source.name}
                {citation.source.base_url && <> · <a className="text-sky-300 underline" href={citation.source.base_url} target="_blank" rel="noreferrer">Source</a></>}
              </p>
            ))}
          </article>
        )) : (
          <p className="mt-1 text-sm leading-relaxed text-slate-400">
            {zilla.summary || 'No verified district summary or overview has been added yet.'}
          </p>
        )}
      </section>
      <p className="text-[11px] text-slate-500">
        Last updated: {latestUpdatedAt || 'No verified facts recorded'}
      </p>
    </div>
  );
}

function StatisticsTab({ definitions, values, sourcesById, conflicts, onMetricSelect, districtContent, language }) {
  const groups = new Map();
  const statistics = districtContent.filter((item) => item.content_type === 'statistics');
  const localizedStatistics = statistics.filter((item) => item.language === language);
  const visibleStatistics = localizedStatistics.length
    ? localizedStatistics
    : statistics.filter((item) => item.language === 'en');
  for (const definition of definitions) {
    const group = definition.group || 'Other indicators';
    groups.set(group, [...(groups.get(group) || []), definition]);
  }

  return (
    <div className="space-y-3">
      {visibleStatistics.map((item) => (
        <article key={item.id} className="rounded-xl border border-indigo-500/20 bg-indigo-950/10 p-3">
          <h3 className="text-sm font-semibold text-white">{item.title}</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{item.body}</p>
          <p className="mt-2 text-[10px] text-slate-500">Human-reviewed narrative; numeric indicators below require verified records.</p>
          {item.citations.map((citation) => (
            <p key={citation.evidence_id} className="mt-2 text-xs text-slate-400">
              “{citation.quote}” — {citation.source.name}
              {citation.source.base_url && <> · <a className="text-sky-300 underline" href={citation.source.base_url} target="_blank" rel="noreferrer">Source</a></>}
            </p>
          ))}
        </article>
      ))}
      {[...groups.entries()].map(([group, items]) => (
        <details key={group} open className="rounded-xl border border-slate-800 bg-slate-900/60">
          <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
            {group}
          </summary>
          <div className="space-y-2 border-t border-slate-800 p-3">
            {items.map((definition) => {
              const records = values.filter((value) => value.attribute_key === definition.key);
              const series = [...records]
                .filter((value) => Number.isFinite(Number(value.value)))
                .sort((first, second) => String(first.valid_from || first.year || '').localeCompare(String(second.valid_from || second.year || '')));
              const sparkline = series.length > 1
                ? series.map((value) => Number(value.value))
                : [];
              const min = sparkline.length ? Math.min(...sparkline) : 0;
              const max = sparkline.length ? Math.max(...sparkline) : 1;
              const points = sparkline.map((value, index) => {
                const x = (index / (sparkline.length - 1)) * 100;
                const y = 30 - ((value - min) / ((max - min) || 1)) * 26;
                return `${x},${y}`;
              }).join(' ');
              return (
                <button
                  key={definition.key}
                  type="button"
                  onClick={() => onMetricSelect(definition.key)}
                  className="block min-h-11 w-full rounded-lg border border-slate-800 p-3 text-left hover:border-emerald-500/50 hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-100">{definition.label}</span>
                    <span className="text-xs text-emerald-300">Map this metric</span>
                  </span>
                  {records.length > 0 ? records.map((value) => (
                    <span key={value.id} className="mt-2 block text-xs text-slate-300">
                      {formatMetricValue(value.value, definition)}
                      {value.valid_from && ` · ${value.valid_from}${value.valid_to ? `–${value.valid_to}` : ''}`}
                      {` · ${sourcesById.get(value.source_id)?.name || value.source_id}`}
                      {value.citation && <span className="mt-1 block text-slate-400">Citation: {value.citation}</span>}
                      {value.source_url && <a className="mt-1 block break-all text-sky-300 underline" href={value.source_url} target="_blank" rel="noreferrer">Source link</a>}
                    </span>
                  )) : <span className="mt-2 block text-xs text-slate-500">Data not available</span>}
                  {sparkline.length > 1 && (
                    <svg role="img" aria-label={`${definition.label} trend across ${sparkline.length} reported periods`} viewBox="0 0 100 32" className="mt-2 h-8 w-full">
                      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" className="text-emerald-400" />
                    </svg>
                  )}
                  <span className="mt-2 block text-xs text-slate-500">
                    Division average: not available · National average: not available
                  </span>
                  {conflicts.filter((conflict) => conflict.attribute_key === definition.key).map((conflict) => (
                    <span key={conflict.attribute_key} className="mt-2 block text-xs text-amber-300">
                      Conflicting sources recorded; review the fact card for details.
                    </span>
                  ))}
                  <span className="sr-only">Division and national averages are not available in this file set.</span>
                </button>
              );
            })}
          </div>
        </details>
      ))}
      {definitions.length === 0 && <p className="rounded-xl border border-slate-800 p-4 text-sm text-slate-400">No statistics are available yet.</p>}
    </div>
  );
}

function SourcesTab({ sources, values, events, districtContent }) {
  if (sources.length === 0) {
    return <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">No verified facts or events currently cite a source for this district.</p>;
  }
  return (
    <div className="space-y-3">
      {sources.map((source) => {
        const factCount = values.filter((value) => value.source_id === source.id).length +
          events.filter((event) => event.source_id === source.id).length +
          districtContent.filter((item) => item.citations.some((citation) => citation.source_id === source.id)).length;
        return (
          <article key={source.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <h3 className="text-sm font-semibold text-white">{source.name}</h3>
            <p className="mt-1 text-xs text-slate-300">
              {source.source_tier
                ? `${source.source_tier === 'primary' ? 'Primary' : source.source_tier === 'secondary' ? 'Secondary' : 'Unspecified'} source`
                : `Tier ${source.tier}`}
              {' · '}{source.organization || 'Publisher not supplied'} · {factCount} verified item{factCount === 1 ? '' : 's'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{source.license}</p>
            {source.attribution && <p className="mt-1 text-xs text-slate-400">{source.attribution}</p>}
            {source.base_url && <a className="mt-2 inline-block break-all text-xs text-sky-300 underline" href={source.base_url} target="_blank" rel="noreferrer">{source.base_url}</a>}
          </article>
        );
      })}
    </div>
  );
}

export default function DistrictPanel({
  zilla,
  definitions,
  values,
  events,
  districtContent = [],
  sources,
  allZillas,
  valuesByCode,
  conflicts,
  onMetricSelect,
  onClose,
  onCompare,
  language = 'en',
  embedded = false
}) {
  const [activeTab, setActiveTab] = useState(readLastTab);
  const [shareStatus, setShareStatus] = useState('');
  const sourcesById = useMemo(() => new Map(sources.map((source) => [source.id, source])), [sources]);

  useEffect(() => {
    try {
      window.localStorage.setItem('bd-geointel:zilla-detail-tab', activeTab);
    } catch {
      // Storage can be unavailable in private browsing; tab state remains usable in memory.
    }
  }, [activeTab]);

  if (!zilla) return null;

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareStatus('Link copied');
    } catch {
      setShareStatus('Clipboard unavailable. Copy the address from your browser.');
    }
  };

  const tabPanel = activeTab === 'Statistics'
    ? <StatisticsTab definitions={definitions} values={values} sourcesById={sourcesById} conflicts={conflicts} onMetricSelect={onMetricSelect} districtContent={districtContent} language={language} />
    : activeTab === 'History & Events'
      ? <Timeline events={events} sourcesById={sourcesById} />
      : activeTab === 'Sources'
        ? <SourcesTab sources={sources} values={values} events={events} districtContent={districtContent} />
        : <OverviewTab zilla={zilla} definitions={definitions} values={values} sourcesById={sourcesById} conflicts={conflicts} allZillas={allZillas} valuesByCode={valuesByCode} districtContent={districtContent} language={language} />;

  return (
    <aside aria-label={`${zilla.name_en} district details`} className={`flex min-h-0 flex-col overflow-hidden border border-slate-700 bg-slate-950/98 shadow-2xl ${embedded ? 'h-full max-h-full rounded-none' : 'max-h-[55dvh] min-h-[120px] rounded-t-2xl sm:max-h-none sm:min-h-0 sm:rounded-xl'}`}>
      <header className="sticky top-0 z-10 shrink-0 border-b border-slate-800 bg-slate-950 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-white">{zilla.name_en}</h2>
            <p lang="bn" className="font-['Hind_Siliguri'] text-base text-slate-300">{zilla.name_bn}</p>
            <p className="mt-1 text-xs text-slate-400">{zilla.division} Division · BBS {zilla.bbs_code}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close district details" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={copyShareLink} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Share link
          </button>
          {onCompare && (
            <button type="button" onClick={onCompare} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 text-xs text-indigo-200 hover:bg-indigo-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Compare
            </button>
          )}
        </div>
        {shareStatus && <p role="status" className="mt-2 text-xs text-slate-400">{shareStatus}</p>}
        <div role="tablist" aria-label="District information" className="no-scrollbar mt-3 flex gap-1 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab}
              id={`zilla-tab-${tab.toLowerCase().replaceAll(/[^a-z]+/g, '-')}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls="zilla-detail-tabpanel"
              onClick={() => setActiveTab(tab)}
              className={`min-h-11 shrink-0 rounded-lg px-3 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 ${
                activeTab === tab ? 'bg-emerald-500/15 text-emerald-200' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {tab === 'Overview' && <FileText className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />}
              {getDistrictMapString(language, tab === 'Overview'
                ? 'overview'
                : tab === 'Statistics'
                  ? 'statistics'
                  : tab === 'History & Events'
                    ? 'history'
                    : 'sources')}
            </button>
          ))}
        </div>
      </header>
      <div
        id="zilla-detail-tabpanel"
        role="tabpanel"
        aria-labelledby={`zilla-tab-${activeTab.toLowerCase().replaceAll(/[^a-z]+/g, '-')}`}
        className="min-h-0 flex-1 overflow-y-auto p-4"
        lang={language === 'bn' ? 'bn' : 'en'}
      >
        {tabPanel}
      </div>
    </aside>
  );
}
