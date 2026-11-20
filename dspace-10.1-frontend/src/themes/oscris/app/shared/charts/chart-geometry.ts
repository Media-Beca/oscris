import { max } from 'd3-array';
import {
  scaleBand,
  scaleLinear,
  scalePoint,
} from 'd3-scale';
import {
  area,
  curveMonotoneX,
  line,
} from 'd3-shape';

/**
 * Geometría de los gráficos de OSCRIS. D3 solo calcula escalas y trazados; Angular dibuja el SVG
 * en la plantilla. Así no se toca el DOM desde D3 y los gráficos se renderizan igual con SSR.
 */

export interface ChartSize {
  width: number;
  height: number;
  margin: { top: number, right: number, bottom: number, left: number };
}

export interface ChartTick {
  /** Posición en el eje correspondiente (x para el eje horizontal, y para el vertical) */
  position: number;
  label: string;
}

export interface AreaChartPoint {
  x: number;
  y: number;
  year: number;
  count: number;
}

export interface AreaChartModel {
  size: ChartSize;
  points: AreaChartPoint[];
  areaPath: string;
  linePath: string;
  xTicks: ChartTick[];
  yTicks: ChartTick[];
  /** Ancho de la franja de hover de cada punto */
  bandWidth: number;
  empty: boolean;
}

export interface BarChartBar {
  label: string;
  /** Etiqueta acortada para el eje; la completa va en `label` */
  shortLabel: string;
  count: number;
  y: number;
  width: number;
}

export interface BarChartModel {
  size: ChartSize;
  bars: BarChartBar[];
  barHeight: number;
  xTicks: ChartTick[];
  empty: boolean;
}

const MAX_LABEL_LENGTH = 24;

/**
 * Gráfico de área (evolución en el tiempo) a partir de un recuento por año.
 */
export function buildAreaChart(data: { year: number, count: number }[], size: ChartSize): AreaChartModel {
  const { width, height, margin } = size;
  const innerBottom = height - margin.bottom;
  const top = max(data, (d) => d.count) ?? 0;

  const x = scalePoint<number>()
    .domain(data.map((d) => d.year))
    .range([margin.left, width - margin.right])
    .padding(0.4);
  const y = scaleLinear()
    .domain([0, top > 0 ? top : 1])
    .nice(4)
    .range([innerBottom, margin.top]);

  const points = data.map((d) => ({ x: x(d.year), y: y(d.count), year: d.year, count: d.count }));

  const curve = curveMonotoneX;
  const areaPath = area<AreaChartPoint>().x((d) => d.x).y0(innerBottom).y1((d) => d.y).curve(curve)(points) ?? '';
  const linePath = line<AreaChartPoint>().x((d) => d.x).y((d) => d.y).curve(curve)(points) ?? '';

  const format = y.tickFormat(4, '~s');
  const yTicks = y.ticks(4)
    .filter((tick) => Number.isInteger(tick))
    .map((tick) => ({ position: y(tick), label: format(tick) }));

  return {
    size,
    points,
    areaPath,
    linePath,
    xTicks: points.map((p) => ({ position: p.x, label: String(p.year) })),
    yTicks,
    bandWidth: x.step(),
    empty: data.length === 0 || top === 0,
  };
}

/**
 * Gráfico de barras horizontales (ranking) a partir de pares etiqueta/recuento.
 * Son horizontales porque las etiquetas (temas) son largas; `maxLabelLength` acorta las etiquetas del eje en pantallas estrechas.
 */
export function buildBarChart(data: { label: string, count: number }[], size: ChartSize, maxLabelLength = MAX_LABEL_LENGTH): BarChartModel {
  const { width, height, margin } = size;
  const top = max(data, (d) => d.count) ?? 0;

  const x = scaleLinear()
    .domain([0, top > 0 ? top : 1])
    .nice(4)
    .range([margin.left, width - margin.right]);
  const y = scaleBand<string>()
    .domain(data.map((d) => d.label))
    .range([margin.top, height - margin.bottom])
    .padding(0.35);

  const format = x.tickFormat(4, '~s');
  const xTicks = x.ticks(4)
    .filter((tick) => Number.isInteger(tick))
    .map((tick) => ({ position: x(tick), label: format(tick) }));

  return {
    size,
    bars: data.map((d) => ({
      label: d.label,
      shortLabel: d.label.length > maxLabelLength ? `${d.label.slice(0, maxLabelLength - 1)}…` : d.label,
      count: d.count,
      y: y(d.label),
      width: x(d.count) - margin.left,
    })),
    barHeight: y.bandwidth(),
    xTicks,
    empty: data.length === 0 || top === 0,
  };
}

export interface ColumnChartColumn {
  label: string;
  count: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ColumnChartModel {
  size: ChartSize;
  columns: ColumnChartColumn[];
  yTicks: ChartTick[];
  empty: boolean;
}

/**
 * Gráfico de columnas verticales (valores por periodo, p. ej. visitas por mes) a partir de pares etiqueta/recuento.
 */
export function buildColumnChart(data: { label: string, count: number }[], size: ChartSize): ColumnChartModel {
  const { width, height, margin } = size;
  const innerBottom = height - margin.bottom;
  const top = max(data, (d) => d.count) ?? 0;

  const x = scaleBand<string>()
    .domain(data.map((d, i) => `${i}`))
    .range([margin.left, width - margin.right])
    .padding(0.25);
  const y = scaleLinear()
    .domain([0, top > 0 ? top : 1])
    .nice(4)
    .range([innerBottom, margin.top]);

  const format = y.tickFormat(4, '~s');
  const yTicks = y.ticks(4)
    .filter((tick) => Number.isInteger(tick))
    .map((tick) => ({ position: y(tick), label: format(tick) }));

  return {
    size,
    columns: data.map((d, i) => ({
      label: d.label,
      count: d.count,
      x: x(`${i}`),
      y: y(d.count),
      width: x.bandwidth(),
      height: innerBottom - y(d.count),
    })),
    yTicks,
    empty: data.length === 0 || top === 0,
  };
}

export interface AreaSeriesInput {
  /** Identificador de la serie (se usa en clases CSS y en los identificadores de degradado) */
  key: string;
  data: { year: number, count: number }[];
}

export interface AreaSeries {
  key: string;
  points: AreaChartPoint[];
  areaPath: string;
  linePath: string;
}

export interface MultiAreaChartModel {
  size: ChartSize;
  series: AreaSeries[];
  xTicks: ChartTick[];
  yTicks: ChartTick[];
  bandWidth: number;
  empty: boolean;
}

/**
 * Gráfico de áreas con varias series sobre los mismos años y la misma escala vertical (p. ej. documentos e
 * investigadores por año). Los años de todas las series se unen; un año que falte en una serie cuenta como 0.
 */
export function buildSeriesAreaChart(input: AreaSeriesInput[], size: ChartSize): MultiAreaChartModel {
  const { width, height, margin } = size;
  const innerBottom = height - margin.bottom;
  const years = Array.from(new Set(input.flatMap((s) => s.data.map((d) => d.year)))).sort((a, b) => a - b);
  const top = max(input.flatMap((s) => s.data), (d) => d.count) ?? 0;

  const x = scalePoint<number>()
    .domain(years)
    .range([margin.left, width - margin.right])
    .padding(0.4);
  const y = scaleLinear()
    .domain([0, top > 0 ? top : 1])
    .nice(4)
    .range([innerBottom, margin.top]);

  const series = input.map((s) => {
    const points = years.map((year) => {
      const count = s.data.find((d) => d.year === year)?.count ?? 0;
      return { x: x(year), y: y(count), year, count };
    });
    return {
      key: s.key,
      points,
      areaPath: area<AreaChartPoint>().x((d) => d.x).y0(innerBottom).y1((d) => d.y).curve(curveMonotoneX)(points) ?? '',
      linePath: line<AreaChartPoint>().x((d) => d.x).y((d) => d.y).curve(curveMonotoneX)(points) ?? '',
    };
  });

  const format = y.tickFormat(4, '~s');
  return {
    size,
    series,
    xTicks: years.map((year) => ({ position: x(year), label: String(year) })),
    yTicks: y.ticks(4).filter((tick) => Number.isInteger(tick)).map((tick) => ({ position: y(tick), label: format(tick) })),
    bandWidth: x.step(),
    empty: years.length === 0 || top === 0,
  };
}
