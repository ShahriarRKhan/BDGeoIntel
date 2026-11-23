import { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { formatMetricValue } from './mapUtils';

export default function ConflictPopover({ conflict, definition, sourcesById }) {
  const [isOpen, setIsOpen] = useState(false);
  if (!conflict) return null;

  return (
    <div className="inline-block">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-amber-400/50 bg-amber-400/10 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-400/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Conflicting sources
      </button>
      {isOpen && (
        <div className="fixed inset-0 z-[1400] grid place-items-center bg-black/70 p-4" role="presentation" onClick={() => setIsOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="zilla-conflict-title"
            className="max-h-[80dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-amber-400/40 bg-slate-900 p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 id="zilla-conflict-title" className="font-semibold text-white">Conflicting reported values</h3>
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Close conflict details" className="grid h-11 w-11 place-items-center rounded-lg text-slate-300 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-300">{conflict.reason || 'Sources report different values for this fact.'}</p>
            <ul className="mt-4 space-y-3">
              {(conflict.values || []).map((item) => {
                const source = sourcesById.get(item.source_id);
                return (
                  <li key={item.id} className="rounded-lg border border-slate-700 p-3">
                    <p className="font-semibold text-white">
                      {formatMetricValue(item.value, definition)}
                      {item.id === conflict.default_value_id && (
                        <span className="ml-2 text-xs text-emerald-300">Default value</span>
                      )}
                    </p>
                    <p className="mt-1 text-xs text-slate-300">{source?.name || item.source_id}</p>
                    <p className="mt-1 text-xs text-slate-400">{item.citation}</p>
                    {item.source_url && (
                      <a className="mt-1 inline-block break-all text-xs text-sky-300 underline" href={item.source_url} target="_blank" rel="noreferrer">
                        {item.source_url}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
