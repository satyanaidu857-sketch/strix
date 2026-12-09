import { describe, expect, it } from 'vitest';
import { buildGraph, fitTransform, groupColor, hashString, nodeRadius, simulate } from './graph';
import type { NoteIndex } from './types';

const note = (path: string, links: string[] = [], tags: string[] = []): NoteIndex => ({
  path,
  name: path.split(/[/\\]/).pop()!.replace(/\.md$/i, ''),
  title: path,
  links,
  tags,
  headings: [],
});

describe('buildGraph', () => {
  it('resolves links by note name and ignores unknown or self links', () => {
    const data = buildGraph([
      note('a.md', ['b', 'missing', 'a']),
      note('b.md', ['a']),
    ]);
    expect(data.edges).toHaveLength(1);
    expect(data.edges[0]).toEqual({ from: 'a.md', to: 'b.md' });
  });

  it('deduplicates reciprocal links and tracks degree', () => {
    const data = buildGraph([note('a.md', ['b']), note('b.md', ['a'])]);
    expect(data.edges).toHaveLength(1);
    expect(data.nodes.map((n) => n.degree)).toEqual([1, 1]);
  });

  it('produces finite deterministic initial positions', () => {
    const one = buildGraph([note('a.md'), note('b.md')]);
    const two = buildGraph([note('a.md'), note('b.md')]);
    for (const n of one.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
    expect(one.nodes.map((n) => [n.x, n.y])).toEqual(two.nodes.map((n) => [n.x, n.y]));
  });
});

describe('simulate', () => {
  it('repels unlinked nodes and keeps coordinates finite', () => {
    const data = buildGraph([note('a.md'), note('b.md')]);
    const [a, b] = data.nodes;
    a.x = 395; a.y = 300; a.vx = 0; a.vy = 0;
    b.x = 405; b.y = 300; b.vx = 0; b.vy = 0;
    const before = Math.hypot(a.x - b.x, a.y - b.y);
    simulate(data, { width: 800, height: 600 });
    const after = Math.hypot(a.x - b.x, a.y - b.y);
    expect(after).toBeGreaterThan(before);
    for (const n of data.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
  });

  it('pulls linked notes toward each other', () => {
    const data = buildGraph([note('a.md', ['b']), note('b.md', ['a'])]);
    const [a, b] = data.nodes;
    const before = Math.hypot(a.x - b.x, a.y - b.y);
    for (let i = 0; i < 20; i++) simulate(data, { width: 800, height: 600 });
    const after = Math.hypot(a.x - b.x, a.y - b.y);
    expect(after).toBeLessThan(before);
  });

  it('handles an empty graph', () => {
    const data = { nodes: [], edges: [] };
    expect(simulate(data, { width: 100, height: 100 })).toBe(data);
  });
});

describe('view helpers', () => {
  it('fits nodes into the viewport', () => {
    const t = fitTransform([{ x: 0, y: 0 }, { x: 100, y: 100 }], 800, 600, 50);
    expect(t.k).toBeGreaterThan(0);
    expect(Number.isFinite(t.x)).toBe(true);
    expect(Number.isFinite(t.y)).toBe(true);
    expect(fitTransform([], 800, 600)).toEqual({ x: 400, y: 300, k: 1 });
  });

  it('grows node radius with degree and caps it', () => {
    expect(nodeRadius(4)).toBeGreaterThan(nodeRadius(0));
    expect(nodeRadius(10_000)).toBe(22);
  });

  it('hashes stably and gives distinct group colours', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
    expect(groupColor('note')).toBe('#8B7CFF');
    expect(groupColor('ideas')).toBe(groupColor('ideas'));
  });
});
