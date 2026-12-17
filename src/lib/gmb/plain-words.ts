/**
 * Text reduced to lower-case words for comparing names, cities and search terms. Accents on Latin letters are
 * dropped ("São" = "Sao"); letters of every script are kept, so "जयपुर" stays a word instead of becoming empty.
 */
export const plainWords = (s: string) => s.toLowerCase().normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
