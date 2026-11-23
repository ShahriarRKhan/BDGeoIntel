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

function inferIntent(query, districts) {
  const mentionsCompare = /\bcompare\b|\bcomparison\b/.test(query);
  const mentionsRiver = /\brivers?\b/.test(query);
  const mentionsTourism = /\btouris(?:m|t)\b|\battractions?\b|\bspots?\b|\bhistor(?:ical|ic|y)\b|\bbeach(?:es)?\b|\bheritage\b/.test(query);
  const mentionsAgriculture = /\bagricultur(?:e|al)\b|\bmang(?:o|oes)\b|\bcrops?\b|\bproduce\b/.test(query);
  const mentionsKnownIndicator = /\bforest(?:s| cover)?\b|\burban(?:ization|isation)\b|\beconom(?:y|ic)\b|\b(?:agri(?:culture)?\s*)?gdp\b|\bindicators?\b|\bstatistics?\b|\bstats\b/.test(query);
  const mentionsAvailableIndicator = districts.some((district) =>
    (district.stats || []).some((stat) =>
      containsPhrase(query, stat.name.replace(/\s*\([^)]*\)|%/g, '').trim())
    )
  );
  const mentionsIndicators = mentionsKnownIndicator || mentionsAvailableIndicator;
  const mentionsDemographics = /\bpopulation\b|\bdensity\b|\bliteracy\b|\bdemographics?\b|\bstatistics?\b|\bstats\b|\barea\b/.test(query);

  if (mentionsCompare) return 'compare';
  if (mentionsRiver && mentionsTourism) return 'geography';
  if (mentionsTourism) return 'tourism';
  if (mentionsIndicators) return 'indicators';
  if (mentionsAgriculture) return 'agriculture';
  if (mentionsDemographics) return 'demographics';
  if (mentionsRiver) return 'rivers';
  return 'general';
}

const INDICATOR_KEYWORDS = [
  { name: 'Forest cover', pattern: /\bforest(?:s| cover)?\b/, statPattern: /forest/i },
  { name: 'Urbanization', pattern: /\burban(?:ization|isation)\b/, statPattern: /urbanization/i },
  { name: 'Agriculture GDP', pattern: /\b(?:agri(?:culture)?\s*)?gdp\b|\beconom(?:y|ic)\b/, statPattern: /agri.*gdp|gdp.*agri/i },
  { name: 'Literacy', pattern: /\bliteracy\b/, statPattern: /literacy/i },
];

function getRequestedIndicators(query, districts) {
  const requested = INDICATOR_KEYWORDS.filter(({ pattern }) => pattern.test(query));
  const matchedStatNames = new Set(requested.flatMap((indicator) =>
    districts
      .map((district) => getDistrictIndicator(district, indicator)?.name)
      .filter(Boolean)
      .map((name) => normalize(name.replace(/%/g, '').trim()))
  ));

  for (const district of districts) {
    for (const stat of district.stats || []) {
      const name = stat.name.replace(/\s*\([^)]*\)|%/g, '').trim();
      const normalizedName = normalize(name);
      if (
        !name ||
        matchedStatNames.has(normalizedName) ||
        !containsPhrase(query, name)
      ) continue;

      requested.push({
        name: stat.name,
        statPattern: new RegExp(escapeRegExp(stat.name), 'i'),
      });
      matchedStatNames.add(normalizedName);
    }
  }

  return requested;
}

function getDistrictIndicator(district, indicator) {
  const stat = district.stats?.find((item) => indicator.statPattern.test(item.name));
  if (stat) return stat;

  if (indicator.statPattern.test('Literacy') && Number.isFinite(district.literacyRate)) {
    return { name: 'Literacy', value: district.literacyRate };
  }

  return null;
}

function findTopicDistricts(query, intent, districts) {
  if (intent === 'indicators') {
    const requestedIndicators = getRequestedIndicators(query, districts);
    return districts.filter((district) => requestedIndicators.length === 0
      ? (district.stats || []).length > 0
      : requestedIndicators.some((indicator) => getDistrictIndicator(district, indicator)));
  }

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

function formatIndicatorValue(stat, value = stat.value) {
  const unit = stat.unit || (stat.name.includes('%') || /literacy/i.test(stat.name) ? '%' : '');
  return `${value}${unit}`;
}

function buildAnswer(intent, matches, query) {
  if (intent === 'compare') {
    if (matches.length < 2) {
      return 'Name two included districts to compare their available indicators.';
    }

    const requestedIndicators = getRequestedIndicators(query, matches);
    return matches.map((district) => {
      const comparison = `${district.name}: population ${formatNumber(district.population)}, density ${formatNumber(district.densityKm2)}/km², literacy ${district.literacyRate}%, area ${formatNumber(district.areaKm2)} km².`;
      const indicatorDetails = requestedIndicators.map((indicator) => {
        const stat = getDistrictIndicator(district, indicator);
        return stat
          ? `${stat.name} ${formatIndicatorValue(stat)}${Number.isFinite(stat.nationalAvg) ? ` (national average ${formatIndicatorValue(stat, stat.nationalAvg)})` : ''}`
          : `${indicator.name} unavailable`;
      });
      return indicatorDetails.length > 0 ? `${comparison} ${indicatorDetails.join('; ')}.` : comparison;
    }).join('\n');
  }

  if (intent === 'indicators') {
    const requestedIndicators = getRequestedIndicators(query, matches);
    const ranked = /\b(highest|top|most)\b/.test(query);
    const ascending = /\b(lowest|least)\b/.test(query);
    const indicators = requestedIndicators.length > 0
      ? requestedIndicators
      : [{ name: 'all indicators' }];

    if (matches.length === 0) {
      return 'No matching indicator records were found in the included districts.';
    }

    return indicators.map((indicator) => {
      if (indicator.name === 'all indicators') {
        return `Available indicators: ${matches.map((district) =>
          `${district.name}: ${(district.stats || []).map((stat) => `${stat.name} ${formatIndicatorValue(stat)}`).join(', ') || 'unavailable'}`
        ).join('; ')}.`;
      }

      const records = matches
        .map((district) => ({ district, stat: getDistrictIndicator(district, indicator) }))
        .filter(({ stat }) => stat);
      if (records.length === 0) {
        return `No ${indicator.name || 'indicator'} data is available in the included districts.`;
      }
      if (ranked || ascending) {
        records.sort((first, second) => ascending
          ? first.stat.value - second.stat.value
          : second.stat.value - first.stat.value);
      }

      const selectedRecords = (ranked || ascending) ? records.slice(0, 5) : records;
      const label = indicator.name || 'Available indicators';
      return `${label}: ${selectedRecords.map(({ district, stat }) =>
        `${district.name} ${stat.name} ${formatIndicatorValue(stat)}${stat.year ? ` (${stat.year})` : ''}${Number.isFinite(stat.nationalAvg) ? ` (national average ${formatIndicatorValue(stat, stat.nationalAvg)})` : ''}`
      ).join('; ')}.`;
    }).join('\n');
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
  const intent = inferIntent(normalizedQuery, districts);
  const namedDistricts = findDistricts(normalizedQuery, districts);
  const matches = namedDistricts.length > 0
    ? namedDistricts
    : findTopicDistricts(normalizedQuery, intent, districts);
  const requestedIndicators = getRequestedIndicators(normalizedQuery, matches);
  const sources = [...new Set([
    ...matches.map((district) => district.source),
    ...matches.flatMap((district) => {
      const statSources = requestedIndicators
        .map((indicator) => getDistrictIndicator(district, indicator)?.source);
      return requestedIndicators.length === 0
        ? (district.stats || []).map((stat) => stat.source)
        : statSources;
    }),
  ].filter(Boolean))];

  return {
    intent,
    districtIds: matches.map((district) => district.id),
    text: buildAnswer(intent, matches, normalizedQuery),
    sources,
  };
}