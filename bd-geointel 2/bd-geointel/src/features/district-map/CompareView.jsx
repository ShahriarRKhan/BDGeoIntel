import { useMemo, useRef } from 'react';
import { ArrowLeftRight, Download, X } from 'lucide-react';
import { formatMetricValue } from './mapUtils';

export default function CompareView({ zillas, definitions, valuesByCode, onClose, onSwap }) {
  const tableRef = useRef(null);
  const metrics = useMemo(() => definitions.filter((definition) =>
    zillas.some((zilla) => (valuesByCode[zilla.bbs_code] || []).some((value) =>
      value.status === 'verified' && value.attribute_key === definition.key
    ))
  ), [definitions, valuesByCode, zillas]);

  const exportImage = () => {
    const table = tableRef.current;
    if (!table) return;
    const rows = Array.from(table.querySelectorAll('tr'));
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const cellWidth = 220;
    const rowHeight = 42;
    canvas.width = cellWidth * (zillas.length + 1);
    canvas.height = rowHeight * rows.length + 32;
    context.fillStyle = '#0f172a';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '14px sans-serif';
    rows.forEach((row, rowIndex) => {
      Array.from(row.children).forEach((cell, cellIndex) => {
        const x = cellIndex * cellWidth + 10;
        const y = 26 + (rowIndex + 1) * rowHeight;
        context.fillStyle = rowIndex === 0 ? '#a7f3d0' : '#f8fafc';
        context.fillText(cell.textContent.trim().slice(0, 28), x, y, cellWidth - 18);
      });
    });
    const anchor = document.createElement('a');
    anchor.download = 'zilla-comparison.png';
    anchor.href = canvas.toDataURL('image/png');
    anchor.click();
  };

  return (
    <div className="fixed inset-0 z-[1300] flex items-end justify-center bg-black/70 p-2 sm:items-center sm:p-6" role="presentation" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="zilla-compare-title" className="max-h-[90dvh] w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <header className="flex items-center justify-between gap-3 border-b border-slate-800 p-4">
          <div>
            <h2 id="zilla-compare-title" className="text-lg font-bold text-white">District comparison</h2>
            <p className="text-xs text-slate-400">{zillas.length} districts selected · verified data only</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onSwap} disabled={zillas.length < 2} aria-label="Swap comparison order" className="grid h-11 w-11 place-items-center rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={exportImage} aria-label="Export comparison as PNG" className="grid h-11 w-11 place-items-center rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
              <Download className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={onClose} aria-label="Close comparison" className="grid h-11 w-11 place-items-center rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="max-h-[calc(90dvh-5rem)] overflow-auto p-4">
          {zillas.length < 2 ? (
            <p className="rounded-xl border border-slate-800 p-4 text-sm text-slate-300">Select at least two districts to compare.</p>
          ) : (
            <table ref={tableRef} className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr>
                  <th scope="col" className="border-b border-slate-700 p-3 text-slate-400">Indicator</th>
                  {zillas.map((zilla) => <th scope="col" key={zilla.bbs_code} className="border-b border-slate-700 p-3 text-white">{zilla.name_en}</th>)}
                </tr>
              </thead>
              <tbody>
                {metrics.map((definition) => {
                  const values = zillas.map((zilla) =>
                    (valuesByCode[zilla.bbs_code] || []).find((value) =>
                      value.status === 'verified' && value.attribute_key === definition.key
                    )
                  );
                  const maxValue = Math.max(...values.filter(Boolean).map((value) => Number(value.value)));
                  return (
                    <tr key={definition.key}>
                      <th scope="row" className="border-b border-slate-800 p-3 text-slate-300">{definition.label}</th>
                      {values.map((value, index) => (
                        <td key={zillas[index].bbs_code} className={`border-b border-slate-800 p-3 ${value && Number(value.value) === maxValue ? 'font-semibold text-emerald-300' : 'text-slate-300'}`}>
                          {value ? formatMetricValue(Number(value.value), definition) : 'Data not available'}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {metrics.length === 0 && (
                  <tr><td colSpan={zillas.length + 1} className="p-4 text-slate-400">No shared verified statistics are available for this selection.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
