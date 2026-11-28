import { LocateFixed, Moon, RotateCcw, Sun } from 'lucide-react';
import SearchBox from './SearchBox';
import MetricSelector from './MetricSelector';
import Legend from './Legend';
import { getDistrictMapString } from './strings';

export default function ControlPanel({
  zillas,
  aliases,
  definitions,
  definition,
  metricKey,
  metricValues,
  scale,
  selectedDivisions,
  onDivisionToggle,
  range,
  rangeExtent,
  onRangeChange,
  compareMode,
  onCompareModeChange,
  comparisonCodes,
  onComparisonToggle,
  onCompareOpen,
  language,
  onLanguageChange,
  theme,
  onThemeChange,
  onMetricChange,
  onSelectZilla,
  onFindLocation,
  onOpenLocation,
  locationMessage,
  onReset,
  onBackToDashboard,
  mobileExpanded,
  onMobileExpandedChange
}) {
  const allSelected = selectedDivisions.length === 0;
  const activeRange = Number.isFinite(rangeExtent.min) && Number.isFinite(rangeExtent.max);
  const divisions = [...new Set(zillas.map((zilla) => zilla.division))].sort();

  return (
    <aside className={`zilla-map-panel absolute inset-x-0 top-0 z-[500] flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-b border-slate-800 bg-slate-900 p-3 sm:p-4 lg:static lg:max-h-none lg:w-80 lg:border-b-0 lg:border-r ${mobileExpanded ? 'max-h-[70dvh]' : 'max-h-[150px]'}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-300">BD GeoIntel</p>
          <h1 className="mt-1 text-xl font-bold text-white">{getDistrictMapString(language, 'title')}</h1>
          <p className="mt-1 text-xs text-slate-400">{getDistrictMapString(language, 'subtitle')}</p>
        </div>
        <div className="flex gap-1">
          <button type="button" onClick={() => onMobileExpandedChange(!mobileExpanded)} aria-expanded={mobileExpanded} className="min-h-11 rounded-lg border border-slate-700 px-2 text-xs text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 lg:hidden">
            {mobileExpanded ? 'Close filters' : 'Filters'}
          </button>
          <button type="button" onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} map theme`} className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>
          {onBackToDashboard && (
            <button type="button" onClick={onBackToDashboard} className="min-h-11 rounded-lg border border-slate-700 px-2 text-xs text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
              Back
            </button>
          )}
        </div>
      </div>

      <SearchBox zillas={zillas} aliases={aliases} onSelect={onSelectZilla} language={language} />
      <div className={`${mobileExpanded ? 'flex' : 'hidden'} flex-col gap-3 lg:flex`}>
      <MetricSelector definitions={definitions} metricKey={metricKey} onChange={onMetricChange} language={language} />
      <p className="text-xs leading-relaxed text-slate-400">{definition?.description || 'No description is supplied for this metric.'}</p>
      <Legend definition={definition} scale={scale} values={metricValues} language={language} />

      <section>
        <h2 className="mb-1.5 text-xs font-semibold text-slate-300">{getDistrictMapString(language, 'division')}</h2>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={allSelected} onClick={() => onDivisionToggle('')} className={`min-h-10 rounded-full border px-3 text-xs ${allSelected ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>{getDistrictMapString(language, 'all')}</button>
          {divisions.map((division) => {
            const selected = selectedDivisions.includes(division);
            return (
              <button key={division} type="button" aria-pressed={selected} onClick={() => onDivisionToggle(division)} className={`min-h-10 rounded-full border px-3 text-xs ${selected ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                {division}
              </button>
            );
          })}
        </div>
      </section>

      <fieldset disabled={!activeRange} className="space-y-2 disabled:opacity-50">
        <legend className="text-xs font-semibold text-slate-300">{getDistrictMapString(language, 'range')}</legend>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <label className="flex-1">
            {getDistrictMapString(language, 'minimum')}
            <input aria-label="Minimum metric value" type="range" min={rangeExtent.min ?? 0} max={rangeExtent.max ?? 1} step="any" value={range.min ?? rangeExtent.min ?? 0} onChange={(event) => onRangeChange({ min: Math.min(Number(event.target.value), range.max ?? rangeExtent.max), max: range.max })} className="mt-1 block w-full accent-emerald-400" />
          </label>
          <label className="flex-1">
            {getDistrictMapString(language, 'maximum')}
            <input aria-label="Maximum metric value" type="range" min={rangeExtent.min ?? 0} max={rangeExtent.max ?? 1} step="any" value={range.max ?? rangeExtent.max ?? 1} onChange={(event) => onRangeChange({ min: range.min, max: Math.max(Number(event.target.value), range.min ?? rangeExtent.min) })} className="mt-1 block w-full accent-emerald-400" />
          </label>
        </div>
        {!activeRange && <p className="text-[11px] text-slate-500">{getDistrictMapString(language, 'noRange')}</p>}
      </fieldset>

      <section className="space-y-2 border-t border-slate-800 pt-3">
        <label className="flex min-h-11 items-center gap-2 text-xs font-medium text-slate-200">
          <input type="checkbox" checked={compareMode} onChange={(event) => onCompareModeChange(event.target.checked)} className="h-4 w-4 accent-emerald-400" />
          {getDistrictMapString(language, 'compare')}
        </label>
        {compareMode && (
          <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-800 p-2">
            {zillas.map((zilla) => (
              <label key={zilla.bbs_code} className="flex min-h-9 items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={comparisonCodes.includes(zilla.bbs_code)}
                  disabled={!comparisonCodes.includes(zilla.bbs_code) && comparisonCodes.length >= 3}
                  onChange={() => onComparisonToggle(zilla.bbs_code)}
                  className="h-4 w-4 accent-indigo-400"
                />
                {language === 'bn' ? zilla.name_bn : zilla.name_en}
              </label>
            ))}
            <p className="text-[10px] text-slate-500">{comparisonCodes.length}/3 {getDistrictMapString(language, 'selectedCount')}</p>
          </div>
        )}
        {compareMode && (
          <button type="button" disabled={comparisonCodes.length < 2} onClick={onCompareOpen} className="min-h-11 w-full rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/20 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300">
            {getDistrictMapString(language, 'compareSelected')}
          </button>
        )}
      </section>

      <div className="flex gap-2">
        {onOpenLocation && (
          <button type="button" onClick={onOpenLocation} aria-label="Open live location sharing" title="Live location sharing" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300">
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            Live
          </button>
        )}
        <button type="button" onClick={onFindLocation} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 px-2 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
          <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" /> {getDistrictMapString(language, 'find')}
        </button>
        <button type="button" onClick={onReset} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> {getDistrictMapString(language, 'reset')}
        </button>
      </div>
      {locationMessage && <p role="status" aria-live="polite" className="text-xs text-slate-300">{locationMessage}</p>}

      <label className="flex min-h-11 items-center justify-between gap-2 border-t border-slate-800 pt-2 text-xs text-slate-300">
        {getDistrictMapString(language, 'language')}
        <select value={language} onChange={(event) => onLanguageChange(event.target.value)} className="min-h-10 rounded-lg border border-slate-700 bg-slate-800 px-2 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
          <option value="en">English</option>
          <option value="bn">বাংলা</option>
        </select>
      </label>
      </div>
    </aside>
  );
}
