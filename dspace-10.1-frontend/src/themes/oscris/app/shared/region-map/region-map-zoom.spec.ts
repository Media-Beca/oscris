import {
  clampZoom,
  MAX_ZOOM,
  NO_ZOOM,
  panBy,
  toMapPoint,
  visibleArea,
  zoomAt,
} from './region-map-zoom';

describe('region map zoom', () => {
  // Lienzo de 1600 x 400 en un recuadro de 1440 x 400: se ve todo el alto y se recortan 80 unidades a cada lado
  const area = visibleArea(1440, 400, 1600, 400);

  it('only shows the part of the map that fits the box', () => {
    expect(area.scale).toBe(1);
    expect(area.left).toBe(80);
    expect(area.right).toBe(1520);
    expect(area.top).toBe(0);
    expect(area.bottom).toBe(400);
  });

  it('keeps the point under the cursor fixed while zooming', () => {
    const zoomed = zoomAt(NO_ZOOM, 2, 1000, 200, area, 1600, 400);
    expect(zoomed.k).toBe(2);
    expect(zoomed.x + zoomed.k * 1000).toBeCloseTo(1000);
    expect(zoomed.y + zoomed.k * 200).toBeCloseTo(200);
  });

  it('does not zoom out beyond the whole map nor in beyond the maximum', () => {
    expect(zoomAt(NO_ZOOM, 0.5, 800, 200, area, 1600, 400)).toEqual(NO_ZOOM);
    expect(zoomAt({ k: MAX_ZOOM, x: -2000, y: -500 }, 3, 800, 200, area, 1600, 400).k).toBe(MAX_ZOOM);
  });

  it('never shows anything outside the map', () => {
    const zoomed = zoomAt(NO_ZOOM, 4, 800, 200, area, 1600, 400);
    const far = panBy(zoomed, 5000, 5000, area, 1600, 400);
    expect(far.x).toBeLessThanOrEqual(area.left);
    expect(far.y).toBeLessThanOrEqual(area.top);
    const other = panBy(zoomed, -50000, -50000, area, 1600, 400);
    expect(other.x + 1600 * other.k).toBeGreaterThanOrEqual(area.right);
    expect(other.y + 400 * other.k).toBeGreaterThanOrEqual(area.bottom);
  });

  it('returns to the initial view when the zoom reaches 1', () => {
    expect(clampZoom({ k: 1, x: -30, y: -10 }, area, 1600, 400)).toEqual(NO_ZOOM);
  });

  it('converts a point of the box to a point of the map', () => {
    expect(toMapPoint(0, 0, area, 1600, 400)).toEqual({ x: 800, y: 200 });
    expect(toMapPoint(100, -50, area, 1600, 400)).toEqual({ x: 900, y: 150 });
  });
});
