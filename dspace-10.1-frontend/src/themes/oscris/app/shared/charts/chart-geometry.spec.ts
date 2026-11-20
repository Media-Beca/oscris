import {
  buildAreaChart,
  buildBarChart,
  buildColumnChart,
  buildSeriesAreaChart,
  ChartSize,
} from './chart-geometry';

const SIZE: ChartSize = { width: 400, height: 200, margin: { top: 10, right: 10, bottom: 20, left: 30 } };

describe('chart geometry', () => {
  describe('buildAreaChart', () => {
    it('builds one point per year inside the chart margins', () => {
      const model = buildAreaChart([{ year: 2020, count: 5 }, { year: 2021, count: 10 }, { year: 2022, count: 0 }], SIZE);

      expect(model.empty).toBeFalse();
      expect(model.points.map((p) => p.year)).toEqual([2020, 2021, 2022]);
      for (const point of model.points) {
        expect(point.x).toBeGreaterThanOrEqual(SIZE.margin.left);
        expect(point.x).toBeLessThanOrEqual(SIZE.width - SIZE.margin.right);
        expect(point.y).toBeGreaterThanOrEqual(SIZE.margin.top);
        expect(point.y).toBeLessThanOrEqual(SIZE.height - SIZE.margin.bottom);
      }
    });

    it('places higher counts higher on the chart (smaller y)', () => {
      const model = buildAreaChart([{ year: 2020, count: 2 }, { year: 2021, count: 8 }], SIZE);

      expect(model.points[1].y).toBeLessThan(model.points[0].y);
    });

    it('returns SVG paths and an x tick for every year', () => {
      const model = buildAreaChart([{ year: 2020, count: 1 }, { year: 2021, count: 3 }], SIZE);

      expect(model.linePath.startsWith('M')).toBeTrue();
      expect(model.areaPath.length).toBeGreaterThan(0);
      expect(model.xTicks.map((t) => t.label)).toEqual(['2020', '2021']);
    });

    it('only shows whole numbers on the y axis', () => {
      const model = buildAreaChart([{ year: 2020, count: 1 }, { year: 2021, count: 3 }], SIZE);

      for (const tick of model.yTicks) {
        expect(Number.isInteger(Number(tick.label))).toBeTrue();
      }
    });

    it('is empty without data or when every count is zero', () => {
      expect(buildAreaChart([], SIZE).empty).toBeTrue();
      expect(buildAreaChart([{ year: 2020, count: 0 }], SIZE).empty).toBeTrue();
    });
  });

  describe('buildBarChart', () => {
    it('makes bar widths proportional to the counts', () => {
      const model = buildBarChart([{ label: 'A', count: 10 }, { label: 'B', count: 5 }], SIZE);

      expect(model.empty).toBeFalse();
      expect(model.bars[0].width).toBeGreaterThan(model.bars[1].width);
      expect(model.bars[0].width / model.bars[1].width).toBeCloseTo(2, 5);
    });

    it('stacks the bars from top to bottom in input order', () => {
      const model = buildBarChart([{ label: 'A', count: 3 }, { label: 'B', count: 2 }, { label: 'C', count: 1 }], SIZE);

      expect(model.bars[0].y).toBeLessThan(model.bars[1].y);
      expect(model.bars[1].y).toBeLessThan(model.bars[2].y);
      expect(model.barHeight).toBeGreaterThan(0);
    });

    it('shortens long labels but keeps the full one', () => {
      const long = 'A very long subject keyword that does not fit';
      const model = buildBarChart([{ label: long, count: 1 }, { label: 'Short', count: 1 }], SIZE);

      expect(model.bars[0].label).toBe(long);
      expect(model.bars[0].shortLabel.length).toBeLessThan(long.length);
      expect(model.bars[0].shortLabel.endsWith('…')).toBeTrue();
      expect(model.bars[1].shortLabel).toBe('Short');
    });

    it('is empty without data or when every count is zero', () => {
      expect(buildBarChart([], SIZE).empty).toBeTrue();
      expect(buildBarChart([{ label: 'A', count: 0 }], SIZE).empty).toBeTrue();
    });
  });

  describe('buildBarChart label length', () => {
    it('shortens axis labels to the given length and keeps the full label', () => {
      const model = buildBarChart([{ label: 'A very long subject name', count: 3 }], SIZE, 10);

      expect(model.bars[0].shortLabel).toBe('A very lo…');
      expect(model.bars[0].label).toBe('A very long subject name');
    });
  });

  describe('buildColumnChart', () => {
    it('builds one column per value inside the chart margins', () => {
      const model = buildColumnChart([{ label: 'Jan', count: 4 }, { label: 'Feb', count: 8 }, { label: 'Mar', count: 0 }], SIZE);

      expect(model.empty).toBeFalse();
      expect(model.columns.map((c) => c.label)).toEqual(['Jan', 'Feb', 'Mar']);
      for (const column of model.columns) {
        expect(column.x).toBeGreaterThanOrEqual(SIZE.margin.left);
        expect(column.x + column.width).toBeLessThanOrEqual(SIZE.width - SIZE.margin.right);
        expect(column.y + column.height).toBeCloseTo(SIZE.height - SIZE.margin.bottom);
      }
    });

    it('makes higher values taller and zero values flat', () => {
      const model = buildColumnChart([{ label: 'a', count: 2 }, { label: 'b', count: 8 }, { label: 'c', count: 0 }], SIZE);

      expect(model.columns[1].height).toBeGreaterThan(model.columns[0].height);
      expect(model.columns[2].height).toBe(0);
    });

    it('keeps repeated labels apart', () => {
      const model = buildColumnChart([{ label: 'x', count: 1 }, { label: 'x', count: 2 }], SIZE);

      expect(model.columns[0].x).not.toBe(model.columns[1].x);
    });

    it('is empty when there is no data or every value is zero', () => {
      expect(buildColumnChart([], SIZE).empty).toBeTrue();
      expect(buildColumnChart([{ label: 'a', count: 0 }], SIZE).empty).toBeTrue();
    });
  });

  describe('buildSeriesAreaChart', () => {
    const docs = { key: 'documents', data: [{ year: 2020, count: 10 }, { year: 2021, count: 20 }] };
    const people = { key: 'researchers', data: [{ year: 2020, count: 5 }, { year: 2021, count: 2 }] };

    it('draws every series over the same years and the same vertical scale', () => {
      const model = buildSeriesAreaChart([docs, people], SIZE);

      expect(model.series.map((s) => s.key)).toEqual(['documents', 'researchers']);
      expect(model.xTicks.map((t) => t.label)).toEqual(['2020', '2021']);
      // 5 queda por debajo de 10 en la misma escala
      expect(model.series[1].points[0].y).toBeGreaterThan(model.series[0].points[0].y);
      for (const series of model.series) {
        expect(series.linePath.startsWith('M')).toBeTrue();
      }
    });

    it('treats a year missing from a series as zero', () => {
      const model = buildSeriesAreaChart([docs, { key: 'researchers', data: [{ year: 2021, count: 4 }] }], SIZE);

      expect(model.series[1].points.map((p) => p.count)).toEqual([0, 4]);
    });

    it('is empty without data or when every count is zero', () => {
      expect(buildSeriesAreaChart([], SIZE).empty).toBeTrue();
      expect(buildSeriesAreaChart([{ key: 'a', data: [{ year: 2020, count: 0 }] }], SIZE).empty).toBeTrue();
    });
  });
});
