import { useRef, useState } from 'react';
import DistrictPanel from './DistrictPanel';
import { formatMetricValue } from './mapUtils';
import { nextSnap, snapAfterDrag } from './bottomSheetUtils';

const SNAP_HEIGHTS = {
  peek: '120px',
  half: '48dvh',
  full: '86dvh'
};

export default function BottomSheet({
  zilla,
  definitions,
  values,
  events,
  sources,
  allZillas,
  valuesByCode,
  conflicts,
  onMetricSelect,
  onClose,
  onCompare,
  language
}) {
  const [snap, setSnap] = useState('peek');
  const dragStartY = useRef(null);
  const dragged = useRef(false);
  const keyFact = definitions
    .map((definition) => ({
      definition,
      value: values.find((fact) => fact.attribute_key === definition.key)
    }))
    .find(({ value }) => value);

  return (
    <section
      aria-label={`${zilla.name_en} district details`}
      className="zilla-bottom-sheet zilla-map-panel fixed inset-x-0 bottom-0 z-[1100] overflow-hidden rounded-t-2xl border border-slate-700 bg-slate-950 shadow-2xl md:hidden"
      style={{ height: SNAP_HEIGHTS[snap] }}
    >
      <div className="flex h-9 items-center justify-center">
        <button
          type="button"
          aria-label={snap === 'full' ? 'Collapse district details' : 'Expand district details'}
          onPointerDown={(event) => {
            dragStartY.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={(event) => {
            if (dragStartY.current == null) return;
            const deltaY = event.clientY - dragStartY.current;
            dragged.current = Math.abs(deltaY) > 45;
            if (dragged.current) setSnap((current) => snapAfterDrag(current, deltaY));
            dragStartY.current = null;
          }}
          onClick={() => {
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            setSnap(nextSnap);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') setSnap((current) => snapAfterDrag(current, -46));
            if (event.key === 'ArrowDown') setSnap((current) => snapAfterDrag(current, 46));
          }}
          className="grid h-9 w-full touch-none place-items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
        >
          <span className="h-1.5 w-10 rounded-full bg-slate-500" />
        </button>
      </div>
      {snap === 'peek' ? (
        <button type="button" onClick={() => setSnap('half')} className="flex w-full items-start justify-between gap-3 px-4 pb-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
          <span className="min-w-0">
            <span className="block truncate text-base font-bold text-white">{language === 'bn' ? zilla.name_bn : zilla.name_en}</span>
            <span className="block truncate text-xs text-slate-400">{language === 'bn' ? zilla.name_en : zilla.name_bn} · {zilla.division}</span>
          </span>
          <span className="shrink-0 text-right text-xs text-slate-300">
            {keyFact
              ? formatMetricValue(keyFact.value.value, keyFact.definition)
              : 'Data not available'}
          </span>
        </button>
      ) : (
        <div className="h-[calc(100%-2.25rem)]">
          <DistrictPanel
            zilla={zilla}
            definitions={definitions}
            values={values}
            events={events}
            sources={sources}
            allZillas={allZillas}
            valuesByCode={valuesByCode}
            conflicts={conflicts}
            onMetricSelect={onMetricSelect}
            onClose={onClose}
            onCompare={onCompare}
            language={language}
            embedded
          />
        </div>
      )}
    </section>
  );
}
