const normalize = (value) => value
  .normalize('NFKC')
  .toLocaleLowerCase()
  .replace(/[\s.'’_-]+/g, '');

export function searchZillas(query, zillas, aliases) {
  const normalizedQuery = normalize(query.trim());
  if (!normalizedQuery) return [];
  return zillas.filter((zilla) => [
    zilla.name_en,
    zilla.name_bn,
    zilla.bbs_code,
    ...aliases.filter((alias) => alias.bbs_code === zilla.bbs_code).map((alias) => alias.alias)
  ].some((name) => normalize(name).includes(normalizedQuery)));
}
