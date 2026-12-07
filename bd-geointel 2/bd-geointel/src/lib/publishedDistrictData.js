const ATTRIBUTE_FIELDS = {
  population: 'population',
  literacy_rate: 'literacyRate',
  area_km2: 'areaKm2',
  population_density: 'densityKm2',
  upazilas_count: 'upazilasCount'
};

export function normalizeDistrictText(value) {
  return String(value || '')
    .normalize('NFC')
    .toLowerCase()
    .trim();
}

export function mergePublishedDistrictData(demoDistricts, observations) {
  return demoDistricts.map((district) => {
    const candidates = new Set(
      [district.id, district.name, district.bnName, ...(district.aliases || [])]
        .map(normalizeDistrictText)
    );
    const publishedAttributes = {};
    let updated = { ...district };

    for (const observation of observations || []) {
      if (observation.status && observation.status !== 'verified') continue;
      if (!candidates.has(normalizeDistrictText(observation.district_name))) continue;
      const field = ATTRIBUTE_FIELDS[observation.attribute_key];
      if (!field) continue;

      updated[field] = observation.value;
      publishedAttributes[field] = {
        observationId: observation.id,
        sourceId: observation.source_id,
        sourceUrl: observation.source_url,
        publishedAt: observation.published_at,
        periodStart: observation.period_start,
        periodEnd: observation.period_end,
        value: observation.value
      };
    }

    return {
      ...updated,
      _dataOrigin: 'mixed',
      _prototypeAttributes: Object.keys(ATTRIBUTE_FIELDS)
        .map((key) => ATTRIBUTE_FIELDS[key])
        .filter((field) => !publishedAttributes[field]),
      _publishedAttributes: publishedAttributes
    };
  });
}

