import { marked } from 'marked';
import DOMPurify from 'dompurify';

export function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function extractWikiLinks(content: string): string[] {
  const out = new Set<string>();
  const re = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) out.add(m[1].trim());
  return [...out];
}

export function extractTags(content: string): string[] {
  const out = new Set<string>();
  // ignore code fences roughly by removing them
  const cleaned = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '');
  const re = /(^|\s)#([A-Za-z0-9_\-/]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) out.add(m[2]);
  return [...out];
}

export function extractHeadings(content: string): string[] {
  const out: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const m = /^(#{1,6})\s+(.*)/.exec(line);
    if (m) out.push(m[2].trim());
  }
  return out;
}

export function titleFromContent(path: string, content: string): string {
  const h = content.match(/^#\s+(.+)$/m);
  if (h) return h[1].trim();
  const name = path.split(/[/\\]/).pop() || path;
  return name.replace(/\.(md|canvas|txt)$/i, '');
}

export function renderMarkdown(content: string, noteExists: (name: string) => boolean): string {
  // convert wikilinks to clickable spans/anchors before markdown parsing
  const withLinks = content.replace(/\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g, (_all, target, _hash, alias) => {
    const name = String(target).trim();
    const label = String(alias || target).trim();
    const exists = noteExists(name);
    const cls = exists ? 'wikilink' : 'wikilink missing';
    return `<a href="#" data-wikilink="${encodeURIComponent(name)}" class="${cls}">${escapeHtml(label)}</a>`;
  });
  // tags to spans
  const withTags = withLinks.replace(/(^|[\s(])#([A-Za-z0-9_\-/]+)/g, (all, pre, tag) => {
    // avoid inside html attrs by simple heuristic
    if (pre === '=') return all;
    return `${pre}<span class="tag" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</span>`;
  });
  const raw = marked.parse(withTags, { async: false }) as string;
  return DOMPurify.sanitize(raw, { ADD_ATTR: ['data-wikilink', 'data-tag', 'class'] });
}
