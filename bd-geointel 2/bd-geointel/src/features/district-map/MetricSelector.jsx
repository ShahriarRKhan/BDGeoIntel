import { getDistrictMapString } from './strings';

export default function MetricSelector({ definitions, metricKey, onChange, language = 'en' }) {
  return (
    <label htmlFor="zilla-map-metric" className="block text-xs font-medium text-slate-300">
      {getDistrictMapString(language, 'metric')}
      <select
        id="zilla-map-metric"
        value={metricKey}
        onChange={(event) => onChange(event.target.value)}
        disabled={definitions.length === 0}
        className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
      >
        {definitions.map((item) => (
          <option key={item.key} value={item.key}>
            {language === 'bn' ? item.label_bn || item.label : item.label}
            {item.unit ? ` (${item.unit})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
