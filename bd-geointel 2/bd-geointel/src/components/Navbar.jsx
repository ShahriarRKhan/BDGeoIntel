import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChartNoAxesColumn,
  ChevronDown,
  Compass,
  LayoutDashboard,
  Layers,
  LogOut,
  Map,
  MapPinned,
  MapPin,
  Menu,
  Network,
  Scale,
  Search,
  Shield,
  UserRound,
  X
} from 'lucide-react';
import { BANGLADESH_DIVISIONS } from '../data/districtsData';
import { getDistrictSearchSuggestions } from '../lib/navbarUtils';

export default function Navbar({
  searchQuery,
  setSearchQuery,
  selectedDivision,
  setSelectedDivision,
  onOpenCompare,
  activeLayer,
  setActiveLayer,
  onOpenAdmin,
  onOpenPresentation,
  onOpenDistrictExplorer,
  onOpenDistrictMap,
  onOpenKnowledgeGraph,
  onOpenZillaMap,
  onOpenGoogleMap,
  districts = [],
  onSelectDistrict,
  currentView = 'dashboard',
  user,
  onLogout
}) {
  const layerMenuRef = useRef(null);
  const accountMenuRef = useRef(null);
  const searchRef = useRef(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLayerMenuOpen, setIsLayerMenuOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);

  const suggestions = useMemo(() => {
    return getDistrictSearchSuggestions(districts, searchQuery);
  }, [districts, searchQuery]);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!layerMenuRef.current?.contains(event.target)) setIsLayerMenuOpen(false);
      if (!accountMenuRef.current?.contains(event.target)) setIsAccountMenuOpen(false);
      if (!(event.target instanceof HTMLElement &&
        event.target.closest('[role="combobox"]'))) setIsSearchOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsLayerMenuOpen(false);
        setIsAccountMenuOpen(false);
        setIsSearchOpen(false);
        setIsMobileMenuOpen(false);
        return;
      }
      const isEditable = event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
      if (!isEditable && (event.key === '/' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'))) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobileMenuOpen]);

  const selectSuggestion = (district) => {
    setSearchQuery(district.name);
    setIsSearchOpen(false);
    setActiveSuggestionIndex(-1);
    onSelectDistrict?.(district);
  };

  const navItems = [
    { id: 'presentation', label: 'Overview', icon: LayoutDashboard, action: onOpenPresentation },
    { id: 'dashboard', label: 'District Explorer', icon: Compass, action: onOpenDistrictExplorer },
    { id: 'district-map', label: 'District Map', icon: Map, action: onOpenDistrictMap },
    { id: 'knowledge-graph', label: 'Knowledge Graph', icon: Network, action: onOpenKnowledgeGraph },
    { id: 'zilla-map', label: 'Zilla Intelligence', icon: ChartNoAxesColumn, action: onOpenZillaMap },
    { id: 'google-map', label: 'Google Maps', icon: MapPinned, action: onOpenGoogleMap }
  ].filter((item) => item.action);

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  const searchControl = (mobile = false) => (
    <div className="relative flex-1">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        ref={mobile ? undefined : searchRef}
        type="search"
        role="combobox"
        aria-label="Search districts"
        aria-autocomplete="list"
        aria-expanded={isSearchOpen && Boolean(searchQuery.trim())}
        aria-controls={mobile ? 'mobile-district-search-results' : 'district-search-results'}
        aria-activedescendant={activeSuggestionIndex >= 0 ? `district-search-result-${activeSuggestionIndex}` : undefined}
        value={searchQuery}
        onChange={(event) => {
          setSearchQuery(event.target.value);
          setIsSearchOpen(true);
          setActiveSuggestionIndex(-1);
        }}
        onFocus={() => setIsSearchOpen(true)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setIsSearchOpen(true);
            setActiveSuggestionIndex((index) => Math.min(index + 1, suggestions.length - 1));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveSuggestionIndex((index) => Math.max(index - 1, 0));
          } else if (event.key === 'Enter' && suggestions[activeSuggestionIndex]) {
            event.preventDefault();
            selectSuggestion(suggestions[activeSuggestionIndex]);
          } else if (event.key === 'Escape') {
            setIsSearchOpen(false);
            setActiveSuggestionIndex(-1);
          }
        }}
        placeholder="Search district or place..."
        className="h-10 w-full rounded-lg border border-slate-700/80 bg-slate-800/80 py-2 pl-10 pr-10 text-sm text-slate-100 placeholder-slate-400 shadow-inner transition hover:bg-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
      />
      {searchQuery && (
        <button
          type="button"
          aria-label="Clear district search"
          onClick={() => {
            setSearchQuery('');
            setIsSearchOpen(false);
            searchRef.current?.focus();
          }}
          className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-700 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {isSearchOpen && searchQuery.trim() && (
        <div
          id={mobile ? 'mobile-district-search-results' : 'district-search-results'}
          role="listbox"
          className="absolute left-0 right-0 top-full z-[70] mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-2xl"
        >
          {suggestions.map((district, index) => (
            <button
              id={`district-search-result-${index}`}
              key={district.id}
              type="button"
              role="option"
              aria-selected={index === activeSuggestionIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectSuggestion(district)}
              className={`min-h-11 w-full rounded-lg px-3 py-2 text-left ${index === activeSuggestionIndex ? 'bg-slate-700' : 'hover:bg-slate-800'}`}
            >
              <span className="block text-sm font-semibold text-white">{district.name}</span>
              <span className="block text-xs text-slate-400">{district.bnName} · {district.division}</span>
            </button>
          ))}
          {suggestions.length === 0 && (
            <p className="px-3 py-3 text-sm text-slate-300" role="status">No matching districts found.</p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <header className="relative z-[60] h-auto min-h-16 border-b border-slate-800 bg-slate-950/95 px-3 py-2 backdrop-blur-xl sm:px-4">
      <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenPresentation}
          className="flex min-h-11 items-center gap-2 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          aria-label="Go to BD GeoIntel overview"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-400/30 bg-gradient-to-tr from-emerald-600 to-teal-400 shadow-lg shadow-emerald-500/20">
            <MapPin className="h-5 w-5 text-white" aria-hidden="true" />
          </span>
          <span className="hidden sm:block">
            <span className="flex items-center gap-2 font-bold leading-tight text-white">
              BD GeoIntel
              <span className="hidden rounded border border-emerald-500/30 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-300 lg:inline">GIS + data</span>
            </span>
            <span className="block text-[10px] text-slate-400">Bangladesh District Analytics</span>
          </span>
        </button>

        <nav aria-label="Primary navigation" className="ml-2 hidden items-center gap-1 xl:flex">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.action}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                  isActive ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300' : 'border border-transparent text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="hidden min-w-[220px] flex-1 items-center gap-2 md:flex md:max-w-[580px] md:ml-auto">
          {searchControl(false)}
          <select
            value={selectedDivision}
            onChange={(event) => setSelectedDivision(event.target.value)}
            aria-label="Filter districts by division"
            className="h-10 min-w-32 rounded-lg border border-slate-700 bg-slate-800 px-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          >
            {BANGLADESH_DIVISIONS.map((division) => (
              <option key={division} value={division}>{division}</option>
            ))}
          </select>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <div className="relative hidden lg:block" ref={layerMenuRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={isLayerMenuOpen}
              aria-controls="map-layer-menu"
              onClick={() => setIsLayerMenuOpen((open) => !open)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Layers className="h-4 w-4 text-teal-400" aria-hidden="true" />
              <span className="text-emerald-300 capitalize">{activeLayer}</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {isLayerMenuOpen && (
              <div id="map-layer-menu" role="menu" className="absolute right-0 top-full mt-1.5 w-52 rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-2xl">
                {[
                  { id: 'standard', label: 'Standard Map' },
                  { id: 'population', label: 'Population Density' },
                  { id: 'literacy', label: 'Literacy Rate' },
                  { id: 'forest', label: 'Forest Coverage' }
                ].map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={activeLayer === layer.id}
                    onClick={() => {
                      setActiveLayer(layer.id);
                      setIsLayerMenuOpen(false);
                    }}
                    className={`flex min-h-10 w-full items-center justify-between px-3 py-2 text-left text-xs ${activeLayer === layer.id ? 'bg-emerald-500/10 text-emerald-300' : 'text-slate-300 hover:bg-slate-800'}`}
                  >
                    {layer.label}
                    {activeLayer === layer.id && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {onOpenCompare && (
            <button type="button" onClick={onOpenCompare} aria-label="Compare districts" className="hidden min-h-10 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700 sm:inline-flex">
              <Scale className="h-4 w-4 text-indigo-400" aria-hidden="true" />
              <span className="hidden 2xl:inline">Compare</span>
            </button>
          )}

          {user && (
            <div className="relative" ref={accountMenuRef}>
              <button type="button" aria-haspopup="menu" aria-expanded={isAccountMenuOpen} onClick={() => setIsAccountMenuOpen((open) => !open)} className="grid h-10 w-10 place-items-center rounded-full border border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-600" aria-label={`Open account menu for ${user.name || user.email}`}>
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </button>
              {isAccountMenuOpen && (
                <div role="menu" className="absolute right-0 top-full mt-1.5 w-56 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-2xl">
                  <div className="border-b border-slate-800 px-3 py-2">
                    <p className="truncate text-sm font-semibold text-white">{user.name || 'User'}</p>
                    <p className="truncate text-xs text-slate-400">{user.email}</p>
                  </div>
                  {onLogout && (
                    <button type="button" role="menuitem" onClick={() => { setIsAccountMenuOpen(false); onLogout(); }} className="mt-1 flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-xs text-red-300 hover:bg-red-500/10">
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Sign out
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((open) => !open)}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="grid h-10 w-10 place-items-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 xl:hidden"
          >
            {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        <div className="flex basis-full md:hidden">{searchControl(true)}</div>
      </div>

      {isMobileMenuOpen && (
        <div id="mobile-navigation" className="absolute left-0 right-0 top-full max-h-[calc(100dvh-64px)] overflow-y-auto border-b border-slate-800 bg-slate-950 px-3 py-3 shadow-2xl">
          <nav aria-label="Mobile primary navigation" className="grid gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentView === item.id;
              return (
                <button key={item.id} type="button" onClick={() => { closeMobileMenu(); item.action(); }} aria-current={isActive ? 'page' : undefined} className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold ${isActive ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-200 hover:bg-slate-800'}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
            {onOpenCompare && (
              <button type="button" onClick={() => { closeMobileMenu(); onOpenCompare(); }} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold text-slate-200 hover:bg-slate-800">
                <Scale className="h-5 w-5 text-indigo-400" aria-hidden="true" />Compare districts
              </button>
            )}
            {onOpenAdmin && (
              <button type="button" onClick={() => { closeMobileMenu(); onOpenAdmin(); }} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/10">
                <Shield className="h-5 w-5" aria-hidden="true" />Admin workspace
              </button>
            )}
            <label className="mt-2 block px-1 text-xs font-semibold text-slate-400" htmlFor="mobile-division-filter">Division</label>
            <select id="mobile-division-filter" value={selectedDivision} onChange={(event) => setSelectedDivision(event.target.value)} className="mt-1 h-11 rounded-lg border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100">
              {BANGLADESH_DIVISIONS.map((division) => <option key={division} value={division}>{division}</option>)}
            </select>
            <label className="mt-3 block px-1 text-xs font-semibold text-slate-400" htmlFor="mobile-layer-filter">Map layer</label>
            <select
              id="mobile-layer-filter"
              value={activeLayer}
              onChange={(event) => setActiveLayer(event.target.value)}
              className="mt-1 h-11 rounded-lg border border-slate-700 bg-slate-800 px-3 text-sm text-slate-100"
            >
              <option value="standard">Standard Map</option>
              <option value="population">Population Density</option>
              <option value="literacy">Literacy Rate</option>
              <option value="forest">Forest Coverage</option>
            </select>
          </nav>
        </div>
      )}
    </header>
  );
}
