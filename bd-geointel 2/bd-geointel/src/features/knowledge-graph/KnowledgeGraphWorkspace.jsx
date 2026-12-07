import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CircleDot, Filter, RotateCcw, Search, X } from 'lucide-react';
import { loadZillaData, resolveZilla, getVerifiedAttributes, getEvents } from '../district-map/data';
import { buildDistrictGraph, filterGraph, searchGraphEntities } from './graphTransform';
import './knowledge-graph.css';

const ENTITY_TYPES = [
  { id: 'observation', label: 'Observations' },
  { id: 'content', label: 'Events & content' },
  { id: 'source', label: 'Sources' }
];

const NODE_COLORS = {
  district: '#34d399',
  observation: '#38bdf8',
  content: '#a78bfa',
  source: '#fbbf24'
};

function parseState() {
  const params = new URLSearchParams(window.location.search);
  return {
    districtCode: params.get('kgDistrict') || params.get('zilla') || '',
    entityId: params.get('kgEntity') || '',
    types: (params.get('kgFilter') || '').split(',').filter((value) => ENTITY_TYPES.some((type) => type.id === value))
  };
}

function writeState({ districtCode, entityId, types }) {
  const params = new URLSearchParams(window.location.search);
  params.set('knowledgeGraph', '1');
  if (districtCode) params.set('kgDistrict', districtCode);
  else params.delete('kgDistrict');
  if (entityId) params.set('kgEntity', entityId);
  else params.delete('kgEntity');
  if (types.length) params.set('kgFilter', types.join(','));
  else params.delete('kgFilter');
  window.history.replaceState({ knowledgeGraph: true }, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`);
}

function layoutNodes(nodes) {
  if (nodes.length === 0) return [];
  const district = nodes.find((node) => node.type === 'district');
  const others = nodes.filter((node) => node.id !== district?.id);
  const center = { x: 420, y: 300 };
  return [
    ...(district ? [{ ...district, x: center.x, y: center.y }] : []),
    ...others.map((node, index) => {
      const radius = 155 + (Math.floor(index / 8) * 70);
      const angle = ((Math.PI * 2) / Math.max(others.length, 1)) * index - Math.PI / 2;
      return { ...node, x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
    })
  ];
}

export default function KnowledgeGraphWorkspace({ onBackToDashboard }) {
  const initial = parseState();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selectedCode, setSelectedCode] = useState(initial.districtCode);
  const [selectedId, setSelectedId] = useState(initial.entityId);
  const [activeTypes, setActiveTypes] = useState(() => new Set(initial.types));
  const [searchQuery, setSearchQuery] = useState('');
  const [districtQuery, setDistrictQuery] = useState('');

  useEffect(() => {
    let active = true;
    loadZillaData()
      .then((next) => {
        if (!active) return;
        setData(next);
        if (!selectedCode) setSelectedCode(next.zillas[0]?.bbs_code || '');
      })
      .catch((loadError) => active && setError(loadError.message));
    return () => { active = false; };
  }, []);

  const zilla = useMemo(
    () => resolveZilla(selectedCode, data?.zillas || [], data?.aliases || []),
    [data, selectedCode]
  );

  const graph = useMemo(() => {
    if (!data || !zilla) return { nodes: [], edges: [] };
    return buildDistrictGraph({
      zilla,
      aliases: data.aliases,
      observations: getVerifiedAttributes(zilla.bbs_code, data.valuesByCode),
      content: data.contentByCode?.[zilla.bbs_code] || [],
      events: getEvents(zilla.bbs_code, data.eventsByCode),
      sources: data.sources,
      definitions: data.definitions
    });
  }, [data, zilla]);

  const filtered = useMemo(
    () => filterGraph(graph.nodes, graph.edges, activeTypes),
    [graph, activeTypes]
  );
  const positionedNodes = useMemo(() => layoutNodes(filtered.nodes), [filtered.nodes]);
  const nodeById = useMemo(() => new Map(positionedNodes.map((node) => [node.id, node])), [positionedNodes]);
  const selectedNode = positionedNodes.find((node) => node.id === selectedId)
    || positionedNodes.find((node) => node.type === 'district');
  const selectedEdge = filtered.edges.find((edge) => edge.id === selectedId);

  useEffect(() => {
    writeState({ districtCode: zilla?.bbs_code || selectedCode, entityId: selectedId, types: [...activeTypes] });
  }, [zilla, selectedCode, selectedId, activeTypes]);

  useEffect(() => {
    if (!selectedId) return;
    if (!positionedNodes.some((node) => node.id === selectedId) &&
      !filtered.edges.some((edge) => edge.id === selectedId)) {
      setSelectedId('');
    }
  }, [positionedNodes, filtered.edges, selectedId]);

  const districtMatches = useMemo(() => {
    if (!data) return [];
    return searchGraphEntities(
      data.zillas.map((item) => ({
        id: `district:${item.bbs_code}`,
        label: item.name_en,
        labelBn: item.name_bn,
        bbsCode: item.bbs_code,
        aliases: data.aliases.filter((alias) => alias.bbs_code === item.bbs_code).map((alias) => alias.alias)
      })),
      districtQuery
    );
  }, [data, districtQuery]);

  const searchMatches = useMemo(
    () => searchGraphEntities(positionedNodes, searchQuery),
    [positionedNodes, searchQuery]
  );

  const toggleType = (type) => {
    setActiveTypes((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const selectDistrict = (code) => {
    setSelectedCode(code);
    setSelectedId('');
  };

  const reset = () => {
    setActiveTypes(new Set());
    setSearchQuery('');
    setSelectedId(zilla ? `district:${zilla.bbs_code}` : '');
  };

  if (error) {
    return (
      <main className="kg-state">
        <h1>Knowledge graph unavailable</h1>
        <p>{error}</p>
        <button type="button" onClick={() => window.location.reload()}>Retry</button>
      </main>
    );
  }

  if (!data) {
    return <main className="kg-state" role="status">Loading district knowledge graph...</main>;
  }

  return (
    <main className="knowledge-graph-workspace">
      <header className="kg-toolbar">
        <button type="button" className="kg-icon-button" onClick={onBackToDashboard} aria-label="Back to overview">
          <ArrowLeft size={18} />
        </button>
        <div>
          <p className="kg-eyebrow">District intelligence</p>
          <h1>Knowledge Graph</h1>
        </div>
        <label className="kg-search">
          <Search size={16} aria-hidden="true" />
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Find a graph entity"
            aria-label="Find a graph entity"
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear entity search">
              <X size={15} />
            </button>
          )}
        </label>
        <button type="button" className="kg-reset" onClick={reset}>
          <RotateCcw size={16} />
          Reset
        </button>
      </header>

      <aside className="kg-left-panel" aria-label="Knowledge graph filters">
        <label>
          <span>District</span>
          <input
            value={districtQuery}
            onChange={(event) => setDistrictQuery(event.target.value)}
            placeholder="Search name, Bangla, or BBS code"
          />
        </label>
        {districtQuery && (
          <div className="kg-district-results" role="listbox">
            {districtMatches.slice(0, 8).map((district) => (
              <button
                type="button"
                role="option"
                aria-selected={district.bbsCode === zilla?.bbs_code}
                key={district.id}
                onClick={() => {
                  selectDistrict(district.bbsCode);
                  setDistrictQuery('');
                }}
              >
                <strong>{district.label}</strong>
                <span>{district.labelBn} · {district.bbsCode}</span>
              </button>
            ))}
            {districtMatches.length === 0 && <p>No districts found.</p>}
          </div>
        )}
        <fieldset>
          <legend><Filter size={14} /> Entity type</legend>
          {ENTITY_TYPES.map((type) => (
            <label key={type.id} className="kg-check">
              <input type="checkbox" checked={activeTypes.has(type.id)} onChange={() => toggleType(type.id)} />
              <span>{type.label}</span>
            </label>
          ))}
        </fieldset>
      </aside>

      <section className="kg-canvas" aria-label="District knowledge graph canvas">
        {positionedNodes.length <= 1 ? (
          <div className="kg-empty">
            <CircleDot size={28} />
            <h2>No matching graph records</h2>
            <p>This district has no published observations or content matching the active filters.</p>
            <button type="button" onClick={reset}>Clear filters</button>
          </div>
        ) : (
          <svg viewBox="0 0 840 600" role="img" aria-label={`Knowledge graph for ${zilla?.name_en}`}>
            {filtered.edges.map((edge) => {
              const source = nodeById.get(edge.source);
              const target = nodeById.get(edge.target);
              if (!source || !target) return null;
              return (
                <g key={edge.id}>
                  <line
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                    className={selectedId === edge.id ? 'kg-edge kg-edge-selected' : 'kg-edge'}
                    onClick={() => setSelectedId(edge.id)}
                  />
                  <circle cx={(source.x + target.x) / 2} cy={(source.y + target.y) / 2} r="7" className="kg-edge-hit" onClick={() => setSelectedId(edge.id)} />
                </g>
              );
            })}
            {positionedNodes.map((node) => (
              <g
                key={node.id}
                role="button"
                tabIndex="0"
                aria-label={`${node.label}, ${node.type}`}
                className={selectedNode?.id === node.id ? 'kg-node kg-node-selected' : 'kg-node'}
                transform={`translate(${node.x} ${node.y})`}
                onClick={() => setSelectedId(node.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelectedId(node.id);
                  }
                }}
              >
                {node.type === 'content' ? (
                  <rect x="-34" y="-24" width="68" height="48" rx="12" fill={NODE_COLORS[node.type]} />
                ) : node.type === 'source' ? (
                  <rect x="-38" y="-30" width="76" height="60" rx="8" fill={NODE_COLORS[node.type]} />
                ) : (
                  <circle r={node.type === 'district' ? 48 : 32} fill={NODE_COLORS[node.type]} />
                )}
                <text textAnchor="middle" y="4" className="kg-node-label">{node.label?.slice(0, 18)}</text>
              </g>
            ))}
          </svg>
        )}
        {searchQuery && (
          <div className="kg-search-results" role="status">
            {searchMatches.length ? `${searchMatches.length} matching entity${searchMatches.length === 1 ? '' : 'ies'}` : 'No graph entities found'}
          </div>
        )}
      </section>

      <aside className="kg-inspector" aria-label="Graph detail inspector">
        {selectedEdge ? (
          <>
            <p className="kg-eyebrow">Relationship</p>
            <h2>{selectedEdge.type}</h2>
            <p>{selectedEdge.description}</p>
            <dl>
              <dt>Direction</dt><dd>{nodeById.get(selectedEdge.source)?.label} → {nodeById.get(selectedEdge.target)?.label}</dd>
              <dt>Verification</dt><dd>{selectedEdge.verificationStatus}</dd>
              <dt>Valid from</dt><dd>{selectedEdge.validFrom || 'Not supplied'}</dd>
              <dt>Valid to</dt><dd>{selectedEdge.validTo || 'Open-ended or not supplied'}</dd>
            </dl>
          </>
        ) : selectedNode ? (
          <>
            <p className="kg-eyebrow">{selectedNode.type}</p>
            <h2>{selectedNode.label}</h2>
            {selectedNode.labelBn && <p lang="bn">{selectedNode.labelBn}</p>}
            {selectedNode.bbsCode && <p>BBS code: {selectedNode.bbsCode}</p>}
            {Object.entries(selectedNode.attributes || {}).filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => (
              <dl key={key}>
                <dt>{key}</dt>
                <dd>{Array.isArray(value) ? (value.length ? `${value.length} citation(s)` : 'None') : String(value)}</dd>
              </dl>
            ))}
            {selectedNode.attributes?.url && (
              <a href={selectedNode.attributes.url} target="_blank" rel="noreferrer">Open source</a>
            )}
            {selectedNode.attributes?.citations?.length > 0 && (
              <div className="kg-citations">
                <h3>Citations</h3>
                {selectedNode.attributes.citations.map((citation, index) => (
                  <blockquote key={index}>{typeof citation === 'string' ? citation : citation.quote || 'Citation available'}</blockquote>
                ))}
              </div>
            )}
          </>
        ) : <p>Select a node or relationship to inspect it.</p>}
      </aside>

      <section className="kg-table" aria-label="Accessible graph records">
        <h2>Graph records</h2>
        <table>
          <thead>
            <tr><th>Type</th><th>Entity</th><th>Status</th></tr>
          </thead>
          <tbody>
            {positionedNodes.map((node) => (
              <tr key={node.id}>
                <td>{node.type}</td>
                <td><button type="button" onClick={() => setSelectedId(node.id)}>{node.label}</button></td>
                <td>{node.verificationStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
