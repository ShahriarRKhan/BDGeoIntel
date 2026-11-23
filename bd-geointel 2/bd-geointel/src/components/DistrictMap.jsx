import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  Marker,
  Pane,
  Popup,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap
} from 'react-leaflet';
import L from 'leaflet';
import { Filter, Layers, Maximize, RotateCcw, X } from 'lucide-react';
import AdminBoundaryLayer from './AdminBoundaryLayer';
import districtBoundaryUrl from '../data/bangladeshDistrictBoundaries.json?url';
import { BANGLADESH_BOUNDS } from '../lib/mapUtils';
import {
  DISTRICT_DIVISIONS,
  DISTRICT_FILL_MODES,
  DIVISION_COLORS,
  DIVISION_OUTLINE_COLORS,
  DISTRICT_MAP_MAX_ZOOM,
  filterDistrictFeatures,
  getDistrictStyle,
  getDistrictName,
  isValidDistrictBoundaryCollection,
  MAP_BACKGROUNDS,
  readDistrictFillMode,
  writeDistrictFillMode
} from '../lib/districtMap';
import {
  ADMIN_BOUNDARY_MODES,
  createUpazilaDataLoader,
  filterUpazilaFeatures,
  getBoundaryId,
  getBoundaryName,
  getPointOnFeature,
  isFullDetailZoom,
  parseBoundaryUrlState,
  readBoundaryMode,
  serializeBoundaryUrlState,
  writeBoundaryMode
} from '../lib/adminBoundaryMap';

const BOUNDARY_ATTRIBUTION =
  'District boundaries: <a href="http://drip.plancomm.gov.bd/BasicMap/MapViewer">DRIP MapViewer</a>';
const LABEL_ICON = L.divIcon({
  className: 'district-label-anchor',
  iconSize: [0, 0],
  iconAnchor: [0, 0]
});
let districtBoundaryRequest;

function getInitialFillPreference() {
  try {
    return readDistrictFillMode(window.localStorage);
  } catch (error) {
    return { mode: 'auto', error };
  }
}

function getInitialBoundaryPreference() {
  const urlState = parseBoundaryUrlState(window.location.search);
  const hasBoundaryParameter = new URLSearchParams(window.location.search).has('boundary');
  try {
    const preference = readBoundaryMode(window.localStorage);
    return {
      mode: hasBoundaryParameter ? urlState.boundary : preference.mode,
      urlState,
      error: preference.error
    };
  } catch (error) {
    return {
      mode: hasBoundaryParameter ? urlState.boundary : 'district',
      urlState,
      error
    };
  }
}

function loadDistrictBoundaryCollection() {
  if (!districtBoundaryRequest) {
    districtBoundaryRequest = fetch(districtBoundaryUrl)
      .then((response) => {
        if (!response.ok) throw new Error(`Boundary data request failed (${response.status}).`);
        return response.json();
      })
      .then((collection) => {
        if (!isValidDistrictBoundaryCollection(collection)) {
          throw new Error('Boundary data must contain 64 unique district polygons.');
        }
        return collection;
      })
      .catch((error) => {
        districtBoundaryRequest = null;
        throw error;
      });
  }

  return districtBoundaryRequest;
}

function MapViewportController({ fitFeature, resetViewKey }) {
  const map = useMap();
  const wasInitialized = useRef(false);
  const previousResetViewKey = useRef(resetViewKey);
  const previousFitFeatureKey = useRef(null);

  useEffect(() => {
    const fitFeatureKey = fitFeature
      ? String(fitFeature.properties?.feature_id ?? fitFeature.properties?.dist_code ?? '')
      : null;
    if (!wasInitialized.current) {
      wasInitialized.current = true;
      previousFitFeatureKey.current = fitFeatureKey;
      map.fitBounds(BANGLADESH_BOUNDS, {
        padding: [32, 32],
        maxZoom: 7,
        animate: false
      });
      return;
    }

    if (previousResetViewKey.current !== resetViewKey) {
      previousResetViewKey.current = resetViewKey;
      previousFitFeatureKey.current = null;
      map.fitBounds(BANGLADESH_BOUNDS, {
        padding: [32, 32],
        maxZoom: 7,
        animate: false
      });
    } else if (fitFeature && fitFeatureKey !== previousFitFeatureKey.current) {
      previousFitFeatureKey.current = fitFeatureKey;
      const bounds = L.geoJSON(fitFeature).getBounds();
      map.fitBounds(bounds, {
        padding: [80, 80],
        maxZoom: fitFeature.properties?.feature_id ? 12 : 9,
        animate: false
      });
    } else if (!fitFeature) {
      previousFitFeatureKey.current = null;
    }
  }, [fitFeature, map, resetViewKey]);

  useEffect(() => {
    map.attributionControl.addAttribution(BOUNDARY_ATTRIBUTION);
    return () => map.attributionControl.removeAttribution(BOUNDARY_ATTRIBUTION);
  }, [map]);

  return null;
}

function MapZoomObserver({ onZoomEnd }) {
  const map = useMap();

  useEffect(() => {
    let timeoutId;
    const handleZoomEnd = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        const zoom = map.getZoom();
        map.getContainer().style.setProperty(
          '--district-label-opacity',
          String(zoom <= 9 ? 1 : Math.max(0, 10 - zoom))
        );
        map.getContainer().style.setProperty(
          '--upazila-label-opacity',
          String(Math.max(0, Math.min(1, 12 - zoom)))
        );
        onZoomEnd(zoom);
      }, 100);
    };

    onZoomEnd(map.getZoom());
    map.on('zoomend', handleZoomEnd);
    return () => {
      window.clearTimeout(timeoutId);
      map.off('zoomend', handleZoomEnd);
    };
  }, [map, onZoomEnd]);

  return null;
}

function DistrictLabels({ features, selectedCode, show, zoomLevel }) {
  const map = useMap();
  const [visibleCodes, setVisibleCodes] = useState([]);

  useEffect(() => {
    if (!show || zoomLevel >= 10 || zoomLevel < 7.5) {
      setVisibleCodes([]);
      return;
    }

    const labelCandidates = [...features]
      .sort((left, right) => Number(right.properties.dist_code === selectedCode) -
        Number(left.properties.dist_code === selectedCode))
      .map((feature) => ({
        feature,
        point: map.latLngToContainerPoint([
          feature.properties.CNT_LAT,
          feature.properties.CNT_LONG
        ])
      }));
    const accepted = [];

    for (const candidate of labelCandidates) {
      const overlaps = accepted.some(({ point }) =>
        Math.abs(point.x - candidate.point.x) < 76 &&
        Math.abs(point.y - candidate.point.y) < 22
      );
      if (!overlaps) accepted.push(candidate);
    }

    setVisibleCodes(accepted.map(({ feature }) => feature.properties.dist_code));
  }, [features, map, selectedCode, show, zoomLevel]);

  return visibleCodes.map((code) => {
    const feature = features.find(({ properties }) => properties.dist_code === code);
    if (!feature) return null;

    return (
      <Marker
        key={code}
        position={[feature.properties.CNT_LAT, feature.properties.CNT_LONG]}
        icon={LABEL_ICON}
        pane="district-labels"
        interactive={false}
      >
        <Tooltip permanent direction="center" className="district-label" pane="district-labels">
          {getDistrictName(feature)}
        </Tooltip>
      </Marker>
    );
  });
}

function UpazilaLabels({
  features,
  selectedUpazilaId,
  districtCode,
  show,
  zoomLevel
}) {
  const map = useMap();
  const [visibleIds, setVisibleIds] = useState([]);

  useEffect(() => {
    const minimumZoom = districtCode === 'all' ? 10 : 9;
    const updateVisibleLabels = () => {
      if (!show || zoomLevel < minimumZoom || zoomLevel >= 12) {
        setVisibleIds([]);
        return;
      }

      const visibleBounds = map.getBounds().pad(0.08);
      const candidates = features
        .map((feature) => {
          const point = getPointOnFeature(feature);
          if (!point) return null;
          const position = [point[1], point[0]];
          if (!visibleBounds.contains(position)) return null;
          return {
            feature,
            name: getBoundaryName(feature, 'upazila'),
            id: getBoundaryId(feature, 'upazila'),
            point: map.latLngToContainerPoint(position)
          };
        })
        .filter(Boolean)
        .sort((left, right) =>
          Number(right.id === selectedUpazilaId) - Number(left.id === selectedUpazilaId)
        );
      const accepted = [];

      for (const candidate of candidates) {
        const width = Math.min(160, candidate.name.length * 6.5 + 10);
        const overlaps = accepted.some(({ point, width: otherWidth }) =>
          Math.abs(point.x - candidate.point.x) < (otherWidth + width) / 2 &&
          Math.abs(point.y - candidate.point.y) < 20
        );
        if (!overlaps) accepted.push({ ...candidate, width });
      }
      setVisibleIds(accepted.map(({ id }) => id));
    };

    updateVisibleLabels();
    map.on('moveend', updateVisibleLabels);
    return () => map.off('moveend', updateVisibleLabels);
  }, [districtCode, features, map, selectedUpazilaId, show, zoomLevel]);

  return visibleIds.map((id) => {
    const feature = features.find((candidate) => getBoundaryId(candidate, 'upazila') === id);
    if (!feature) return null;
    const point = getPointOnFeature(feature);
    if (!point) return null;

    return (
      <Marker
        key={id}
        position={[point[1], point[0]]}
        icon={LABEL_ICON}
        pane="district-labels"
        interactive={false}
      >
        <Tooltip permanent direction="center" className="upazila-label" pane="district-labels">
          {getBoundaryName(feature, 'upazila')}
        </Tooltip>
      </Marker>
    );
  });
}

export default function DistrictMap() {
  const [initialBoundaryPreference] = useState(getInitialBoundaryPreference);
  const [fillPreference, setFillPreference] = useState(getInitialFillPreference);
  const [storageWarning, setStorageWarning] = useState(() =>
    fillPreference.error ? 'Fill preference could not be read from browser storage.' : ''
  );
  const [boundaryStorageWarning, setBoundaryStorageWarning] = useState(() =>
    initialBoundaryPreference.error
      ? 'Boundary preference could not be read from browser storage.'
      : ''
  );
  const { mode: fillMode } = fillPreference;
  const [boundaryMode, setBoundaryMode] = useState(initialBoundaryPreference.mode);
  const [districtFeatures, setDistrictFeatures] = useState([]);
  const [isLoadingBoundaries, setIsLoadingBoundaries] = useState(true);
  const [boundaryError, setBoundaryError] = useState(null);
  const [division, setDivision] = useState('All Divisions');
  const [districtCode, setDistrictCode] = useState(initialBoundaryPreference.urlState.district);
  const [query, setQuery] = useState('');
  const [selectedDistrictCode, setSelectedDistrictCode] = useState(
    initialBoundaryPreference.urlState.district === 'all'
      ? null
      : initialBoundaryPreference.urlState.district
  );
  const [selectedUpazilaId, setSelectedUpazilaId] = useState(
    initialBoundaryPreference.urlState.upazila || null
  );
  const [fitDistrictCode, setFitDistrictCode] = useState(
    initialBoundaryPreference.urlState.district === 'all'
      ? null
      : initialBoundaryPreference.urlState.district
  );
  const [fitUpazilaId, setFitUpazilaId] = useState(null);
  const [popupState, setPopupState] = useState(null);
  const [hoveredDistrictCode, setHoveredDistrictCode] = useState(null);
  const [hoveredUpazilaId, setHoveredUpazilaId] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(7);
  const [backgroundId, setBackgroundId] = useState('open-street');
  const [activeMenu, setActiveMenu] = useState(null);
  const [showLabels, setShowLabels] = useState(false);
  const [showUpazilaLabels, setShowUpazilaLabels] = useState(true);
  const [upazilaManifest, setUpazilaManifest] = useState(null);
  const [upazilaFeatures, setUpazilaFeatures] = useState([]);
  const [isLoadingUpazilas, setIsLoadingUpazilas] = useState(false);
  const [upazilaError, setUpazilaError] = useState(null);
  const [loadAllUpazilasRequested, setLoadAllUpazilasRequested] = useState(false);
  const [upazilaRetry, setUpazilaRetry] = useState(0);
  const [resetViewKey, setResetViewKey] = useState(0);
  const [hasTileError, setHasTileError] = useState(false);
  const [tileLayerRevision, setTileLayerRevision] = useState(0);
  const controlsRef = useRef(null);
  const legendRef = useRef(null);
  const popupContentRef = useRef(null);
  const isInitialFillMode = useRef(true);
  const isInitialBoundaryMode = useRef(true);
  const upazilaLoaderRef = useRef(null);
  if (!upazilaLoaderRef.current) {
    upazilaLoaderRef.current = createUpazilaDataLoader((...args) => window.fetch(...args));
  }
  const handleZoomEnd = useMemo(() => (zoom) => setZoomLevel(zoom), []);

  useEffect(() => {
    if (isInitialFillMode.current) {
      isInitialFillMode.current = false;
      if (fillPreference.error) {
        console.error('Failed to read the district map fill preference.', fillPreference.error);
      }
      return;
    }

    let error;
    try {
      error = writeDistrictFillMode(window.localStorage, fillMode);
    } catch (storageError) {
      error = storageError;
    }

    if (error) {
      console.error('Failed to save the district map fill preference.', error);
      setStorageWarning('Fill mode is active, but browser storage could not save this preference.');
      return;
    }
    setStorageWarning('');
  }, [fillMode, fillPreference.error]);

  useEffect(() => {
    if (isInitialBoundaryMode.current) {
      isInitialBoundaryMode.current = false;
      if (initialBoundaryPreference.error) {
        console.error('Failed to read the boundary map preference.', initialBoundaryPreference.error);
      }
      return;
    }

    let error;
    try {
      error = writeBoundaryMode(window.localStorage, boundaryMode);
    } catch (storageError) {
      error = storageError;
    }
    if (error) {
      console.error('Failed to save the boundary map preference.', error);
      setBoundaryStorageWarning('Boundary mode is active, but browser storage could not save this preference.');
      return;
    }
    setBoundaryStorageWarning('');
  }, [boundaryMode, initialBoundaryPreference.error]);

  useEffect(() => {
    const search = serializeBoundaryUrlState(window.location.search, {
      boundary: boundaryMode,
      district: districtCode,
      upazila: selectedUpazilaId
    });
    const nextUrl = `${window.location.pathname}${search}${window.location.hash}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [boundaryMode, districtCode, selectedUpazilaId]);

  useEffect(() => {
    let isCurrent = true;
    loadDistrictBoundaryCollection()
      .then((collection) => {
        if (isCurrent) {
          setDistrictFeatures(collection.features);
        }
      })
      .catch((error) => {
        if (isCurrent) {
          console.error('Failed to load Bangladesh district boundaries.', error);
          setBoundaryError('District boundary data could not be loaded. Reload the page to retry.');
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoadingBoundaries(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (boundaryMode !== 'upazila') return undefined;
    let isCurrent = true;
    upazilaLoaderRef.current.getManifest()
      .then((manifest) => {
        if (isCurrent) {
          setUpazilaManifest(manifest);
          setUpazilaError(null);
        }
      })
      .catch((error) => {
        if (isCurrent) {
          console.error('Failed to load the upazila manifest.', error);
          setUpazilaError('Upazila index could not be loaded.');
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [boundaryMode, upazilaRetry]);

  useEffect(() => {
    if (
      boundaryMode !== 'upazila' ||
      !upazilaManifest ||
      (districtCode === 'all' && !loadAllUpazilasRequested)
    ) {
      setUpazilaFeatures([]);
      setIsLoadingUpazilas(false);
      return undefined;
    }
    if (
      districtCode !== 'all' &&
      !upazilaManifest.districts.some(({ district_code: code }) => String(code) === districtCode)
    ) {
      setUpazilaFeatures([]);
      setIsLoadingUpazilas(false);
      setUpazilaError(`District code ${districtCode} is not present in the upazila index.`);
      return undefined;
    }

    let isCurrent = true;
    const detail = isFullDetailZoom(zoomLevel) ? 'full' : 'simplified';
    setIsLoadingUpazilas(true);
    setUpazilaError(null);
    const request = districtCode === 'all'
      ? upazilaLoaderRef.current.getAll(upazilaManifest, detail)
      : upazilaLoaderRef.current.getDistrict(districtCode, detail);

    request
      .then((features) => {
        if (isCurrent) {
          setUpazilaFeatures(features);
          setUpazilaError(null);
        }
      })
      .catch((error) => {
        if (isCurrent) {
          console.error(`Failed to load ${detail} upazila boundaries.`, error);
          setUpazilaError('Upazila boundaries could not be loaded. Retry the request.');
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoadingUpazilas(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [
    boundaryMode,
    districtCode,
    loadAllUpazilasRequested,
    upazilaManifest,
    upazilaRetry,
    zoomLevel
  ]);

  useEffect(() => {
    if (
      selectedUpazilaId &&
      upazilaFeatures.length > 0 &&
      !upazilaFeatures.some((feature) => getBoundaryId(feature, 'upazila') === selectedUpazilaId)
    ) {
      setSelectedUpazilaId(null);
      setPopupState(null);
      setFitUpazilaId(null);
    }
  }, [selectedUpazilaId, upazilaFeatures]);

  useEffect(() => {
    for (const element of [controlsRef.current, legendRef.current, popupContentRef.current]) {
      if (element) L.DomEvent.disableScrollPropagation(element);
    }
  }, [popupState]);

  const districtOptions = useMemo(
    () => [...districtFeatures].sort((left, right) =>
      getDistrictName(left).localeCompare(getDistrictName(right), 'en')
    ),
    [districtFeatures]
  );
  const visibleFeatures = useMemo(
    () => filterDistrictFeatures({
      features: districtFeatures,
      division,
      query: boundaryMode === 'district' ? query : ''
    }),
    [boundaryMode, districtFeatures, division, query]
  );
  const visibleUpazilaFeatures = useMemo(
    () => filterUpazilaFeatures(upazilaFeatures, {
      districtCode,
      query: boundaryMode === 'upazila' ? query : ''
    }),
    [boundaryMode, districtCode, query, upazilaFeatures]
  );
  const selectedFeature = districtFeatures.find(
    (feature) => feature.properties.dist_code === selectedDistrictCode
  ) ?? null;
  const selectedUpazilaFeature = upazilaFeatures.find(
    (feature) => getBoundaryId(feature, 'upazila') === selectedUpazilaId
  ) ?? null;
  const fitFeature = fitUpazilaId
    ? upazilaFeatures.find((feature) => getBoundaryId(feature, 'upazila') === fitUpazilaId) ?? null
    : districtFeatures.find((feature) => feature.properties.dist_code === fitDistrictCode) ?? null;
  const popupDistrictFeature = districtFeatures.find(
    (feature) => feature.properties.dist_code === popupState?.districtCode
  ) ?? null;
  const popupUpazilaFeature = upazilaFeatures.find(
    (feature) => getBoundaryId(feature, 'upazila') === popupState?.upazilaId
  ) ?? null;
  const upazilaOptions = upazilaManifest?.districts
    .find(({ district_code: code }) => String(code) === districtCode)?.upazilas ?? [];
  const background = MAP_BACKGROUNDS.find(({ id }) => id === backgroundId) ?? MAP_BACKGROUNDS[0];
  const legendFillOpacity = getDistrictStyle(zoomLevel, {
    division: 'Dhaka',
    fillMode
  }).fillOpacity;
  const legendDimmed = legendFillOpacity < 0.15;

  useEffect(() => {
    if (boundaryMode === 'district' && query.trim() && visibleFeatures.length === 1) {
      const code = visibleFeatures[0].properties.dist_code;
      setDistrictCode(code);
      setSelectedDistrictCode(code);
      setFitDistrictCode(code);
      setFitUpazilaId(null);
    } else if (
      boundaryMode === 'upazila' &&
      query.trim() &&
      visibleUpazilaFeatures.length === 1
    ) {
      const feature = visibleUpazilaFeatures[0];
      const id = getBoundaryId(feature, 'upazila');
      setDistrictCode(String(feature.properties.district_code));
      setSelectedDistrictCode(String(feature.properties.district_code));
      setSelectedUpazilaId(id);
      setFitDistrictCode(null);
      setFitUpazilaId(id);
      const point = getPointOnFeature(feature);
      if (point) {
        setPopupState({
          districtCode: String(feature.properties.district_code),
          upazilaId: id,
          position: [point[1], point[0]]
        });
      }
    }
  }, [boundaryMode, query, visibleFeatures, visibleUpazilaFeatures]);

  useEffect(() => {
    if (!selectedUpazilaId || !selectedUpazilaFeature || popupState?.upazilaId) return;
    const point = getPointOnFeature(selectedUpazilaFeature);
    if (!point) return;
    setPopupState({
      districtCode: String(selectedUpazilaFeature.properties.district_code),
      upazilaId: selectedUpazilaId,
      position: [point[1], point[0]]
    });
    setFitUpazilaId(selectedUpazilaId);
  }, [popupState?.upazilaId, selectedUpazilaFeature, selectedUpazilaId]);

  useEffect(() => {
    if (!popupState) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setPopupState(null);
        setSelectedDistrictCode(null);
        setSelectedUpazilaId(null);
        setDistrictCode('all');
        setFitDistrictCode(null);
        setFitUpazilaId(null);
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [popupState]);

  useEffect(() => {
    if (!activeMenu) return undefined;

    const closeOnOutsideClick = (event) => {
      if (!controlsRef.current?.contains(event.target)) setActiveMenu(null);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setActiveMenu(null);
    };

    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [activeMenu]);

  const handleDivisionChange = (event) => {
    setDivision(event.target.value);
    setDistrictCode('all');
    setSelectedDistrictCode(null);
    setSelectedUpazilaId(null);
    setFitDistrictCode(null);
    setFitUpazilaId(null);
    setLoadAllUpazilasRequested(false);
    setPopupState(null);
  };

  const handleDistrictChange = (event) => {
    const nextCode = event.target.value;
    setDistrictCode(nextCode);
    setSelectedDistrictCode(nextCode === 'all' ? null : nextCode);
    setFitDistrictCode(nextCode === 'all' ? null : nextCode);
    setSelectedUpazilaId(null);
    setFitUpazilaId(null);
    setLoadAllUpazilasRequested(false);
    setPopupState(null);
    setQuery('');
  };

  const handleMapDistrictSelect = (feature, position) => {
    const code = String(feature.properties.dist_code);
    setDistrictCode(code);
    setSelectedDistrictCode(code);
    setLoadAllUpazilasRequested(false);
    setFitDistrictCode(null);
    setFitUpazilaId(null);
    setSelectedUpazilaId(null);
    setPopupState(position
      ? { districtCode: code, position }
      : null);
  };

  const handleMapUpazilaSelect = (feature, position) => {
    const code = String(feature.properties.district_code);
    const id = getBoundaryId(feature, 'upazila');
    setDistrictCode(code);
    setSelectedDistrictCode(code);
    setLoadAllUpazilasRequested(false);
    setSelectedUpazilaId(id);
    setFitDistrictCode(null);
    setFitUpazilaId(null);
    setPopupState(position
      ? { districtCode: code, upazilaId: id, position }
      : null);
  };

  const handleUpazilaChange = (event) => {
    const id = event.target.value;
    setSelectedUpazilaId(id || null);
    setPopupState(null);
    if (!id) {
      setFitUpazilaId(null);
      return;
    }
    const feature = upazilaFeatures.find((candidate) => getBoundaryId(candidate, 'upazila') === id);
    if (!feature) return;
    const point = getPointOnFeature(feature);
    setFitDistrictCode(null);
    setFitUpazilaId(id);
    setSelectedDistrictCode(String(feature.properties.district_code));
    if (point) {
      setPopupState({
        districtCode: String(feature.properties.district_code),
        upazilaId: id,
        position: [point[1], point[0]]
      });
    }
  };

  const handleBoundaryModeChange = (mode) => {
    setBoundaryMode(mode);
    setQuery('');
    setPopupState(null);
    setSelectedUpazilaId(null);
    setFitUpazilaId(null);
    setHoveredUpazilaId(null);
  };

  const handleViewUpazilas = (code) => {
    setBoundaryMode('upazila');
    setDistrictCode(code);
    setSelectedDistrictCode(code);
    setSelectedUpazilaId(null);
    setLoadAllUpazilasRequested(false);
    setPopupState(null);
    setFitDistrictCode(code);
  };

  const handleViewDistrict = (code) => {
    setBoundaryMode('district');
    setDistrictCode(code);
    setSelectedDistrictCode(code);
    setSelectedUpazilaId(null);
    setFitUpazilaId(null);
    setPopupState(null);
    setFitDistrictCode(code);
  };

  const handlePopupClose = () => {
    setPopupState(null);
    setSelectedDistrictCode(null);
    setSelectedUpazilaId(null);
    setDistrictCode('all');
    setFitDistrictCode(null);
    setFitUpazilaId(null);
  };

  const handleReset = () => {
    setBoundaryMode('district');
    setDivision('All Divisions');
    setDistrictCode('all');
    setQuery('');
    setSelectedDistrictCode(null);
    setSelectedUpazilaId(null);
    setFitDistrictCode(null);
    setFitUpazilaId(null);
    setLoadAllUpazilasRequested(false);
    setHoveredDistrictCode(null);
    setHoveredUpazilaId(null);
    setPopupState(null);
    setActiveMenu(null);
    setResetViewKey((value) => value + 1);
  };

  const selectedBackground = background.tileUrl ? background : null;
  const controlsBounds = controlsRef.current?.getBoundingClientRect();
  const legendBounds = legendRef.current?.getBoundingClientRect();
  const popupAutoPanPaddingTopLeft = controlsBounds
    ? [Math.ceil(controlsBounds.right + 12), Math.ceil(controlsBounds.bottom + 12)]
    : [16, 16];
  const popupAutoPanPaddingBottomRight = legendBounds
    ? [16, Math.ceil(legendBounds.height + 32)]
    : [16, 16];

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-200">
      <MapContainer
        center={[23.85, 90.25]}
        zoom={7}
        minZoom={2}
        maxZoom={DISTRICT_MAP_MAX_ZOOM}
        scrollWheelZoom
        touchZoom
        zoomSnap={0.5}
        zoomDelta={0.5}
        wheelPxPerZoomLevel={60}
        wheelDebounceTime={40}
        zoomControl={false}
        className="h-full w-full"
      >
        <MapViewportController fitFeature={fitFeature} resetViewKey={resetViewKey} />
        <MapZoomObserver onZoomEnd={handleZoomEnd} />
        <ZoomControl position="bottomright" />
        <Pane name="basemap-tiles" style={{ zIndex: 200 }}>
          {selectedBackground && (
            <TileLayer
              key={`${selectedBackground.id}-${tileLayerRevision}`}
              attribution={selectedBackground.attribution}
              url={selectedBackground.tileUrl}
              pane="basemap-tiles"
              maxZoom={19}
              eventHandlers={{ tileerror: () => setHasTileError(true) }}
            />
          )}
        </Pane>
        {boundaryMode === 'district' && (
          <AdminBoundaryLayer
            level="district"
            features={visibleFeatures}
            zoomLevel={zoomLevel}
            fillMode={fillMode}
            selectedId={selectedDistrictCode}
            hoveredId={hoveredDistrictCode}
            backgroundContrast={background.outlineContrast}
            onSelect={handleMapDistrictSelect}
            onHover={setHoveredDistrictCode}
            onLeave={(id) => setHoveredDistrictCode((current) => current === id ? null : current)}
            fillPane="district-fills"
            casingPane="district-casing"
            outlinePane="district-outlines"
            dimUnselected={Boolean(selectedDistrictCode)}
          />
        )}
        {boundaryMode === 'upazila' && (
          <>
            <AdminBoundaryLayer
              level="district"
              features={visibleFeatures}
              zoomLevel={zoomLevel}
              fillMode={fillMode}
              selectedId={selectedDistrictCode}
              hoveredId={hoveredDistrictCode}
              backgroundContrast={background.outlineContrast}
              onSelect={handleMapDistrictSelect}
              onHover={setHoveredDistrictCode}
              onLeave={(id) => setHoveredDistrictCode((current) => current === id ? null : current)}
              fillPane="district-hierarchy-fills"
              casingPane="district-hierarchy-casing"
              outlinePane="district-hierarchy-outlines"
              renderFill={false}
              renderCasing
              outlineWeightMultiplier={1.45}
              dimUnselected
            />
            {upazilaFeatures.length > 0 && (
              <AdminBoundaryLayer
                level="upazila"
                features={visibleUpazilaFeatures}
                zoomLevel={zoomLevel}
                fillMode={fillMode}
                selectedId={selectedUpazilaId}
                hoveredId={hoveredUpazilaId}
                backgroundContrast={background.outlineContrast}
                onSelect={handleMapUpazilaSelect}
                onHover={setHoveredUpazilaId}
                onLeave={(id) => setHoveredUpazilaId((current) => current === id ? null : current)}
                fillPane="upazila-fills"
                casingPane="upazila-casing"
                outlinePane="upazila-outlines"
              />
            )}
          </>
        )}
        {selectedBackground?.labelsTileUrl && (
          <Pane name="basemap-labels" style={{ zIndex: 650, pointerEvents: 'none' }}>
            <TileLayer
              attribution={selectedBackground.labelsAttribution}
              url={selectedBackground.labelsTileUrl}
              pane="basemap-labels"
              maxZoom={19}
              eventHandlers={{ tileerror: () => setHasTileError(true) }}
            />
          </Pane>
        )}
        <Pane name="district-labels" style={{ zIndex: 680, pointerEvents: 'none' }}>
          {boundaryMode === 'district' ? (
            <DistrictLabels
              features={visibleFeatures}
              selectedCode={selectedDistrictCode}
              show={showLabels}
              zoomLevel={zoomLevel}
            />
          ) : (
            <UpazilaLabels
              features={visibleUpazilaFeatures}
              selectedUpazilaId={selectedUpazilaId}
              districtCode={districtCode}
              show={showUpazilaLabels}
              zoomLevel={zoomLevel}
            />
          )}
        </Pane>
        {popupState && (popupDistrictFeature || popupUpazilaFeature) && (
          <Popup
            position={popupState.position}
            pane="popupPane"
            maxWidth={240}
            minWidth={160}
            autoPan
            autoPanPaddingTopLeft={popupAutoPanPaddingTopLeft}
            autoPanPaddingBottomRight={popupAutoPanPaddingBottomRight}
            closeButton={false}
            closeOnClick={false}
            closeOnEscapeKey
            className="district-map-popup"
          >
            <div ref={popupContentRef} className="district-map-popup-content">
              {popupUpazilaFeature ? (
                <>
                  <strong className="district-map-popup-title">
                    {getBoundaryName(popupUpazilaFeature, 'upazila')}
                  </strong>
                  <span className="district-map-popup-division">
                    {popupUpazilaFeature.properties.district_name} · {popupUpazilaFeature.properties.division_name} Division
                  </span>
                  <span className="district-map-popup-extension">
                    Statistics will be added when a verified dataset is available.
                  </span>
                  <button
                    type="button"
                    className="district-map-popup-action"
                    onClick={() => handleViewDistrict(String(popupUpazilaFeature.properties.district_code))}
                  >
                    View district
                  </button>
                </>
              ) : (
                <>
                  <strong className="district-map-popup-title">
                    {getDistrictName(popupDistrictFeature)} district
                  </strong>
                  <span className="district-map-popup-division">
                    {popupDistrictFeature.properties.div_name} Division
                  </span>
                  <button
                    type="button"
                    className="district-map-popup-action"
                    onClick={() => handleViewUpazilas(String(popupDistrictFeature.properties.dist_code))}
                  >
                    View upazilas
                  </button>
                </>
              )}
              <button
                type="button"
                className="district-map-popup-close"
                aria-label="Close"
                onClick={handlePopupClose}
              >
                <X aria-hidden="true" />
              </button>
            </div>
          </Popup>
        )}
      </MapContainer>

      <section
        ref={controlsRef}
        className="district-map-controls absolute left-3 top-3 z-[1000] w-[min(27rem,calc(100vw-1.5rem))] space-y-2"
        aria-label="Administrative boundary map controls"
      >
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950/95 px-4 py-3 text-slate-100 shadow-xl">
          <div>
            <h1 className="text-sm font-bold tracking-wide">
              Title: {boundaryMode === 'upazila' ? 'Upazila Map' : 'District Map'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-300">
              {isLoadingBoundaries
                ? 'Loading district boundaries…'
                : boundaryMode === 'upazila'
                  ? isLoadingUpazilas
                    ? 'Loading upazila boundaries…'
                    : `${visibleUpazilaFeatures.length} of ${upazilaManifest?.featureCount ?? 568} upazilas`
                  : `${visibleFeatures.length} of 64 districts`}
            </p>
            {boundaryMode === 'district' && selectedFeature && (
              <p
                role="status"
                aria-label={`Selected feature: ${getDistrictName(selectedFeature)}, ${selectedFeature.properties.div_name} Division`}
                className="mt-1 text-xs text-emerald-300"
              >
                Selected: {getDistrictName(selectedFeature)} · {selectedFeature.properties.div_name} Division
              </p>
            )}
            {boundaryMode === 'upazila' && selectedUpazilaFeature && (
              <p
                role="status"
                aria-live="polite"
                aria-label={`Selected feature: ${getBoundaryName(selectedUpazilaFeature, 'upazila')}, ${selectedUpazilaFeature.properties.district_name}, ${selectedUpazilaFeature.properties.division_name} Division`}
                className="mt-1 text-xs text-emerald-300"
              >
                Selected: {getBoundaryName(selectedUpazilaFeature, 'upazila')} · {selectedUpazilaFeature.properties.district_name}
              </p>
            )}
          </div>
          {activeMenu && (
            <button
              type="button"
              onClick={() => setActiveMenu(null)}
              aria-label="Close map settings"
              className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label="Selected boundary"
          className="flex w-fit items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/95 p-1 shadow-lg"
        >
          {ADMIN_BOUNDARY_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={boundaryMode === mode}
              onClick={() => handleBoundaryModeChange(mode)}
              className={`district-map-control rounded-md px-3 py-1.5 text-xs capitalize ${
                boundaryMode === mode
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-expanded={activeMenu === 'filter'}
            aria-controls="district-filter-panel"
            onClick={() => setActiveMenu((menu) => menu === 'filter' ? null : 'filter')}
            className="district-map-control inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs font-medium text-slate-100 shadow-lg hover:bg-slate-800"
          >
            <Filter className="h-4 w-4 text-emerald-400" />
            Filter the Map
          </button>
          <button
            type="button"
            aria-expanded={activeMenu === 'background'}
            aria-controls="map-background-panel"
            onClick={() => setActiveMenu((menu) => menu === 'background' ? null : 'background')}
            className="district-map-control inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs font-medium text-slate-100 shadow-lg hover:bg-slate-800"
          >
            <Layers className="h-4 w-4 text-emerald-400" />
            Select the Map Background Layer
          </button>
          <button
            type="button"
            onClick={() => {
              setDistrictCode('all');
              setSelectedDistrictCode(null);
              setSelectedUpazilaId(null);
              setFitDistrictCode(null);
              setFitUpazilaId(null);
              setPopupState(null);
              setResetViewKey((value) => value + 1);
            }}
            aria-label="Full extent of Bangladesh"
            title="Full extent of Bangladesh"
            className="district-map-control inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs font-medium text-slate-100 shadow-lg hover:bg-slate-800"
          >
            <Maximize className="h-4 w-4 text-emerald-400" />
            Full extent
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset map and filters"
            title="Reset map and filters"
            className="district-map-control inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs font-medium text-slate-100 shadow-lg hover:bg-slate-800"
          >
            <RotateCcw className="h-4 w-4 text-emerald-400" />
            Reset Map
          </button>
        </div>

        <div
          role="radiogroup"
          aria-label="District fill mode"
          className="flex w-fit items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/95 p-1.5 text-xs text-slate-100 shadow-lg"
        >
          <span className="px-1 font-semibold text-slate-300">Fill</span>
          {DISTRICT_FILL_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={fillMode === mode}
              onClick={() => setFillPreference({ mode, error: null })}
              className={`district-map-control rounded-md px-2 py-1 capitalize transition ${
                fillMode === mode
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        {(storageWarning || boundaryStorageWarning) && (
          <p role="status" className="w-fit rounded-md border border-amber-500/40 bg-slate-950/95 px-2.5 py-1.5 text-xs text-amber-100 shadow-lg">
            {storageWarning || boundaryStorageWarning}
          </p>
        )}

        {activeMenu === 'filter' && (
          <div
            id="district-filter-panel"
            role="region"
            aria-label="Filter the map"
            className="max-h-[min(70vh,34rem)] space-y-3 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950/95 p-4 text-sm text-slate-100 shadow-2xl"
          >
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-200">Division</span>
              <select
                value={division}
                onChange={handleDivisionChange}
                className="w-full rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
              >
                <option>All Divisions</option>
                {DISTRICT_DIVISIONS.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-200">District</span>
              <select
                value={districtCode}
                onChange={handleDistrictChange}
                aria-label="Selected district"
                className="w-full rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="all">All districts</option>
                {districtOptions
                  .filter((feature) =>
                    division === 'All Divisions' || feature.properties.div_name === division
                  )
                  .map((feature) => (
                    <option key={feature.properties.dist_code} value={feature.properties.dist_code}>
                      {getDistrictName(feature)}
                    </option>
                  ))}
              </select>
            </label>

            {boundaryMode === 'upazila' && (
              <>
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-slate-200">Selected Upazila</span>
                  <select
                    value={selectedUpazilaId ?? ''}
                    onChange={handleUpazilaChange}
                    disabled={districtCode === 'all' || isLoadingUpazilas}
                    aria-label="Selected upazila"
                    className="w-full rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">All upazilas</option>
                    {upazilaOptions.map(({ feature_id: id, name_en: name }) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                  {districtCode === 'all' && (
                    <span className="block text-[11px] text-slate-400">
                      Choose a district to enable its dependent upazila list.
                    </span>
                  )}
                </label>

                {districtCode === 'all' && (
                  <button
                    type="button"
                    onClick={() => setLoadAllUpazilasRequested(true)}
                    disabled={isLoadingUpazilas || upazilaFeatures.length > 0}
                    className="district-map-control w-full rounded-md border border-emerald-700/70 bg-emerald-950/60 px-3 py-2 text-left text-xs text-emerald-100 hover:bg-emerald-900/60 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isLoadingUpazilas
                      ? 'Loading all upazilas…'
                      : upazilaFeatures.length > 0
                        ? `All ${upazilaFeatures.length} upazilas loaded`
                        : `Load all ${upazilaManifest?.featureCount ?? 568} upazilas`}
                  </button>
                )}
              </>
            )}

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-200">
                Search {boundaryMode === 'upazila' ? 'upazila' : 'district'}
              </span>
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  if (boundaryMode === 'district') {
                    setDistrictCode('all');
                    setSelectedDistrictCode(null);
                  }
                  setSelectedUpazilaId(null);
                  setFitDistrictCode(null);
                  setFitUpazilaId(null);
                  setPopupState(null);
                }}
                placeholder={boundaryMode === 'upazila'
                  ? 'Search loaded upazilas'
                  : 'Name or common alternate spelling'}
                className="w-full rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-sm placeholder:text-slate-500"
              />
            </label>

            {boundaryMode === 'district' ? (
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(event) => setShowLabels(event.target.checked)}
                  className="accent-emerald-500"
                />
                Show district labels
              </label>
            ) : (
              <>
                <label className="flex items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={showUpazilaLabels}
                    onChange={(event) => setShowUpazilaLabels(event.target.checked)}
                    className="accent-emerald-500"
                  />
                  Show upazila labels at readable zooms
                </label>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  This source does not provide Bangla names.
                </p>
              </>
            )}

            <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-xs">
              <span className="text-slate-300">
                {boundaryMode === 'upazila'
                  ? `Showing ${visibleUpazilaFeatures.length} of ${districtCode === 'all'
                    ? upazilaManifest?.featureCount ?? 568
                    : upazilaOptions.length} upazilas`
                  : `Showing ${visibleFeatures.length} of 64 districts`}
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
              >
                Clear filters
              </button>
            </div>
          </div>
        )}

        {activeMenu === 'background' && (
          <div
            id="map-background-panel"
            role="region"
            aria-label="Select the map background layer"
            className="space-y-1 rounded-xl border border-slate-700 bg-slate-950/95 p-3 text-sm text-slate-100 shadow-2xl"
          >
            {MAP_BACKGROUNDS.map(({ id, label }) => (
              <label
                key={id}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 hover:bg-slate-800"
              >
                <input
                  type="radio"
                  name="map-background"
                  value={id}
                  checked={backgroundId === id}
                  onChange={() => {
                    setBackgroundId(id);
                    setHasTileError(false);
                    setActiveMenu(null);
                  }}
                  className="accent-emerald-500"
                />
                {label}
              </label>
            ))}
          </div>
        )}
      </section>

      {(boundaryError || upazilaError) && (
        <div
          role="alert"
          className="absolute left-3 top-28 z-[1000] max-w-[min(27rem,calc(100vw-1.5rem))] rounded-lg border border-red-500/50 bg-slate-950/95 px-3 py-2 text-xs text-red-100 shadow-lg"
        >
          <span>{boundaryError || upazilaError}</span>
          {upazilaError && (
            <button
              type="button"
              onClick={() => {
                setUpazilaError(null);
                setUpazilaRetry((value) => value + 1);
              }}
              className="ml-3 underline underline-offset-2"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div
        ref={legendRef}
        aria-label={`${boundaryMode === 'upazila' ? 'Upazila' : 'District'} division legend`}
        className={`absolute bottom-5 left-3 z-[1000] max-w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-slate-700 bg-slate-950/90 p-3 text-xs text-slate-100 shadow-xl transition-opacity ${
          activeMenu === 'filter' ? 'hidden' : legendDimmed ? 'opacity-50' : 'opacity-100'
        }`}
      >
        <h2 className="mb-2 font-semibold">Division colors</h2>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          {DISTRICT_DIVISIONS.map((name) => (
            <span key={name} className="flex items-center gap-2">
              <span
                className={`h-3 w-3 shrink-0 rounded-sm border-2 ${
                  legendFillOpacity === 0 ? 'bg-transparent' : 'border-white/50'
                }`}
                style={{
                  backgroundColor: legendFillOpacity === 0 ? 'transparent' : DIVISION_COLORS[name],
                  borderColor: legendFillOpacity === 0
                    ? DIVISION_OUTLINE_COLORS[name]
                    : undefined
                }}
              />
              {name}
            </span>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2 border-t border-slate-700 pt-2">
          <span className="h-0.5 w-4 shrink-0 bg-white shadow-[0_0_0_1px_#0f172a]" />
          {boundaryMode === 'upazila'
            ? 'District hierarchy outline'
            : legendFillOpacity === 0
              ? 'District outline · division color'
              : 'District boundary'}
        </div>
      </div>

      {hasTileError && (
        <div
          role="status"
          className="absolute bottom-5 right-16 z-[1000] flex max-w-sm items-center gap-3 rounded-lg border border-amber-600/60 bg-slate-950/95 px-3 py-2 text-xs text-amber-100 shadow-lg"
        >
          <span>Some background tiles failed to load.</span>
          <button
            type="button"
            onClick={() => {
              setHasTileError(false);
              setTileLayerRevision((revision) => revision + 1);
            }}
            className="shrink-0 underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}
    </main>
  );
}
