import { useMemo, useState } from 'react';
import { CalendarDays, Droplets, Landmark, Vote } from 'lucide-react';

const EVENT_ICONS = {
  founded: Landmark,
  boundary_change: Landmark,
  flood: Droplets,
  election: Vote,
  project: Landmark,
  other: CalendarDays
};

function formatEventDate(event) {
  if (event.date_precision === 'year') return String(event.event_date).slice(0, 4);
  if (event.date_precision === 'month') {
    const date = new Date(`${event.event_date}-01T00:00:00Z`);
    return Number.isNaN(date.valueOf())
      ? event.event_date
      : new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  }
  const date = new Date(`${event.event_date}T00:00:00Z`);
  return Number.isNaN(date.valueOf())
    ? event.event_date
    : new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export default function Timeline({ events, sourcesById }) {
  const [eventType, setEventType] = useState('all');
  const eventTypes = useMemo(() => [...new Set(events.map((event) => event.type))].sort(), [events]);
  const visibleEvents = eventType === 'all'
    ? events
    : events.filter((event) => event.type === eventType);

  if (events.length === 0) {
    return <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">No verified events are available for this district yet.</p>;
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter events by type">
        <button type="button" aria-pressed={eventType === 'all'} onClick={() => setEventType('all')} className="min-h-11 rounded-full border border-slate-700 px-3 text-xs text-slate-200 hover:bg-slate-800">
          All event types
        </button>
        {eventTypes.map((type) => (
          <button key={type} type="button" aria-pressed={eventType === type} onClick={() => setEventType(type)} className="min-h-11 rounded-full border border-slate-700 px-3 text-xs text-slate-200 hover:bg-slate-800">
            {type.replaceAll('_', ' ')}
          </button>
        ))}
      </div>
      <ol className="space-y-4">
      {visibleEvents.map((event) => {
        const Icon = EVENT_ICONS[event.type] || EVENT_ICONS.other;
        const source = sourcesById.get(event.source_id);
        return (
          <li key={event.id} className="relative border-l border-slate-700 pl-5">
            <span className="absolute -left-[15px] top-0 grid h-7 w-7 place-items-center rounded-full border border-slate-700 bg-slate-900 text-emerald-300">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <time className="text-xs font-medium text-emerald-300">{formatEventDate(event)}</time>
            <h3 className="mt-1 text-sm font-semibold text-white">{event.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">{event.summary}</p>
            {source && (
              <p className="mt-2 text-xs text-slate-400">
                Source: {source.name} · Tier {source.tier}
                {event.source_url && (
                  <> · <a className="text-sky-300 underline" href={event.source_url} target="_blank" rel="noreferrer">Open citation</a></>
                )}
              </p>
            )}
          </li>
        );
      })}
      </ol>
    </div>
  );
}
