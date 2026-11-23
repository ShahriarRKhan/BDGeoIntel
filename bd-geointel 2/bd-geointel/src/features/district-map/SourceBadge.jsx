const TIER_LABELS = {
  1: 'Official',
  2: 'Open data',
  3: 'Reference',
  4: 'Encyclopedic',
  5: 'News'
};

export default function SourceBadge({ source, value }) {
  if (!source) {
    return <span className="text-[11px] text-slate-500">Source unavailable</span>;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-200">
        Verified
      </span>
      <span className="truncate">{source.name}</span>
      <span className="rounded border border-slate-600 px-1.5 py-0.5 text-slate-300">
        Tier {source.tier} · {TIER_LABELS[source.tier] || 'Unclassified'}
      </span>
      {value?.year && <span>{value.year}</span>}
    </span>
  );
}
