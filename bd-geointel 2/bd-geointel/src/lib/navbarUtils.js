export function getDistrictSearchSuggestions(districts, searchQuery, limit = 7) {
  const query = String(searchQuery || '').normalize('NFC').toLowerCase().trim();
  if (!query) return [];
  return districts
    .filter((district) => [
      district.name,
      district.bnName,
      district.id,
      ...(district.aliases || [])
    ].some((value) => String(value || '').normalize('NFC').toLowerCase().includes(query)))
    .slice(0, limit);
}
