import { buildMapModel } from './region-map-model';

describe('buildMapModel', () => {
  it('has a node for each of the 14 countries even without institutions', () => {
    const model = buildMapModel([]);

    expect(model.nodes.length).toBe(14);
    expect(model.hasData).toBeFalse();
    expect(model.nodes.every((node) => node.empty && node.count === 0)).toBeTrue();
    expect(model.intensity.size).toBe(0);
  });

  it('puts the countries with institutions first, from most to fewest, and the empty ones after', () => {
    const model = buildMapModel([
      { label: 'Cuba', count: 5 },
      { label: 'República Dominicana', count: 61 },
    ]);

    expect(model.hasData).toBeTrue();
    expect(model.nodes.map((node) => node.country.iso2).slice(0, 2)).toEqual(['DO', 'CU']);
    expect(model.nodes.slice(0, 2).every((node) => !node.empty)).toBeTrue();
    expect(model.nodes.slice(2).every((node) => node.empty)).toBeTrue();
    expect(model.nodes.length).toBe(14);
  });

  it('sizes the circles by institutions and keeps the empty ones smallest', () => {
    const model = buildMapModel([
      { label: 'Cuba', count: 5 },
      { label: 'Jamaica', count: 20 },
    ]);
    const [jamaica, cuba, ...empty] = model.nodes;

    expect(jamaica.radius).toBeGreaterThan(cuba.radius);
    for (const node of empty) {
      expect(node.radius).toBeLessThan(cuba.radius);
    }
  });

  it('adds up the same country written in two ways', () => {
    const model = buildMapModel([
      { label: 'CU', count: 3 },
      { label: 'Cuba', count: 4 },
    ]);

    expect(model.nodes.find((node) => node.country.iso2 === 'CU').count).toBe(7);
  });

  it('only paints and labels the countries with institutions', () => {
    const model = buildMapModel([{ label: 'Haiti', count: 2 }]);

    expect(model.intensity.has('332')).toBeTrue();
    expect(model.intensity.size).toBe(1);
    expect(model.nodes.filter((node) => node.labelled).map((node) => node.country.iso2)).toEqual(['HT']);
  });

  it('lists the countries outside the region apart', () => {
    const model = buildMapModel([
      { label: 'Belgium', count: 4 },
      { label: 'Cuba', count: 1 },
    ]);

    expect(model.others).toEqual([{ label: 'Belgium', count: 4 }]);
    expect(model.nodes.length).toBe(14);
  });

  describe('links between countries', () => {
    const facets = [{ label: 'Jamaica', count: 20 }, { label: 'Trinidad and Tobago', count: 19 }, { label: 'Barbados', count: 13 }];

    it('has no links unless countries share documents', () => {
      expect(buildMapModel(facets).links).toEqual([]);
      expect(buildMapModel(facets, [{ a: 'JM', b: 'TT', count: 0 }]).links).toEqual([]);
    });

    it('draws a line per pair, thickest for the pair with the most shared documents', () => {
      const model = buildMapModel(facets, [{ a: 'BB', b: 'JM', count: 100 }, { a: 'JM', b: 'TT', count: 400 }]);

      expect(model.links.map((link) => link.count)).toEqual([400, 100]);
      expect(model.links[0].width).toBeGreaterThan(model.links[1].width);
      expect(model.links[0].path).toMatch(/^M[\d. ]+ Q[\d. ]+ [\d. ]+$/);
    });

    it('counts the connected countries of each node', () => {
      const model = buildMapModel(facets, [{ a: 'BB', b: 'JM', count: 5 }, { a: 'JM', b: 'TT', count: 9 }]);
      const connections = (iso2: string) => model.nodes.find((node) => node.country.iso2 === iso2).connections;

      expect(connections('JM')).toBe(2);
      expect(connections('BB')).toBe(1);
      expect(connections('TT')).toBe(1);
      expect(connections('CU')).toBe(0);
    });

    it('ignores links to countries that are not on the map', () => {
      expect(buildMapModel(facets, [{ a: 'JM', b: 'XX', count: 3 }, { a: 'JM', b: 'JM', count: 3 }]).links).toEqual([]);
    });
  });
  it('puts the label of Haiti on its left so it does not cover the Dominican Republic', () => {
    const model = buildMapModel([
      { label: 'Haiti', count: 5 },
      { label: 'Dominican Republic', count: 5 },
    ]);
    const labelLeft = (iso2: string) => model.nodes.find((node) => node.country.iso2 === iso2).labelLeft;

    expect(labelLeft('HT')).toBeTrue();
    expect(labelLeft('DO')).toBeFalse();
  });

  describe('sizing by documents', () => {
    const facets = [{ label: 'Cuba', count: 40 }, { label: 'Jamaica', count: 5 }, { label: 'Haiti', count: 3 }];
    const documents = [{ iso2: 'CU', count: 100 }, { iso2: 'JM', count: 900 }, { iso2: 'HT', count: 2500 }];

    it('sizes and orders the nodes by documents, not by institutions', () => {
      const model = buildMapModel(facets, [], documents);

      expect(model.nodes.slice(0, 3).map((node) => node.country.iso2)).toEqual(['HT', 'JM', 'CU']);
      const [haiti, jamaica, cuba] = model.nodes;
      expect(haiti.radius).toBeGreaterThan(jamaica.radius);
      expect(jamaica.radius).toBeGreaterThan(cuba.radius);
      expect(haiti.documents).toBe(2500);
      expect(haiti.count).toBe(3);
    });

    it('colours the countries by documents too', () => {
      const model = buildMapModel(facets, [], documents);

      expect(model.intensity.get('332')).toBeGreaterThan(model.intensity.get('192'));
    });

    it('uses the institutions when the documents of no country are known', () => {
      const model = buildMapModel(facets);

      expect(model.nodes.slice(0, 3).map((node) => node.country.iso2)).toEqual(['CU', 'JM', 'HT']);
    });

    it('keeps a country without institutions grey even if it has documents', () => {
      const model = buildMapModel(facets, [], [...documents, { iso2: 'BS', count: 5000 }]);
      const bahamas = model.nodes.find((node) => node.country.iso2 === 'BS');

      expect(bahamas.empty).toBeTrue();
      expect(bahamas.documents).toBe(5000);
    });

    it('makes a country with a quarter of the documents clearly smaller than the biggest', () => {
      const model = buildMapModel(
        [{ label: 'Dominican Republic', count: 61 }, { label: 'Haiti', count: 25 }, { label: 'Dominica', count: 6 }],
        [],
        [{ iso2: 'DO', count: 10701 }, { iso2: 'HT', count: 2542 }, { iso2: 'DM', count: 485 }],
      );
      const radius = (iso2: string) => model.nodes.find((node) => node.country.iso2 === iso2).radius;

      expect(radius('DO') - radius('HT')).toBeGreaterThan(3);
      expect(radius('DM')).toBeLessThan(5);
      expect(radius('DM')).toBeGreaterThan(model.nodes.find((node) => node.empty).radius);
    });

    it('builds the legend with round values and the radius a node with them would have', () => {
      const model = buildMapModel(facets, [], [{ iso2: 'CU', count: 100 }, { iso2: 'JM', count: 900 }, { iso2: 'HT', count: 10701 }]);

      expect(model.legend.map((item) => item.value)).toEqual([10000, 1000, 100]);
      expect(model.legend[0].radius).toBeGreaterThan(model.legend[1].radius);
      expect(model.legend[1].radius).toBeGreaterThan(model.legend[2].radius);
      expect(model.legend[0].radius).toBeLessThanOrEqual(11);
    });

    it('rounds the top of the legend to 1, 2 or 5 times a power of ten', () => {
      const legendFor = (count: number) => buildMapModel([{ label: 'Haiti', count: 1 }], [], [{ iso2: 'HT', count }]).legend.map((item) => item.value);

      expect(legendFor(4300)).toEqual([2000, 200, 20]);
      expect(legendFor(5000)).toEqual([5000, 500, 50]);
      expect(legendFor(7)).toEqual([5]);
    });

    it('has no legend when the size follows the institutions or there are no documents', () => {
      expect(buildMapModel(facets).legend).toEqual([]);
      expect(buildMapModel(facets, [], [{ iso2: 'CU', count: 0 }]).legend).toEqual([]);
    });
  });
});
