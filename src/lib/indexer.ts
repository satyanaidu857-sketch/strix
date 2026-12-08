import type { FileEntry, NoteIndex } from './types';
import { extractHeadings, extractTags, extractWikiLinks, titleFromContent } from './markdown';
import { baseName, isMarkdown } from './api';

export function flattenFiles(entries: FileEntry[]): FileEntry[] {
  const out: FileEntry[] = [];
  const walk = (items: FileEntry[]) => {
    for (const it of items) {
      if (it.is_dir) walk(it.children || []);
      else out.push(it);
    }
  };
  walk(entries);
  return out;
}

export function buildIndex(files: FileEntry[], contents: Record<string, string>): NoteIndex[] {
  return files.filter(f => isMarkdown(f.path)).map(f => {
    const content = contents[f.path] ?? '';
    return {
      path: f.path,
      name: baseName(f.path),
      title: titleFromContent(f.path, content),
      links: extractWikiLinks(content),
      tags: extractTags(content),
      headings: extractHeadings(content),
    };
  });
}

export function buildBacklinks(index: NoteIndex[]): Record<string, string[]> {
  const byName = new Map<string, NoteIndex>();
  for (const n of index) byName.set(n.name.toLowerCase(), n);
  const back: Record<string, string[]> = {};
  for (const n of index) back[n.path] = [];
  for (const n of index) {
    for (const link of n.links) {
      const target = byName.get(link.toLowerCase());
      if (target) {
        back[target.path] = back[target.path] || [];
        if (!back[target.path].includes(n.path)) back[target.path].push(n.path);
      }
    }
  }
  return back;
}

export function resolveWikiLink(name: string, index: NoteIndex[]): NoteIndex | undefined {
  const lower = name.toLowerCase();
  return index.find(n => n.name.toLowerCase() === lower || n.title.toLowerCase() === lower);
}

export function allTags(index: NoteIndex[]): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const n of index) for (const t of n.tags) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag));
}
