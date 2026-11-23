import { useEffect, useMemo, useRef } from 'react';
import { GeoJSON, Pane, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  getAdminBoundaryStyle,
  getBoundaryDivision,
  getBoundaryId,
  getBoundaryName
} from '../lib/adminBoundaryMap';

const EMPTY_FEATURES = [];

export default function AdminBoundaryLayer({
  level,
  features = EMPTY_FEATURES,
  zoomLevel,
  fillMode,
  selectedId,
  hoveredId,
  backgroundContrast,
  onSelect,
  onHover,
  onLeave,
  fillPane,
  casingPane,
  outlinePane,
  renderFill = true,
  renderCasing = true,
  renderOutline = true,
  dimUnselected = false,
  outlineWeightMultiplier = 1
}) {
  const map = useMap();
  const fillRef = useRef(null);
  const casingRef = useRef(null);
  const outlineRef = useRef(null);
  const callbacksRef = useRef({ onSelect, onHover, onLeave });
  const stateRef = useRef({});
  callbacksRef.current = { onSelect, onHover, onLeave };
  stateRef.current = {
    zoom: zoomLevel,
    fillMode,
    selectedId,
    hoveredId,
    backgroundContrast,
    dimUnselected,
    outlineWeightMultiplier
  };

  const collection = useMemo(() => ({
    type: 'FeatureCollection',
    features
  }), [features]);
  const rendererByPane = useMemo(() => {
    if (level !== 'upazila') return null;
    return {
      fill: L.canvas({ padding: 0.4, pane: fillPane }),
      casing: L.canvas({ padding: 0.4, pane: casingPane }),
      outline: L.canvas({ padding: 0.4, pane: outlinePane })
    };
  }, [casingPane, fillPane, level, outlinePane]);

  const makeStyle = (part) => (feature) => {
    const state = stateRef.current;
    const id = getBoundaryId(feature, level);
    const isSelected = id === state.selectedId;
    const isHovered = id === state.hoveredId;
    const base = getAdminBoundaryStyle(feature, level, {
      ...state,
      isSelected,
      isHovered
    });
    const opacityMultiplier = state.dimUnselected && state.selectedId && !isSelected
      ? 0.2
      : 1;

    if (part === 'fill') {
      return {
        ...base,
        color: base.fillColor,
        weight: 0,
        opacity: 0,
        fillOpacity: base.fillOpacity * opacityMultiplier,
        interactive: false
      };
    }
    if (part === 'casing') {
      return {
        color: state.backgroundContrast === 'dark' ? '#0f172a' : '#ffffff',
        weight: (base.weight * state.outlineWeightMultiplier) + 2.5,
        opacity: 0.95 * opacityMultiplier,
        fill: false,
        interactive: false
      };
    }
    return {
      ...base,
      weight: base.weight * state.outlineWeightMultiplier,
      opacity: opacityMultiplier,
      fill: false,
      fillOpacity: 0,
      interactive: true
    };
  };

  const styleFns = useMemo(() => ({
    fill: makeStyle('fill'),
    casing: makeStyle('casing'),
    outline: makeStyle('outline')
  }), [level]);

  const attachFeatureEvents = useMemo(() => (feature, layer) => {
    const id = getBoundaryId(feature, level);
    const handleClick = (event) => callbacksRef.current.onSelect?.(feature, event.latlng);
    const handleMouseOver = () => callbacksRef.current.onHover?.(id);
    const handleMouseOut = () => callbacksRef.current.onLeave?.(id);
    layer.on({ click: handleClick, mouseover: handleMouseOver, mouseout: handleMouseOut });

    const setAccessibility = () => {
      const path = layer.getElement?.();
      if (!path) return;
      path.setAttribute('role', 'button');
      path.setAttribute('tabindex', '0');
      path.setAttribute(
        'aria-label',
        `${getBoundaryName(feature, level)}, ${getBoundaryDivision(feature, level)} Division boundary`
      );
      path.setAttribute('aria-pressed', String(id === stateRef.current.selectedId));
      path.addEventListener('keydown', handleKeyDown);
    };
    const handleKeyDown = (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      callbacksRef.current.onSelect?.(feature);
    };

    layer.on('add', setAccessibility);
    layer.on('remove', () => layer.getElement?.()?.removeEventListener('keydown', handleKeyDown));
    setAccessibility();
  }, [level]);

  useEffect(() => {
    for (const layer of [fillRef.current, casingRef.current, outlineRef.current]) {
      layer?.setStyle?.(layer === fillRef.current
        ? styleFns.fill
        : layer === casingRef.current
          ? styleFns.casing
          : styleFns.outline);
    }
  }, [
    backgroundContrast,
    dimUnselected,
    fillMode,
    hoveredId,
    outlineWeightMultiplier,
    selectedId,
    styleFns,
    zoomLevel
  ]);

  useEffect(() => {
    const pane = map.getPane(fillPane);
    if (pane) pane.style.pointerEvents = 'none';
  }, [fillPane, map]);

  const common = {
    data: collection,
    renderer: rendererByPane?.outline
  };

  return (
    <>
      {renderFill && (
        <Pane name={fillPane} style={{ zIndex: 410, pointerEvents: 'none' }}>
          <GeoJSON
            {...common}
            ref={fillRef}
            renderer={rendererByPane?.fill}
            style={styleFns.fill}
          />
        </Pane>
      )}
      {renderCasing && (
        <Pane name={casingPane} style={{ zIndex: 420, pointerEvents: 'none' }}>
          <GeoJSON
            {...common}
            ref={casingRef}
            renderer={rendererByPane?.casing}
            style={styleFns.casing}
          />
        </Pane>
      )}
      {renderOutline && (
        <Pane name={outlinePane} style={{ zIndex: outlineWeightMultiplier > 1 ? 450 : 430 }}>
          <GeoJSON
            {...common}
            ref={outlineRef}
            onEachFeature={attachFeatureEvents}
            style={styleFns.outline}
          />
        </Pane>
      )}
    </>
  );
}
