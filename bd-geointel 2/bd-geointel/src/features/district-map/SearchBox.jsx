import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { searchZillas } from './searchUtils';
import { getDistrictMapString } from './strings';

function editDistance(first, second) {
  const row = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let firstIndex = 1; firstIndex <= first.length; firstIndex += 1) {
    let previous = row[0];
    row[0] = firstIndex;
    for (let secondIndex = 1; secondIndex <= second.length; secondIndex += 1) {
      const saved = row[secondIndex];
      row[secondIndex] = Math.min(
        row[secondIndex] + 1,
        row[secondIndex - 1] + 1,
        previous + (first[firstIndex - 1] === second[secondIndex - 1] ? 0 : 1)
      );
      previous = saved;
    }
  }
  return row[second.length];
}

const normalize = (value) => value
  .normalize('NFKC')
  .toLocaleLowerCase()
  .replace(/[\s.'’_-]+/g, '');

export default function SearchBox({ zillas, aliases, onSelect, language = 'en' }) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const results = useMemo(() => {
    return searchZillas(debouncedQuery, zillas, aliases).slice(0, 8);
  }, [aliases, debouncedQuery, zillas]);

  const suggestions = useMemo(() => {
    if (!debouncedQuery || results.length > 0) return [];
    const normalizedQuery = normalize(debouncedQuery);
    return zillas
      .map((zilla) => ({
        zilla,
        distance: editDistance(normalizedQuery, normalize(zilla.name_en))
      }))
      .filter(({ distance }) => distance <= Math.max(2, Math.floor(normalizedQuery.length / 3)))
      .sort((first, second) => first.distance - second.distance)
      .slice(0, 3)
      .map(({ zilla }) => zilla);
  }, [debouncedQuery, results.length, zillas]);

  const select = (zilla) => {
    onSelect(zilla);
    setQuery('');
    setDebouncedQuery('');
    setIsOpen(false);
    setActiveIndex(-1);
  };

  return (
    <div className="relative z-[700]">
      <label htmlFor="zilla-search" className="mb-1 block text-xs font-medium text-slate-300">
        {getDistrictMapString(language, 'search')}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          id="zilla-search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen && Boolean(debouncedQuery)}
          aria-controls="zilla-search-results"
          aria-activedescendant={activeIndex >= 0 ? `zilla-search-result-${activeIndex}` : undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setIsOpen(true);
              setActiveIndex((index) => Math.min(index + 1, results.length - 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActiveIndex((index) => Math.max(index - 1, 0));
            } else if (event.key === 'Enter' && results[activeIndex]) {
              event.preventDefault();
              select(results[activeIndex]);
            } else if (event.key === 'Escape') {
              event.stopPropagation();
              setIsOpen(false);
              setActiveIndex(-1);
            }
          }}
          placeholder={getDistrictMapString(language, 'searchPlaceholder')}
          className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-800 py-2 pl-10 pr-10 text-sm text-white placeholder:text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300"
        />
        {query && (
          <button type="button" aria-label="Clear district search" onClick={() => setQuery('')} className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-md text-slate-300 hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {isOpen && debouncedQuery && (
        <ul id="zilla-search-results" role="listbox" className="absolute left-0 right-0 top-full mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-2xl">
          {results.map((zilla, index) => (
            <li key={zilla.bbs_code} role="presentation">
              <button
                id={`zilla-search-result-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(zilla)}
                className={`min-h-11 w-full rounded-lg px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 ${index === activeIndex ? 'bg-slate-700' : 'hover:bg-slate-800'}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-white">{language === 'bn' ? zilla.name_bn : zilla.name_en}</span>
                  <span className="text-[11px] text-slate-400">{zilla.division}</span>
                </span>
                <span className="block text-[11px] text-slate-400">
                  {language === 'bn' ? zilla.name_en : zilla.name_bn} · BBS {zilla.bbs_code}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-3 text-sm text-slate-300">
              {suggestions.length > 0
                ? <>{getDistrictMapString(language, 'noExact')} {suggestions.map((zilla) => zilla.name_en).join(', ')}?</>
                : getDistrictMapString(language, 'noMatch')}
            </li>
          )}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">
        {debouncedQuery ? `${results.length} district search results` : ''}
      </p>
    </div>
  );
}
