import { describe, expect, it } from 'vitest';
import { fuzzyFilter, fuzzyScore } from './fuzzy';

describe('fuzzyScore', () => {
  it('matches subsequences and rejects non-subsequences', () => {
    expect(fuzzyScore('grph', 'Graph view')).not.toBeNull();
    expect(fuzzyScore('xyz', 'Graph view')).toBeNull();
    expect(fuzzyScore('', 'anything')).toBe(0);
  });

  it('scores contiguous and word-start matches higher', () => {
    const exact = fuzzyScore('graph', 'graph')!;
    const scattered = fuzzyScore('grph', 'a g r e a t p h note')!;
    expect(exact).toBeGreaterThan(scattered);
    expect(fuzzyScore('note', 'New note')!).toBeGreaterThan(fuzzyScore('note', 'xnotesomething')!);
  });
});

describe('fuzzyFilter', () => {
  const items = [
    { name: 'Open Graph' },
    { name: 'New Note' },
    { name: 'Open Vault' },
  ];
  const key = (i: { name: string }) => i.name;

  it('returns the first items for an empty query', () => {
    expect(fuzzyFilter(items, '   ', key)).toHaveLength(3);
  });

  it('filters and ranks by name', () => {
    const out = fuzzyFilter(items, 'opengr', key);
    expect(out[0]?.name).toBe('Open Graph');
    expect(out).toHaveLength(1);
  });

  it('respects the limit', () => {
    expect(fuzzyFilter(items, '', key, 2)).toHaveLength(2);
  });
});
