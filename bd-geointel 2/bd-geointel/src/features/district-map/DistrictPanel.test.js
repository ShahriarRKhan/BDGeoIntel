import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DistrictPanel from './DistrictPanel';

describe('DistrictPanel', () => {
  it('renders the accessible information tabs and explains missing verified records', () => {
    const html = renderToStaticMarkup(createElement(DistrictPanel, {
      zilla: {
        bbs_code: '2019',
        name_en: 'Cumilla',
        name_bn: 'কুমিল্লা',
        division: 'Chattogram'
      },
      definitions: [{ key: 'population_total', label: 'Population', unit: 'people', data_type: 'integer' }],
      values: [],
      events: [],
      sources: [],
      allZillas: [],
      valuesByCode: {},
      conflicts: [],
      onClose: () => {}
    }));

    expect(html).toContain('role="tablist"');
    expect(html).toContain('Overview');
    expect(html).toContain('Statistics');
    expect(html).toContain('History &amp; Events');
    expect(html).toContain('Sources');
    expect(html).toContain('Data not available');
    expect(html).toContain('No verified district summary');
  });
});
