export function getMetricColor(district, activeLayer) {
  if (activeLayer === 'population') {
    const density = district.densityKm2;
    if (density > 5000) return '#ef4444';
    if (density > 1500) return '#f97316';
    if (density > 1000) return '#eab308';
    return '#10b981';
  }
  if (activeLayer === 'literacy') {
    const literacy = district.literacyRate;
    if (literacy >= 80) return '#06b6d4';
    if (literacy >= 75) return '#3b82f6';
    if (literacy >= 70) return '#8b5cf6';
    return '#ec4899';
  }
  if (activeLayer === 'forest') {
    const forest = district.stats?.find((stat) => stat.name.includes('Forest'))?.value;
    if (!Number.isFinite(forest)) return '#64748b';
    if (forest > 30) return '#059669';
    if (forest > 15) return '#10b981';
    if (forest > 5) return '#84cc16';
    return '#eab308';
  }
  return '#10b981';
}