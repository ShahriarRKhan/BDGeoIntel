import { describe, expect, it } from 'vitest';
import { buildDistrictGraph, filterGraph, searchGraphEntities } from './graphTransform';

const zilla = {
  bbs_code: '3026',
  name_en: 'Dhaka',
  name_bn: 'ঢাকা',
  division: 'Dhaka'
};

describe('knowledge graph transform', () => {
  it('builds canonical district nodes and explicit supported edges', () => {
    const graph = buildDistrictGraph({
      zilla,
      aliases: [{ bbs_code: '3026', alias: 'Dacca' }],
      observations: [{
        id: 'observation-1',
        attribute_key: 'population_total',
        attribute_name: 'Population',
        value: 100,
        status: 'verified',
        source_id: 'bbs',
        period_start: '2022-01-01'
      }],
      sources: [{ id: 'bbs', name: 'Bangladesh Bureau of Statistics', verification_status: 'verified' }],
      definitions: [{ key: 'population_total', label: 'Population' }]
    });

    expect(graph.nodes.find((node) => node.id === 'district:3026')?.aliases).toContain('Dacca');
    expect(graph.nodes.some((node) => node.type === 'observation')).toBe(true);
    expect(graph.nodes.some((node) => node.type === 'source')).toBe(true);
    expect(graph.edges.every((edge) =>
      edge.source.startsWith('district:') ||
      edge.source.startsWith('observation:') ||
      edge.source.startsWith('content:')
    )).toBe(true);
  });

  it('does not add unverified observations', () => {
    const graph = buildDistrictGraph({
      zilla,
      observations: [{ id: 'pending', attribute_key: 'population_total', status: 'pending' }]
    });
    expect(graph.nodes).toHaveLength(1);
  });

  it('normalizes English and Bangla graph search', () => {
    const nodes = [
      { id: 'district:3026', label: 'Dhaka', labelBn: 'ঢাকা', aliases: ['Dacca'], bbsCode: '3026' }
    ];
    expect(searchGraphEntities(nodes, 'dacc')[0]?.id).toBe('district:3026');
    expect(searchGraphEntities(nodes, 'ঢাক')[0]?.id).toBe('district:3026');
  });

  it('filters to a category while retaining the district root', () => {
    const graph = buildDistrictGraph({
      zilla,
      observations: [{ id: '1', attribute_key: 'population_total', status: 'verified' }]
    });
    const filtered = filterGraph(graph.nodes, graph.edges, new Set(['source']));
    expect(filtered.nodes.every((node) => node.type === 'district' || node.type === 'source')).toBe(true);
  });
});
