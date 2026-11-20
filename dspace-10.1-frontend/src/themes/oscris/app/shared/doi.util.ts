/**
 * Extrae el DOI limpio ("10.1234/abc") de un valor de metadatos, que puede venir como
 * "10.1234/abc", "doi:10.1234/abc" o "https://doi.org/10.1234/abc". Devuelve null si no hay DOI.
 */
export function extractDoi(value: string | null | undefined): string | null {
  const match = value?.match(/10\.\d{4,9}\/\S+/);
  return match ? match[0] : null;
}
