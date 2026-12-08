import {
  countryName,
  findRegionCountry,
  normalizeCountry,
  REGION_COUNTRIES,
} from './region-countries';
import {
  MAP_HEIGHT,
  MAP_SHAPES,
  MAP_WIDTH,
  projectCountry,
} from './region-projection';

describe('region countries', () => {
  describe('normalizeCountry', () => {
    it('lowercases, removes accents and punctuation', () => {
      expect(normalizeCountry('Panamá')).toBe('panama');
      expect(normalizeCountry('  Dominican Rep. ')).toBe('dominican rep');
      expect(normalizeCountry('Trinidad & Tobago')).toBe('trinidad tobago');
    });
  });

  describe('findRegionCountry', () => {
    it('finds a country by its English name', () => {
      expect(findRegionCountry('Jamaica')?.iso2).toBe('JM');
    });

    it('finds a country by its Spanish name, ignoring accents and case', () => {
      expect(findRegionCountry('REPÚBLICA DOMINICANA')?.iso2).toBe('DO');
      expect(findRegionCountry('haití')?.iso2).toBe('HT');
    });

    it('finds a country by ISO alpha-2 and alpha-3 codes', () => {
      expect(findRegionCountry('CU')?.name).toBe('Cuba');
      expect(findRegionCountry('dom')?.name).toBe('Dominican Republic');
    });

    it('finds Puerto Rico by ISO alpha-2 and alpha-3 codes', () => {
      expect(findRegionCountry('PR')?.name).toBe('Puerto Rico');
      expect(findRegionCountry('pri')?.name).toBe('Puerto Rico');
    });

    it('returns undefined for countries outside the region', () => {
      expect(findRegionCountry('Belgium')).toBeUndefined();
      expect(findRegionCountry('France')).toBeUndefined();
      // Centroamérica y otros territorios no son de los países del mapa
      expect(findRegionCountry('Costa Rica')).toBeUndefined();
      expect(findRegionCountry('Guadeloupe')).toBeUndefined();
      expect(findRegionCountry('')).toBeUndefined();
    });
  });

  describe('REGION_COUNTRIES', () => {
    it('are the 13 sovereign states of the insular Caribbean plus Puerto Rico', () => {
      expect(REGION_COUNTRIES.map((c) => c.iso2).sort()).toEqual(
        ['AG', 'BB', 'BS', 'CU', 'DM', 'DO', 'GD', 'HT', 'JM', 'KN', 'LC', 'PR', 'TT', 'VC']);
    });

    it('has unique ISO codes and numeric ids', () => {
      expect(new Set(REGION_COUNTRIES.map((c) => c.iso2)).size).toBe(REGION_COUNTRIES.length);
      expect(new Set(REGION_COUNTRIES.map((c) => c.numeric)).size).toBe(REGION_COUNTRIES.length);
    });

    it('has valid longitude and latitude for every country', () => {
      for (const country of REGION_COUNTRIES) {
        const [lon, lat] = country.position;
        expect(lon).toBeGreaterThanOrEqual(-180);
        expect(lon).toBeLessThanOrEqual(180);
        expect(lat).toBeGreaterThanOrEqual(-90);
        expect(lat).toBeLessThanOrEqual(90);
      }
    });
  });

  describe('map projection', () => {
    it('projects every country node inside the SVG canvas', () => {
      for (const country of REGION_COUNTRIES) {
        const { x, y } = projectCountry(country);
        expect(x).withContext(country.name).toBeGreaterThanOrEqual(0);
        expect(x).withContext(country.name).toBeLessThanOrEqual(MAP_WIDTH);
        expect(y).withContext(country.name).toBeGreaterThanOrEqual(0);
        expect(y).withContext(country.name).toBeLessThanOrEqual(MAP_HEIGHT);
      }
    });

    it('draws an outline path for every shape', () => {
      expect(MAP_SHAPES.length).toBeGreaterThan(0);
      for (const shape of MAP_SHAPES) {
        expect(shape.path.length).withContext(shape.name).toBeGreaterThan(0);
      }
    });

    it('places west countries to the left of east ones', () => {
      const cuba = projectCountry(findRegionCountry('Cuba'));
      const barbados = projectCountry(findRegionCountry('Barbados'));

      expect(cuba.x).toBeLessThan(barbados.x);
    });
  });
  describe('countryName', () => {
    it('names the country in Spanish with the Spanish interface and in English otherwise', () => {
      const haiti = findRegionCountry('HT');

      expect(countryName(haiti, 'es')).toBe('Haití');
      expect(countryName(haiti, 'es-ES')).toBe('Haití');
      expect(countryName(haiti, 'en')).toBe('Haiti');
      expect(countryName(haiti, 'fr')).toBe('Haiti');
      expect(countryName(haiti, undefined)).toBe('Haiti');
    });

    it('has a Spanish name for every country of the region', () => {
      for (const country of REGION_COUNTRIES) {
        expect(country.nameEs).withContext(country.name).toBeTruthy();
      }
    });
  });
});
