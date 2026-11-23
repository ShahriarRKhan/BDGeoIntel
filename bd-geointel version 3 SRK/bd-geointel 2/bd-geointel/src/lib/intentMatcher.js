function normalize(value) {
  return value.normalize('NFC').toLocaleLowerCase();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsPhrase(text, phrase) {
  const normalizedPhrase = normalize(phrase.trim());
  if (!normalizedPhrase) return false;

  const pattern = new RegExp(
    `(^|[^\\p{L}\\p{N}])${escapeRegExp(normalizedPhrase)}(?=$|[^\\p{L}\\p{N}])`,
    'u'
  );
  return pattern.test(text);
}

function findDistricts(query, districts) {
  return districts.filter((district) => {
    const names = [district.id, district.name, district.bnName, ...(district.aliases || [])];
    return names.some((name) => containsPhrase(query, name));
  });
}

function inferIntent(query) {
  const mentionsCompare = /\bcompare\b|\bcomparison\b/.test(query);
  const mentionsRiver = /\brivers?\b/.test(query);
  const mentionsTourism = /\btouris(?:m|t)\b|\battractions?\b|\bspots?\b|\bhistor(?:ical|ic|y)\b|\bbeach(?:es)?\b|\bheritage\b/.test(query);
  const mentionsAgriculture = /\bagricultur(?:e|al)\b|\bmang(?:o|oes)\b|\bcrops?\b|\bproduce\b/.test(query);
  const mentionsDemographics = /\bpopulation\b|\bdensity\b|\bliteracy\b|\bdemographics?\b|\bstatistics?\b|\bstats\b|\barea\b/.test(query);

  if (mentionsCompare) return 'compare';
  if (mentionsRiver && mentionsTourism) return 'geography';
  if (mentionsTourism) return 'tourism';
  if (mentionsAgriculture) return 'agriculture';
  if (mentionsDemographics) return 'demographics';
  if (mentionsRiver) return 'rivers';
  return 'general';
}

function findTopicDistricts(query, intent, districts) {
  if (intent === 'agriculture') {
    const requestedFoods = ['mango', 'rice', 'tea', 'jute', 'fish', 'wheat', 'guava', 'potato'];
    const terms = requestedFoods.filter((term) => containsPhrase(query, term));
    if (terms.length === 0) return [];

    return districts.filter((district) =>
      [...(district.agriculture || []), ...(district.famousFor || [])]
        .some((item) => terms.some((term) => normalize(item).includes(term)))
    );
  }

  if (intent === 'tourism') {
    if (/\blongest\b/.test(query)) {
      return districts.filter((district) =>
        [...(district.touristSpots || []), ...(district.famousFor || [])]
          .some((item) => /\blongest\b/i.test(item))
      );
    }

    const terms = ['beach', 'fort', 'museum', 'palace', 'temple', 'mosque', 'forest', 'island', 'shrine'];
    const requestedTerms = terms.filter((term) => containsPhrase(query, term));
    if (requestedTerms.length > 0) {
      return districts.filter((district) =>
        [...(district.touristSpots || []), ...(district.famousFor || [])]
          .some((item) => requestedTerms.some((term) => normalize(item).includes(term)))
      );
    }

    if (/\bquiet\b/.test(query) && /\bhistor(?:ical|ic|y)\b/.test(query)) {
      return districts
        .filter((district) =>
          /centur|\d[\d,]* years?/i.test(district.history || '') &&
          /citadel|fort|mosque|temple|museum|palace|shrine|dargah/i.test((district.touristSpots || []).join(' '))
        )
        .sort((first, second) => {
          const firstUrbanization = first.stats?.find((stat) => /urbanization/i.test(stat.name))?.value ?? Infinity;
          const secondUrbanization = second.stats?.find((stat) => /urbanization/i.test(stat.name))?.value ?? Infinity;
          return firstUrbanization - secondUrbanization;
        })
        .slice(0, 2);
    }
  }

  return [];
}

function formatNumber(value) {
  return Number(value).toLocaleString('en-US');
}

function buildAnswer(intent, matches, query) {
  if (intent === 'compare') {
    if (matches.length < 2) {
      return 'Name two included districts to compare their available indicators.';
    }

    return matches.map((district) =>
      `${district.name}: population ${formatNumber(district.population)}, density ${formatNumber(district.densityKm2)}/km², literacy ${district.literacyRate}%, area ${formatNumber(district.areaKm2)} km².`
    ).join('\n');
  }

  if (intent === 'rivers' || intent === 'geography') {
    if (matches.length === 0) return 'Name an included district to see its listed rivers and geographic notes.';
    return matches.map((district) =>
      `${district.name}: rivers listed in the local record are ${(district.majorRivers || []).join(', ') || 'unavailable'}. Attractions: ${(district.touristSpots || []).join(', ') || 'unavailable'}.`
    ).join('\n');
  }

  if (intent === 'tourism') {
    if (matches.length === 0) return 'Name an included district or a specific attraction to explore local tourism records.';
    const recommendationNote = /\bquiet\b/.test(query)
      ? ' The quietness estimate uses lower recorded urbanization as a rough proxy; quietness is not directly measured.'
      : '';
    return `${matches.map((district) => `${district.name}: ${(district.touristSpots || []).join(', ') || 'attractions unavailable'}`).join('\n')}${recommendationNote}`;
  }

  if (intent === 'agriculture') {
    if (matches.length === 0) return 'No matching agriculture records were found in the included districts.';
    return matches.map((district) =>
      `${district.name}: ${(district.agriculture || []).join(', ') || 'agriculture data unavailable'}`
    ).join('\n');
  }

  if (intent === 'demographics') {
    if (matches.length === 0) return 'Name an included district to see its available demographic indicators.';
    return matches.map((district) =>
      `${district.name}: population ${formatNumber(district.population)}, density ${formatNumber(district.densityKm2)}/km², literacy ${district.literacyRate}%, area ${formatNumber(district.areaKm2)} km².`
    ).join('\n');
  }

  return 'I could not match that request to the available district topics. Try asking about rivers, tourism, agriculture, demographics, or a district comparison.';
}

export function matchIntent(query, districts) {
  const normalizedQuery = normalize(query.trim());
  const intent = inferIntent(normalizedQuery);
  const namedDistricts = findDistricts(normalizedQuery, districts);
  const matches = namedDistricts.length > 0
    ? namedDistricts
    : findTopicDistricts(normalizedQuery, intent, districts);
  const sources = [...new Set(matches.map((district) => district.source).filter(Boolean))];

  return {
    intent,
    districtIds: matches.map((district) => district.id),
    text: buildAnswer(intent, matches, normalizedQuery),
    sources,
  };
}