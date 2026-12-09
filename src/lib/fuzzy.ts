/**
 * Tiny fuzzy matcher for the command palette and quick switcher.
 * Returns a score (higher is better) or null when the query is not a
 * subsequence of the text. Consecutive and word-start matches score higher.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = text.toLowerCase();
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      streak += 1;
      score += 10 + streak * 4;
      const prev = ti === 0 ? ' ' : t[ti - 1];
      if (prev === ' ' || prev === '/' || prev === '-' || prev === '_' || prev === '.') score += 12;
      if (q[qi] === t[ti]) score += 2;
      qi += 1;
    } else {
      streak = 0;
    }
  }
  if (qi < q.length) return null;
  // Prefer shorter targets and earlier first hits.
  score -= Math.max(0, t.length - q.length) * 0.4;
  const first = t.indexOf(q[0]);
  if (first > 0) score -= Math.min(first, 20);
  return score;
}

export type Scored<T> = { item: T; score: number; positions?: number[] };

export function fuzzyFilter<T>(
  items: T[],
  query: string,
  key: (item: T) => string,
  limit = 50,
): T[] {
  if (!query.trim()) return items.slice(0, limit);
  const scored: Scored<T>[] = [];
  for (const item of items) {
    const score = fuzzyScore(query, key(item));
    if (score !== null) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}
