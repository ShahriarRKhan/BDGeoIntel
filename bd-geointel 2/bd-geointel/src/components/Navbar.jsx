import { useEffect, useRef, useState } from 'react';
import { Search, MapPin, Scale, Layers, Shield, Map, MapPinned, ChartNoAxesColumn, LayoutDashboard } from 'lucide-react';
import { BANGLADESH_DIVISIONS } from '../data/districtsData';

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
  onOpenDistrictMap,
  onOpenZillaMap,
  onOpenGoogleMap
}) {
  const layerMenuRef = useRef(null);
  const [isLayerMenuOpen, setIsLayerMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLayerMenuOpen) return;

    const closeOnOutsideClick = (event) => {
      if (!layerMenuRef.current?.contains(event.target)) setIsLayerMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsLayerMenuOpen(false);
    };

    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isLayerMenuOpen]);

  return (
    <header className="min-h-16 h-auto bg-slate-900/95 backdrop-blur border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-y-2 z-30 relative select-none">
      {/* Brand & Project Info */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 border border-emerald-400/30">
          <MapPin className="w-5 h-5 text-white" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-lg text-white tracking-tight flex items-center gap-1.5">
              BD GeoIntel
              <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                GIS + data
              </span>
            </h1>
          </div>
          <p className="text-xs text-slate-400 font-medium">
            SE-331 Capstone • Bangladesh District Analytics
          </p>
        </div>
      </div>

      {/* Global District Search & Division Filter */}
      <div className="hidden md:flex items-center gap-3 flex-1 max-w-xl mx-6">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search district (e.g. Sylhet, Bogura, ঢাকা)..."
            className="w-full bg-slate-800/80 hover:bg-slate-800 focus:bg-slate-800 border border-slate-700/80 focus:border-emerald-500 rounded-lg pl-10 pr-4 py-2 text-sm text-slate-200 placeholder-slate-400 focus:outline-none transition-all shadow-inner"
          />
        </div>

        <select
          value={selectedDivision}
          onChange={(e) => setSelectedDivision(e.target.value)}
          aria-label="Filter by Division"
          className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
        >
          {BANGLADESH_DIVISIONS.map((div) => (
            <option key={div} value={div}>
              {div}
            </option>
          ))}
        </select>
      </div>

      <div className="flex md:hidden basis-full">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search district"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search districts, rivers, attractions..."
            className="w-full bg-slate-800/80 border border-slate-700/80 focus:border-emerald-500 rounded-lg pl-10 pr-4 py-2 text-sm text-slate-200 placeholder-slate-400 focus:outline-none shadow-inner"
          />
        </div>
      </div>

      {/* Action Controls & Layer Switches */}
      <div className="flex items-center gap-2">
        {onOpenPresentation && (
          <button
            type="button"
            onClick={onOpenPresentation}
            aria-label="Return to presentation overview"
            title="Return to presentation overview"
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
          >
            <LayoutDashboard className="h-3.5 w-3.5 text-teal-300" />
            <span className="hidden sm:inline">Overview</span>
          </button>
        )}

        {onOpenDistrictMap && (
          <button
            type="button"
            onClick={onOpenDistrictMap}
            aria-label="Open 64-district boundary map"
            title="Open 64-district boundary map"
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white"
          >
            <Map className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">District Map</span>
          </button>
        )}

        {onOpenZillaMap && (
          <button
            type="button"
            onClick={onOpenZillaMap}
            aria-label="Open district intelligence map"
            title="Open district intelligence map"
            className="flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600/15 px-3 py-2 text-xs font-medium text-indigo-200 transition hover:bg-indigo-600/25 hover:text-white"
          >
            <ChartNoAxesColumn className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Zilla Data</span>
          </button>
        )}

        {onOpenGoogleMap && (
          <button
            type="button"
            onClick={onOpenGoogleMap}
            aria-label="Open Google map"
            title="Open Google map"
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/15 px-3 py-2 text-xs font-medium text-emerald-200 transition hover:bg-emerald-600/25 hover:text-white"
          >
            <MapPinned className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Google Map</span>
          </button>
        )}

        {/* Layer Selector */}
        <div className="relative" ref={layerMenuRef}>
          <button 
            type="button"
            aria-haspopup="menu"
            aria-expanded={isLayerMenuOpen}
            aria-controls="map-layer-menu"
            onClick={() => setIsLayerMenuOpen((open) => !open)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white transition"
            title="Switch map indicator layer"
          >
            <Layers className="w-3.5 h-3.5 text-teal-400" />
            <span className="hidden sm:inline">Layer:</span>
            <span className="text-emerald-400 capitalize">{activeLayer}</span>
          </button>
          
          {isLayerMenuOpen && <div id="map-layer-menu" role="menu" className="absolute right-0 top-full mt-1.5 w-48 bg-slate-800 border border-slate-700 rounded-lg shadow-xl py-1 z-50">
            <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              Map indicator layers
            </div>
            {[
              { id: 'standard', label: 'Standard Map' },
              { id: 'population', label: 'Population Density' },
              { id: 'literacy', label: 'Literacy Rate (%)' },
              { id: 'forest', label: 'Forest Coverage (%)' }
            ].map(layer => (
              <button
                key={layer.id}
                role="menuitemradio"
                aria-checked={activeLayer === layer.id}
                onClick={() => {
                  setActiveLayer(layer.id);
                  setIsLayerMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition ${
                  activeLayer === layer.id ? 'bg-emerald-500/10 text-emerald-400 font-semibold' : 'text-slate-300 hover:bg-slate-700/50'
                }`}
              >
                {layer.label}
                {activeLayer === layer.id && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>}
              </button>
            ))}
          </div>}
        </div>

        {/* Compare Button */}
        <button
          onClick={onOpenCompare}
          aria-label="Compare districts"
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 hover:text-white transition shadow-sm"
        >
          <Scale className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">Compare</span>
        </button>

        {/* Admin Access Button */}
        <button
          onClick={onOpenAdmin}
          aria-label="Open admin workspace"
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-semibold text-emerald-300 transition"
        >
          <Shield className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Admin workspace</span>
        </button>
      </div>
    </header>
  );
}
