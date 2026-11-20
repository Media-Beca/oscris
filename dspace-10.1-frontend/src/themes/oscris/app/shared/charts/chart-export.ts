/**
 * Exportación de los gráficos del panel a una imagen JPG. Los gráficos son SVG cuyos colores y tipografías vienen de
 * hojas de estilo y variables CSS, que se pierden al serializar el SVG suelto; por eso antes se copian a cada elemento
 * los estilos ya calculados. Solo se usa desde un clic (necesita DOM y canvas), nunca en SSR.
 */

/** Propiedades de estilo que usan los gráficos y que hay que fijar en el SVG exportado */
const STYLE_PROPERTIES = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stop-color',
  'stop-opacity',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
];

export interface ChartPanel {
  title: string;
  svg: SVGSVGElement;
  /** Entradas de la leyenda (nombre y color ya calculado) */
  legend?: { label: string, color: string }[];
}

export interface ChartImageOptions {
  /** Línea de cabecera de la imagen (nombre del panel y fecha) */
  header: string;
  /** Colores del tema actual, para que la imagen sea igual que la pantalla */
  background: string;
  color: string;
}

export interface SerializedSvg {
  markup: string;
  width: number;
  height: number;
}

/** SVG autónomo (con los estilos calculados en línea) y el tamaño de su lienzo */
export function serializeSvg(svg: SVGSVGElement): SerializedSvg {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const sources = [svg, ...Array.from(svg.querySelectorAll('*'))];
  const targets = [clone, ...Array.from(clone.querySelectorAll('*'))];
  sources.forEach((source, index) => {
    const computed = getComputedStyle(source);
    targets[index].setAttribute('style', STYLE_PROPERTIES.map((property) => `${property}:${computed.getPropertyValue(property)}`).join(';'));
  });

  const { width, height } = svg.viewBox.baseVal;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  return { markup: new XMLSerializer().serializeToString(clone), width, height };
}

const IMAGE_WIDTH = 1200;
const PADDING = 40;
const HEADER_HEIGHT = 64;
const TITLE_HEIGHT = 40;
const PANEL_GAP = 32;
const LEGEND_HEIGHT = 32;
/** Resolución doble para que el texto salga nítido */
const SCALE = 2;

function loadImage(markup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The chart could not be rendered'));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
}

/** Leyenda centrada: un punto de color y el nombre de cada serie, en una fila */
function drawLegend(context: CanvasRenderingContext2D, items: { label: string, color: string }[], top: number, centerX: number, textColor: string): void {
  const radius = 6;
  const gap = 8;
  const spacing = 24;
  context.font = '400 14px Inter, Arial, sans-serif';
  const widths = items.map((item) => 2 * radius + gap + context.measureText(item.label).width);
  let left = centerX - (widths.reduce((sum, width) => sum + width, 0) + spacing * (items.length - 1)) / 2;
  items.forEach((item, index) => {
    context.fillStyle = item.color;
    context.beginPath();
    context.arc(left + radius, top + 8, radius, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = textColor;
    context.fillText(item.label, left + 2 * radius + gap, top);
    left += widths[index] + spacing;
  });
}

/** Una sola imagen JPG con la cabecera y los gráficos uno debajo de otro, cada uno con su título */
export async function renderChartsToJpeg(panels: ChartPanel[], options: ChartImageOptions): Promise<Blob> {
  const innerWidth = IMAGE_WIDTH - 2 * PADDING;
  const charts = await Promise.all(panels.map(async (panel) => {
    const serialized = serializeSvg(panel.svg);
    return {
      title: panel.title,
      legend: panel.legend ?? [],
      image: await loadImage(serialized.markup),
      height: Math.round(innerWidth * serialized.height / serialized.width),
    };
  }));

  const height = PADDING + HEADER_HEIGHT + charts.reduce((sum, chart) => sum + TITLE_HEIGHT + chart.height + (chart.legend.length ? LEGEND_HEIGHT : 0) + PANEL_GAP, 0);
  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_WIDTH * SCALE;
  canvas.height = height * SCALE;
  const context = canvas.getContext('2d');
  context.scale(SCALE, SCALE);

  context.fillStyle = options.background;
  context.fillRect(0, 0, IMAGE_WIDTH, height);
  context.fillStyle = options.color;
  context.textBaseline = 'top';
  context.font = '700 26px Inter, Arial, sans-serif';
  context.fillText(options.header, PADDING, PADDING);

  let top = PADDING + HEADER_HEIGHT;
  context.font = '600 18px Inter, Arial, sans-serif';
  for (const chart of charts) {
    context.fillText(chart.title, PADDING, top);
    context.drawImage(chart.image, PADDING, top + TITLE_HEIGHT, innerWidth, chart.height);
    top += TITLE_HEIGHT + chart.height;
    if (chart.legend.length) {
      drawLegend(context, chart.legend, top + 8, IMAGE_WIDTH / 2, options.color);
      top += LEGEND_HEIGHT;
    }
    top += PANEL_GAP;
    context.font = '600 18px Inter, Arial, sans-serif';
    context.fillStyle = options.color;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The image could not be created')), 'image/jpeg', 0.92);
  });
}
