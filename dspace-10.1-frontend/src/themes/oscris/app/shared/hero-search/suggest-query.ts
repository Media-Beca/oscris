/** Máximo de palabras que se tienen en cuenta de lo escrito: más no mejoran la sugerencia y alargan la consulta */
const MAX_TERMS = 5;

/**
 * Palabras de lo escrito en el buscador. Se parte por cualquier carácter que no sea letra o número (también por guiones y
 * apóstrofes, como hace el índice), lo que además deja fuera los caracteres con significado en una consulta de Solr
 * (`:`, `"`, `(`, `*`...), de modo que lo escrito nunca se interpreta como sintaxis.
 */
export function suggestTerms(text: string): string[] {
  return text.split(/[^\p{L}\p{N}]+/u).filter((term) => term.length > 0).slice(0, MAX_TERMS);
}

/**
 * Consulta de DSpace para sugerir mientras se escribe: cada palabra es un prefijo de una palabra del campo (así "glob var"
 * encuentra "Global variation..." y "u" ya sugiere desde la primera letra). El índice ignora mayúsculas y tildes. Devuelve
 * null si no hay nada que buscar.
 */
export function buildSuggestQuery(text: string, field: string): string | null {
  const terms = suggestTerms(text);
  return terms.length > 0 ? terms.map((term) => `${field}:${term}*`).join(' AND ') : null;
}
