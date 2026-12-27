const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

/** Palabra o frase completa, sin distinguir mayúsculas ni tildes. «ano» no bloquea «verano». */
export function findBlockedWord(content: string, patterns: readonly string[]): string | null {
  const text = fold(content);
  return patterns.find((p) => new RegExp(`(?<![\\p{L}\\p{N}])${fold(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(text)) ?? null;
}
