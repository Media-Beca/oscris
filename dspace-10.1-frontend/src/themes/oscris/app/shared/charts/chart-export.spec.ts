import {
  renderChartsToJpeg,
  serializeSvg,
} from './chart-export';

describe('chart export', () => {
  let host: HTMLElement;

  /** SVG de prueba cuyos colores vienen de una hoja de estilo, como en los gráficos reales */
  const createSvg = (): SVGSVGElement => {
    host = document.createElement('div');
    host.innerHTML = `
      <style>.test-bar { fill: rgb(1, 2, 3); stroke-width: 2px; }</style>
      <svg viewBox="0 0 300 150" role="img">
        <rect class="test-bar" x="10" y="10" width="50" height="100"></rect>
      </svg>`;
    document.body.appendChild(host);
    return host.querySelector('svg');
  };

  afterEach(() => host?.remove());

  describe('serializeSvg', () => {
    it('writes the computed styles into each element so they survive outside the page', () => {
      const result = serializeSvg(createSvg());
      const parsed = new DOMParser().parseFromString(result.markup, 'image/svg+xml');

      expect(parsed.querySelector('rect').getAttribute('style')).toContain('fill:rgb(1, 2, 3)');
    });

    it('sizes the standalone SVG from its view box', () => {
      const result = serializeSvg(createSvg());

      expect(result.width).toBe(300);
      expect(result.height).toBe(150);
      expect(result.markup).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(result.markup).toContain('width="300"');
    });
  });

  describe('renderChartsToJpeg', () => {
    it('builds a JPEG image with the charts', async () => {
      const blob = await renderChartsToJpeg(
        [{ title: 'Visits per month', svg: createSvg() }],
        { header: 'OSCRIS Panel', background: 'rgb(255, 255, 255)', color: 'rgb(0, 0, 0)' },
      );

      expect(blob.type).toBe('image/jpeg');
      expect(blob.size).toBeGreaterThan(0);
    });
  });
});
