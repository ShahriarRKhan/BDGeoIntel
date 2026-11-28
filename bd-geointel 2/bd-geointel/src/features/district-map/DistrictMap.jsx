import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, LoaderCircle } from 'lucide-react';
import { GeoJSON, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './district-map.css';
import {
  loadZillaData,
  getVerifiedAttributes,
  getEvents,
  getZillaSources
} from './data';
import {
  createQuantileScale,
  toggleSelection,
  getMetricValue,
  getDistrictLayerStyle,
  getMapTileFailureMessage,
  formatMetricValue,
  parseZillaMapUrl,
  writeZillaMapUrl
} from './mapUtils';
import ControlPanel from './ControlPanel';
import CompareView from './CompareView';
import BottomSheet from './BottomSheet';
import DistrictPanel from './DistrictPanel';
import { findZillaByPoint } from './zillaMap';

function MapViewController({ geoJson, selectedFeature, onDeselect }) {
  const map = useMap();

  useEffect(() => {
    if (!geoJson) return;
    const bounds = selectedFeature
      ? L.geoJSON(selectedFeature).getBounds()
      : L.geoJSON(geoJson).getBounds();
    const isMobile = window.matchMedia('(max-width: 767px)').matches;
    const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
    map.fitBounds(bounds, {
      paddingTopLeft: [24, 24],
      paddingBottomRight: selectedFeature && isMobile
        ? [24, 150]
        : selectedFeature && !isDesktop
          ? [424, 24]
          : [24, 24],
      maxZoom: selectedFeature ? 10 : 7,
      animate: false
    });
  }, [geoJson, map, selectedFeature]);

  useMapEvents({
    click: onDeselect
  });

  return null;
}

export default function DistrictMap({ onBackToDashboard, onOpenLocation }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [tileLoadError, setTileLoadError] = useState(false);
  const [selectedCode, setSelectedCode] = useState(() => parseZillaMapUrl(window.location.search).selectedCode);
  const [metricKey, setMetricKey] = useState(() => parseZillaMapUrl(window.location.search).metricKey);
  const [language, setLanguage] = useState(() => {
    const current = parseZillaMapUrl(window.location.search);
    if (new URLSearchParams(window.location.search).has('lang')) return current.language;
    try {
      return window.localStorage.getItem('bd-geointel:zilla-language') === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [systemTheme, setSystemTheme] = useState(() =>
    window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  );
  const [themePreference, setThemePreference] = useState(() => {
    try {
      return window.localStorage.getItem('bd-geointel:zilla-theme') || 'system';
    } catch {
      return 'system';
    }
  });
  const theme = themePreference === 'system' ? systemTheme : themePreference;
  const [selectedDivisions, setSelectedDivisions] = useState([]);
  const [range, setRange] = useState({ min: null, max: null });
  const [compareMode, setCompareMode] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [comparisonCodes, setComparisonCodes] = useState(() => parseZillaMapUrl(window.location.search).compareCodes);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);

  useEffect(() => {
    const updateOnlineStatus = () => setIsOffline(!navigator.onLine);
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
    };
  }, []);

  const selectZilla = useCallback((code) => {
    setSelectedCode(code);
    writeZillaMapUrl({
      selectedCode: code,
      metricKey,
      language,
      compareCodes: comparisonCodes
    });
  }, [comparisonCodes, language, metricKey]);

  const deselectZilla = useCallback(() => {
    if (!selectedCode) return;
    setSelectedCode('');
    writeZillaMapUrl({ metricKey, language, compareCodes: comparisonCodes });
  }, [comparisonCodes, language, metricKey, selectedCode]);

  useEffect(() => {
    const handlePopState = () => {
      const next = parseZillaMapUrl(window.location.search);
      setSelectedCode(next.selectedCode);
      setMetricKey(next.metricKey);
      setLanguage(next.language);
      setComparisonCodes(next.compareCodes);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') deselectZilla();
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [deselectZilla]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const updateSystemTheme = (event) => setSystemTheme(event.matches ? 'light' : 'dark');
    media.addEventListener('change', updateSystemTheme);
    return () => media.removeEventListener('change', updateSystemTheme);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('bd-geointel:zilla-language', language);
      if (themePreference === 'system') window.localStorage.removeItem('bd-geointel:zilla-theme');
      else window.localStorage.setItem('bd-geointel:zilla-theme', themePreference);
    } catch {
      setLocationMessage('Your browser blocked saving preferences. The map remains usable for this visit.');
    }
  }, [language, themePreference]);

  const load = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setData(await loadZillaData({ forceReload: true }));
    } catch (error) {
      setLoadError(error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isCurrent = true;
    loadZillaData().then((nextData) => {
      if (isCurrent) {
        setData(nextData);
        setMetricKey((current) =>
          nextData.definitions.some((item) => item.key === current)
            ? current
            : nextData.definitions[0]?.key || ''
        );
        setIsLoading(false);
      }
    }).catch((error) => {
      if (isCurrent) {
        setLoadError(error);
        setIsLoading(false);
      }
    });
    return () => { isCurrent = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const refreshPublishedContent = () => {
      if (document.visibilityState !== 'visible') return;
      loadZillaData({ forceReload: true }).then((nextData) => {
        if (active) setData(nextData);
      }).catch((error) => {
        if (active) setLoadError(error);
      });
    };
    window.addEventListener('focus', refreshPublishedContent);
    window.addEventListener('bd-geointel:district-content-updated', refreshPublishedContent);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshPublishedContent);
      window.removeEventListener('bd-geointel:district-content-updated', refreshPublishedContent);
    };
  }, []);

  const definition = data?.definitions.find((item) => item.key === metricKey);
  const attributesByCode = useMemo(() => {
    if (!data) return {};
    return Object.fromEntries(data.zillas.map((zilla) => [
      zilla.bbs_code,
      getVerifiedAttributes(zilla.bbs_code, data.valuesByCode)
    ]));
  }, [data]);
  const metricValues = useMemo(() => Object.values(attributesByCode)
    .map((attributes) => getMetricValue(attributes, metricKey))
    .filter(Number.isFinite), [attributesByCode, metricKey]);
  const scale = useMemo(() => createQuantileScale(metricValues), [metricValues]);
  const zillaByCode = useMemo(() => new Map(
    (data?.zillas || []).map((zilla) => [zilla.bbs_code, zilla])
  ), [data]);
  const selectedZilla = zillaByCode.get(selectedCode) || null;
  const selectedFeature = data?.geoJson.features.find(
    (feature) => feature.properties.bbs_code === selectedCode
  ) || null;
  const selectedValues = selectedZilla
    ? getVerifiedAttributes(selectedCode, data.valuesByCode)
    : [];
  const selectedEvents = selectedZilla
    ? getEvents(selectedCode, data.eventsByCode)
    : [];
  const selectedContent = selectedZilla
    ? data.contentByCode[selectedCode] || []
    : [];
  const selectedSources = selectedZilla
    ? getZillaSources(selectedCode, data.valuesByCode, data.eventsByCode, data.sources, selectedContent)
    : [];
  const selectedConflicts = selectedZilla
    ? data.conflicts.filter((conflict) => conflict.bbs_code === selectedCode)
    : [];
  const rangeExtent = useMemo(() => ({
    min: metricValues.length ? Math.min(...metricValues) : null,
    max: metricValues.length ? Math.max(...metricValues) : null
  }), [metricValues]);
  const selectedCompareZillas = (data?.zillas || []).filter((zilla) =>
    comparisonCodes.includes(zilla.bbs_code)
  );

  useEffect(() => {
    if (!data || !metricKey) return;
    const current = parseZillaMapUrl(window.location.search);
    if (
      current.metricKey !== metricKey ||
      current.language !== language ||
      current.compareCodes.join(',') !== comparisonCodes.join(',')
    ) {
      writeZillaMapUrl({
        selectedCode,
        metricKey,
        language,
        compareCodes: comparisonCodes,
        replace: true
      });
    }
  }, [comparisonCodes, data, language, metricKey, selectedCode]);

  const handleComparisonToggle = (code) => {
    const nextCodes = toggleSelection(comparisonCodes, code);
    setComparisonCodes(nextCodes);
    writeZillaMapUrl({
      selectedCode,
      metricKey,
      language,
      compareCodes: nextCodes
    });
  };

  const handleLocationRequest = () => {
    setLocationMessage('');
    if (!navigator.geolocation) {
      setLocationMessage('Location is not supported by this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const feature = findZillaByPoint(coords.latitude, coords.longitude, data?.geoJson);
        if (!feature) {
          setLocationMessage('Your location is outside the mapped Bangladesh districts.');
          return;
        }
        setLocationMessage('');
        selectZilla(feature.properties.bbs_code);
      },
      (error) => {
        if (error.code === 1) {
          setLocationMessage('Location permission was denied. Enable it in browser settings to try again.');
        } else if (error.code === 3) {
          setLocationMessage('Location lookup timed out. Please try again.');
        } else {
          setLocationMessage('Your location could not be determined. Please try again.');
        }
      },
      { enableHighAccuracy: false, maximumAge: 0, timeout: 10000 }
    );
  };

  const handleDivisionToggle = (division) => {
    setSelectedDivisions((current) => {
      if (!division) return [];
      return current.includes(division)
        ? current.filter((item) => item !== division)
        : [...current, division];
    });
  };

  const handleMetricChange = (key) => {
    setMetricKey(key);
    const nextRange = { min: null, max: null };
    setRange(nextRange);
    writeZillaMapUrl({ selectedCode, metricKey: key, language, compareCodes: comparisonCodes });
  };

  const handleReset = () => {
    setSelectedCode('');
    setSelectedDivisions([]);
    setRange({ min: null, max: null });
    setComparisonCodes([]);
    setCompareMode(false);
    setLocationMessage('');
    const defaultMetric = data?.definitions[0]?.key || '';
    setMetricKey(defaultMetric);
    writeZillaMapUrl({ metricKey: defaultMetric, language, compareCodes: [] });
  };

  if (loadError) {
    return (
      <main className="grid h-dvh place-items-center bg-slate-950 p-6 text-slate-100">
        <section role="alert" className="max-w-md rounded-2xl border border-rose-400/40 bg-slate-900 p-6 shadow-xl">
          <AlertTriangle className="mb-3 h-6 w-6 text-rose-300" aria-hidden="true" />
          <h1 className="text-lg font-semibold">District map data could not be loaded</h1>
          <p className="mt-2 text-sm text-slate-300">{loadError.message}</p>
          <button type="button" onClick={load} className="mt-4 min-h-11 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300">
            Retry
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className={`zilla-map-theme-${theme} relative flex h-dvh w-full flex-col overflow-hidden bg-slate-950 text-slate-100 lg:flex-row`}>
      <ControlPanel
        zillas={data?.zillas || []}
        aliases={data?.aliases || []}
        definitions={data?.definitions || []}
        definition={definition}
        metricKey={metricKey}
        metricValues={metricValues}
        scale={scale}
        selectedDivisions={selectedDivisions}
        onDivisionToggle={handleDivisionToggle}
        range={range}
        rangeExtent={rangeExtent}
        onRangeChange={setRange}
        compareMode={compareMode}
        onCompareModeChange={setCompareMode}
        comparisonCodes={comparisonCodes}
        onComparisonToggle={handleComparisonToggle}
        onCompareOpen={() => setIsCompareOpen(true)}
        language={language}
        onLanguageChange={(nextLanguage) => {
          setLanguage(nextLanguage);
          writeZillaMapUrl({ selectedCode, metricKey, language: nextLanguage, compareCodes: comparisonCodes });
        }}
        theme={theme}
        onThemeChange={setThemePreference}
        onMetricChange={handleMetricChange}
        onSelectZilla={(zilla) => selectZilla(zilla.bbs_code)}
        onFindLocation={handleLocationRequest}
        onOpenLocation={onOpenLocation}
        locationMessage={locationMessage}
        onReset={handleReset}
        onBackToDashboard={onBackToDashboard}
        mobileExpanded={mobileExpanded}
        onMobileExpandedChange={setMobileExpanded}
      />
      {isLoading && (
        <>
          <div className="absolute inset-x-0 top-0 z-[850] h-1 overflow-hidden bg-slate-700" role="progressbar" aria-label="Loading district map data">
            <div className="h-full w-1/3 animate-pulse bg-emerald-400" />
          </div>
          <p role="status" className="absolute left-1/2 top-2 z-[800] -translate-x-1/2 rounded-full bg-slate-900/95 px-3 py-2 text-xs text-slate-200 shadow">
            <LoaderCircle className="mr-2 inline h-4 w-4 animate-spin" aria-hidden="true" />
            Loading district boundaries…
          </p>
        </>
      )}
      {isOffline && (
        <p role="status" className="absolute left-1/2 top-3 z-[820] -translate-x-1/2 rounded-full border border-amber-400/40 bg-slate-950/95 px-3 py-2 text-center text-[11px] text-amber-100 shadow">
          Offline data available; map tiles may be unavailable.
        </p>
      )}

      <section className="absolute inset-0 z-0 min-h-0 flex-1 lg:relative lg:z-auto" aria-label="Bangladesh district map">
        {data ? (
          <MapContainer
            center={[23.7, 90.35]}
            zoom={7}
            minZoom={6}
            maxZoom={13}
            zoomControl={false}
            className="h-full w-full"
            scrollWheelZoom
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              eventHandlers={{ tileerror: () => setTileLoadError(true) }}
            />
            <MapViewController
              geoJson={data.geoJson}
              selectedFeature={selectedFeature}
              onDeselect={deselectZilla}
            />
            <GeoJSON
              data={data.geoJson}
              key={`${metricKey}-${selectedCode}`}
              style={(feature) => {
                const code = feature.properties.bbs_code;
                const value = getMetricValue(attributesByCode[code] || [], metricKey);
                const isSelected = code === selectedCode;
                const hasSelection = Boolean(selectedCode);
                const inDivisionFilter = selectedDivisions.length === 0 ||
                  selectedDivisions.includes(feature.properties.division);
                const inRange = value == null ||
                  ((range.min == null || value >= range.min) && (range.max == null || value <= range.max));
                const isDimmed = !inDivisionFilter || !inRange;
                return getDistrictLayerStyle({
                  isSelected,
                  hasSelection,
                  isDimmed,
                  value,
                  scale
                });
              }}
              onEachFeature={(feature, layer) => {
                const zilla = zillaByCode.get(feature.properties.bbs_code);
                const value = getMetricValue(attributesByCode[feature.properties.bbs_code] || [], metricKey);
                const code = feature.properties.bbs_code;
                const tooltipName = zilla
                  ? `${zilla.name_en} · ${zilla.name_bn}`
                  : feature.properties.name_en;
                layer.bindTooltip(
                  `${tooltipName}<br>${formatMetricValue(value, definition)}`,
                  { sticky: true, direction: 'top', className: 'zilla-map-tooltip' }
                );
                if (window.matchMedia('(pointer: coarse)').matches) layer.unbindTooltip();
                layer.once('add', () => {
                  const path = layer.getElement();
                  if (!path) return;
                  path.setAttribute('tabindex', '0');
                  path.setAttribute('role', 'button');
                  path.setAttribute('aria-label', `${tooltipName}. ${formatMetricValue(value, definition)}. Select district.`);
                  path.addEventListener('keydown', (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    selectZilla(code);
                  });
                });
                layer.on('mouseover', () => {
                  if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) return;
                  layer.setStyle({ weight: 2.5, color: '#f8fafc' });
                  layer.bringToFront();
                });
                layer.on('mouseout', () => layer.setStyle({
                  color: '#111827',
                  weight: feature.properties.bbs_code === selectedCode ? 2.5 : 1.25
                }));
                layer.on('click', (event) => {
                  L.DomEvent.stopPropagation(event.originalEvent);
                  selectZilla(code);
                });
              }}
            />
          </MapContainer>
        ) : (
          <div className="grid h-full place-items-center bg-slate-800 text-sm text-slate-300">
            Preparing district map…
          </div>
        )}
        <details className="zilla-map-panel absolute bottom-3 left-3 z-[400] max-w-[min(28rem,calc(100%-1.5rem))] rounded-lg border border-slate-700 bg-slate-900/95 p-2 text-[10px] text-slate-300 shadow-lg">
          <summary className="min-h-8 cursor-pointer px-1 py-1 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
            Data &amp; license attribution
          </summary>
          <ul className="max-h-32 space-y-1 overflow-y-auto px-1 pb-1">
            {(data?.sources || []).map((source) => (
              <li key={source.id}>{source.attribution}</li>
            ))}
            <li>Map tiles: © OpenStreetMap contributors.</li>
          </ul>
        </details>
        {tileLoadError && (
          <p role="status" className="zilla-map-panel absolute left-3 top-3 z-[450] max-w-xs rounded-lg border border-amber-500/40 bg-slate-950/95 p-3 text-xs text-amber-100 shadow-lg">
            {getMapTileFailureMessage(tileLoadError)}
          </p>
        )}
        {data?.backendError && (
          <p role="status" className="zilla-map-panel absolute bottom-14 left-3 z-[390] max-w-sm rounded-lg border border-amber-500/40 bg-slate-950/95 p-3 text-xs text-amber-100 shadow-lg">
            Live approved district content is unavailable; showing bundled data. {data.backendError}
          </p>
        )}
        {!selectedZilla && !isLoading && (
          <div className="absolute bottom-14 right-3 z-[400] max-w-56 rounded-xl border border-slate-700 bg-slate-950/95 p-3 text-xs text-slate-200 shadow-lg">
            Select a district on the map or search for Cumilla, Bogura, or ঢাকা.
          </div>
        )}
      </section>
      {selectedZilla && (
        <>
          <div aria-live="polite" className="zilla-map-panel absolute right-0 top-0 z-[900] hidden h-full w-[400px] border-l border-slate-700 bg-slate-950/98 p-2 shadow-2xl md:block lg:hidden">
            <DistrictPanel
              zilla={selectedZilla}
              definitions={data.definitions}
              values={selectedValues}
              events={selectedEvents}
              districtContent={selectedContent}
              sources={selectedSources}
              allZillas={data.zillas}
              valuesByCode={data.valuesByCode}
              conflicts={selectedConflicts}
              onMetricSelect={handleMetricChange}
              onClose={deselectZilla}
              onCompare={() => {
                if (!comparisonCodes.includes(selectedCode)) handleComparisonToggle(selectedCode);
                setCompareMode(true);
                setIsCompareOpen(true);
              }}
              language={language}
              embedded
            />
          </div>
          <aside aria-live="polite" className="zilla-map-panel relative z-10 hidden h-full w-[400px] shrink-0 border-l border-slate-700 bg-slate-950/98 p-2 lg:block">
            <DistrictPanel
              zilla={selectedZilla}
              definitions={data.definitions}
              values={selectedValues}
              events={selectedEvents}
              districtContent={selectedContent}
              sources={selectedSources}
              allZillas={data.zillas}
              valuesByCode={data.valuesByCode}
              conflicts={selectedConflicts}
              onMetricSelect={handleMetricChange}
              onClose={deselectZilla}
              onCompare={() => {
                if (!comparisonCodes.includes(selectedCode)) handleComparisonToggle(selectedCode);
                setCompareMode(true);
                setIsCompareOpen(true);
              }}
              language={language}
              embedded
            />
          </aside>
          <BottomSheet
            zilla={selectedZilla}
            definitions={data.definitions}
            values={selectedValues}
            events={selectedEvents}
            districtContent={selectedContent}
            sources={selectedSources}
            allZillas={data.zillas}
            valuesByCode={data.valuesByCode}
            conflicts={selectedConflicts}
            onMetricSelect={handleMetricChange}
            onClose={deselectZilla}
            onCompare={() => {
              if (!comparisonCodes.includes(selectedCode)) handleComparisonToggle(selectedCode);
              setCompareMode(true);
              setIsCompareOpen(true);
            }}
            language={language}
          />
        </>
      )}
      {isCompareOpen && (
        <CompareView
          zillas={selectedCompareZillas}
          definitions={data?.definitions || []}
          valuesByCode={data?.valuesByCode || {}}
          onClose={() => setIsCompareOpen(false)}
          onSwap={() => {
            const swapped = [...comparisonCodes].reverse();
            setComparisonCodes(swapped);
            writeZillaMapUrl({ selectedCode, metricKey, language, compareCodes: swapped });
          }}
        />
      )}
    </main>
  );
}
