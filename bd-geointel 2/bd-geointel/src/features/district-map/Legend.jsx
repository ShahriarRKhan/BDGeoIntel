import { formatMetricValue } from './mapUtils';
import { getDistrictMapString } from './strings';

export default function Legend({ definition, scale, values, language = 'en' }) {
  const min = values.length ? Math.min(...values) : null;
  const max = values.length ? Math.max(...values) : null;

  return (
    <section aria-label="Map legend" className="zilla-map-panel rounded-xl border border-slate-700 bg-slate-900/95 p-3 shadow-lg">
      <h2 className="text-xs font-semibold text-white">{getDistrictMapString(language, 'legend')}</h2>
      <p className="mt-1 text-[11px] text-slate-400">
        {language === 'bn' ? definition?.label_bn || definition?.label : definition?.label || 'Select an indicator'}
        {definition?.unit ? ` (${definition.unit})` : ''}
      </p>
      {values.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-xs text-slate-300">
          <span className="h-3 w-3 rounded-sm border border-slate-500 bg-slate-500" />
          {getDistrictMapString(language, 'noData')}
        </p>
      ) : (
        <>
          <div className="mt-2 flex h-3 overflow-hidden rounded-sm" aria-hidden="true">
            {scale.colors.map((color) => (
              <span key={color} className="flex-1" style={{ backgroundColor: color }} />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-300">
            <span>{formatMetricValue(min, definition)}</span>
            <span>{formatMetricValue(max, definition)}</span>
          </div>
          <ol className="mt-2 space-y-1 text-[10px] text-slate-300">
            {scale.colors.map((color, index) => {
              const lower = index === 0 ? min : scale.breaks[index - 1];
              const upper = index === scale.colors.length - 1 ? max : scale.breaks[index];
              return (
                <li key={`${color}-${index}`} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
                  <span>{formatMetricValue(lower, definition)} – {formatMetricValue(upper, definition)}</span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
