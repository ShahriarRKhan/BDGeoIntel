export function normalizeGraphText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\s.'’_-]+/g, '');
}

export function searchGraphEntities(nodes, query) {
  const normalized = normalizeGraphText(query);
  if (!normalized) return [];
  return nodes.filter((node) => [
    node.label,
    node.labelBn,
    node.bbsCode,
    ...(node.aliases || [])
  ].some((value) => normalizeGraphText(value).includes(normalized)));
}

export function filterGraph(nodes, edges, activeTypes) {
  if (activeTypes.size === 0) return { nodes, edges };
  const nodesFiltered = nodes.filter((node) =>
    node.type === 'district' || activeTypes.has(node.type)
  );
  const nodeIds = new Set(nodesFiltered.map((node) => node.id));
  return {
    nodes: nodesFiltered,
    edges: edges.filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))
  };
}

export function validateGraph(graph) {
  const allowedTypes = new Set(['district', 'observation', 'content', 'source']);
  const allowedEdges = new Set([
    'district-observation',
    'district-content',
    'observation-source',
    'content-source'
  ]);
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const validNodes = graph.nodes.filter((node) =>
    nodeIds.has(node.id) && allowedTypes.has(node.type)
  );
  const validIds = new Set(validNodes.map((node) => node.id));
  const edges = graph.edges.filter((edge) => {
    const source = validNodes.find((node) => node.id === edge.source);
    const target = validNodes.find((node) => node.id === edge.target);
    return Boolean(source && target &&
      validIds.has(edge.source) &&
      validIds.has(edge.target) &&
      allowedEdges.has(`${source.type}-${target.type}`));
  });
  return { nodes: validNodes, edges };
}

export function buildDistrictGraph({ zilla, aliases = [], observations = [], content = [], events = [], sources = [], definitions = [] }) {
  if (!zilla?.bbs_code) return { nodes: [], edges: [] };
  const districtId = `district:${zilla.bbs_code}`;
  const nodes = [{
    id: districtId,
    type: 'district',
    label: zilla.name_en,
    labelBn: zilla.name_bn,
    bbsCode: zilla.bbs_code,
    aliases: aliases.filter((item) => item.bbs_code === zilla.bbs_code).map((item) => item.alias),
    division: zilla.division,
    attributes: {},
    verificationStatus: 'verified',
    sourceIds: []
  }];
  const edges = [];
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const addSource = (sourceId) => {
    if (!sourceId) return null;
    const source = sourceById.get(sourceId);
    if (!source) return null;
    const sourceNodeId = `source:${sourceId}`;
    if (!nodes.some((node) => node.id === sourceNodeId)) {
      nodes.push({
        id: sourceNodeId,
        type: 'source',
        label: source.name || source.title || sourceId,
        labelBn: '',
        attributes: {
          organization: source.organization,
          url: source.base_url || source.url,
          tier: source.tier || source.source_tier,
          verificationStatus: source.verification_status
        },
        verificationStatus: source.verification_status || 'unverified',
        sourceIds: [sourceId]
      });
    }
    return sourceNodeId;
  };

  observations.forEach((observation) => {
    if (observation.status !== 'verified') return;
    const id = `observation:${observation.id || `${zilla.bbs_code}:${observation.attribute_key}:${observation.valid_from || observation.year || ''}`}`;
    const definition = definitions.find((item) => item.key === observation.attribute_key);
    nodes.push({
      id,
      type: 'observation',
      label: definition?.label || observation.attribute_name || observation.attribute_key,
      labelBn: definition?.label_bn || '',
      attributes: {
        value: observation.value,
        unit: observation.unit_symbol || definition?.unit,
        periodStart: observation.valid_from || observation.period_start,
        periodEnd: observation.valid_to || observation.period_end,
        year: observation.year,
        citations: observation.citations || (observation.citation ? [observation.citation] : [])
      },
      verificationStatus: 'verified',
      sourceIds: observation.source_id ? [observation.source_id] : []
    });
    edges.push({
      id: `edge:${districtId}:${id}`,
      source: districtId,
      target: id,
      type: 'HAS_OBSERVATION',
      description: 'Published district observation',
      verificationStatus: 'verified',
      validFrom: observation.valid_from || observation.period_start || null,
      validTo: observation.valid_to || observation.period_end || null,
      sourceIds: observation.source_id ? [observation.source_id] : []
    });
    const sourceNodeId = addSource(observation.source_id);
    if (sourceNodeId) {
      edges.push({
        id: `edge:${id}:${sourceNodeId}`,
        source: id,
        target: sourceNodeId,
        type: 'SUPPORTED_BY',
        description: 'The observation is supported by this source',
        verificationStatus: 'verified',
        sourceIds: [observation.source_id]
      });
    }
  });

  const contentRecords = [
    ...(content || []).map((item) => ({ ...item, __recordType: 'content' })),
    ...(events || []).map((item) => ({ ...item, __recordType: 'event', id: item.id || `event:${item.event_date}:${item.title || item.summary}` }))
  ];
  const seenContent = new Set();
  contentRecords.forEach((item) => {
    if (item.status && item.status !== 'verified') return;
    const contentId = `${item.__recordType}:${item.id}`;
    if (seenContent.has(contentId)) return;
    seenContent.add(contentId);
    const id = `${item.__recordType === 'event' ? 'content' : 'content'}:${item.id || contentId}`;
    const citations = item.citations || [];
    nodes.push({
      id,
      type: 'content',
      label: item.title || item.summary || item.body?.slice(0, 80) || 'Published content',
      labelBn: '',
      attributes: {
        contentType: item.content_type || item.type || item.__recordType,
        body: item.body || item.summary,
        eventDate: item.event_date,
        datePrecision: item.date_precision,
        reviewedAt: item.reviewed_at,
        citations
      },
      verificationStatus: 'verified',
      sourceIds: citations.map((citation) => citation.source_id || citation.source?.id).filter(Boolean)
    });
    edges.push({
      id: `edge:${districtId}:${id}`,
      source: districtId,
      target: id,
      type: 'HAS_CONTENT',
      description: 'Published district content or event',
      verificationStatus: 'verified',
      validFrom: item.event_date || null,
      validTo: null,
      sourceIds: citations.map((citation) => citation.source_id || citation.source?.id).filter(Boolean)
    });
    const sourceIds = [
      ...citations.map((citation) => citation.source_id || citation.source?.id),
      item.source_id
    ].filter(Boolean);
    sourceIds.forEach((sourceId) => {
      const sourceNodeId = addSource(sourceId);
      if (sourceNodeId) {
        edges.push({
          id: `edge:${id}:${sourceNodeId}:${sourceId}`,
          source: id,
          target: sourceNodeId,
          type: 'SUPPORTED_BY',
          description: 'The content or event is supported by this source',
          verificationStatus: 'verified',
          sourceIds: [sourceId]
        });
      }
    });
  });

  return validateGraph({ nodes, edges });
}
