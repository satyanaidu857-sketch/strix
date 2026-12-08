import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import strixLogo from './assets/strix-logo.png';
import { api, baseName, fileName, isCanvas, isImage, isMarkdown, joinPath, parentDir } from './lib/api';
import { loadSettings, saveSettings, defaultSettings } from './lib/store';
import { renderMarkdown, extractHeadings, extractTags } from './lib/markdown';
import { buildBacklinks, buildIndex, flattenFiles, resolveWikiLink, allTags } from './lib/indexer';
import type { AppSettings, CanvasData, FileEntry, SearchHit, Tab, TabKind } from './lib/types';

type SideTab = 'files' | 'search' | 'tags' | 'bookmarks' | 'plugins';

function uid() { return Math.random().toString(36).slice(2, 10); }
function nowIsoDate() { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; }
function normalizeName(s: string) { return s.replace(/\.md$/i, '').trim(); }

const EMPTY_CANVAS: CanvasData = { nodes: [], edges: [] };

function FileTree({ entries, activePath, onOpen, onToggle, expanded, level = 0 }: {
  entries: FileEntry[]; activePath: string | null; onOpen: (e: FileEntry) => void; onToggle: (p: string) => void; expanded: Record<string, boolean>; level?: number;
}) {
  return <div>
    {entries.map(e => {
      const isOpen = !!expanded[e.path];
      return <div key={e.path}>
        <div className={`tree-item ${activePath === e.path ? 'active' : ''}`} style={{ paddingLeft: 8 + level * 14 }} onClick={() => e.is_dir ? onToggle(e.path) : onOpen(e)} title={e.path}>
          <span className="tree-icon">{e.is_dir ? (isOpen ? '▾' : '▸') : (isCanvas(e.path) ? '◇' : isImage(e.path) ? '🖼' : '📄')}</span>
          <span className="name">{e.name}</span>
        </div>
        {e.is_dir && isOpen && e.children && <FileTree entries={e.children} activePath={activePath} onOpen={onOpen} onToggle={onToggle} expanded={expanded} level={level + 1} />}
      </div>;
    })}
  </div>;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [vaultPath, setVaultPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [contents, setContents] = useState<Record<string, string>>({});
  const [savedContents, setSavedContents] = useState<Record<string, string>>({});
  const [sideTab, setSideTab] = useState<SideTab>('files');
  const [query, setQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [status, setStatus] = useState('Ready.');
  const [statusKind, setStatusKind] = useState<'ok' | 'error' | ''>('');
  const [showPalette, setShowPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const saveTimer = useRef<number | null>(null);
  const [canvasData, setCanvasData] = useState<Record<string, CanvasData>>({});
  const [plugins, setPlugins] = useState<{name:string; path:string; enabled:boolean; manifest?:any; error?:string}[]>([]);
  const [collabText, setCollabText] = useState('');
  const [collabLog, setCollabLog] = useState<string[]>([]);
  const [syncLog, setSyncLog] = useState<string[]>([]);
  const [publishLog, setPublishLog] = useState<string[]>([]);

  const files = useMemo(() => flattenFiles(entries), [entries]);
  const mdFiles = useMemo(() => files.filter(f => isMarkdown(f.path)), [files]);
  const index = useMemo(() => buildIndex(files, contents), [files, contents]);
  const backlinks = useMemo(() => buildBacklinks(index), [index]);
  const tags = useMemo(() => allTags(index), [index]);
  const activeTab = tabs.find(t => t.id === activeTabId) || null;
  const activePath = activeTab?.path || null;
  const activeContent = activePath ? (contents[activePath] ?? '') : '';
  const activeSaved = activePath ? (savedContents[activePath] ?? '') : '';
  const isDirty = !!activePath && activeContent !== activeSaved;
  const noteExists = useCallback((name: string) => !!resolveWikiLink(name, index), [index]);
  const rendered = useMemo(() => renderMarkdown(activeContent, noteExists), [activeContent, noteExists]);

  const logStatus = (msg: string, kind: 'ok' | 'error' | '' = '') => { setStatus(msg); setStatusKind(kind); };

  const persistSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  }, []);

  useEffect(() => { (async () => {
    const s = await loadSettings();
    setSettings(s);
    try { const b = localStorage.getItem('strix-bookmarks'); if (b) setBookmarks(JSON.parse(b)); } catch {}
    if (s.vaultPath) {
      setVaultPath(s.vaultPath);
      await refreshVault(s.vaultPath);
    }
  })(); }, []);

  useEffect(() => { document.documentElement.setAttribute('data-theme', settings.theme); }, [settings.theme]);
  useEffect(() => { try { localStorage.setItem('strix-bookmarks', JSON.stringify(bookmarks)); } catch {} }, [bookmarks]);

  async function refreshVault(path = vaultPath) {
    if (!path) return;
    try {
      const list = await api.listVault(path);
      setEntries(list);
      // preload markdown contents for indexing (small vaults; ok for prototype)
      const flat = flattenFiles(list).filter(f => isMarkdown(f.path)).slice(0, 400);
      const next: Record<string,string> = { ...contents };
      for (const f of flat) {
        if (next[f.path] === undefined) {
          try { next[f.path] = await api.readNote(f.path); } catch {}
        }
      }
      setContents(next);
      setSavedContents(prev => {
        const copy = { ...prev };
        for (const f of flat) if (copy[f.path] === undefined && next[f.path] !== undefined) copy[f.path] = next[f.path];
        return copy;
      });
      logStatus(`Loaded vault: ${path}`, 'ok');
    } catch (e: any) {
      logStatus(`Failed to load vault: ${e?.toString?.() || e}`, 'error');
    }
  }

  async function chooseVault() {
    try {
      const picked = await api.pickVault();
      if (!picked) return;
      setVaultPath(picked);
      const next = { ...settings, vaultPath: picked };
      await persistSettings(next);
      setTabs([]); setActiveTabId(null); setContents({}); setSavedContents({}); setExpanded({});
      await refreshVault(picked);
    } catch (e: any) {
      logStatus(`Open vault failed: ${e?.toString?.() || e}`, 'error');
    }
  }

  function openTab(kind: TabKind, title: string, path?: string) {
    const existing = tabs.find(t => t.kind === kind && (path ? t.path === path : t.title === title));
    if (existing) { setActiveTabId(existing.id); setMobileNavOpen(false); return existing; }
    const t: Tab = { id: uid(), kind, title, path };
    setTabs(prev => [...prev, t]);
    setActiveTabId(t.id);
    setMobileNavOpen(false);
    return t;
  }

  async function openFile(entry: FileEntry) {
    if (entry.is_dir) return;
    setMobileNavOpen(false);
    if (isImage(entry.path)) {
      openTab('note', entry.name, entry.path);
      // images are shown via a simple placeholder message in editor; preview handled in main view
      return;
    }
    if (isCanvas(entry.path)) {
      openTab('canvas', entry.name, entry.path);
      if (canvasData[entry.path] === undefined) {
        try {
          const raw = await api.readNote(entry.path);
          setCanvasData(prev => ({ ...prev, [entry.path]: raw.trim() ? JSON.parse(raw) : { ...EMPTY_CANVAS } }));
          setContents(prev => ({ ...prev, [entry.path]: raw }));
          setSavedContents(prev => ({ ...prev, [entry.path]: raw }));
        } catch {
          setCanvasData(prev => ({ ...prev, [entry.path]: { ...EMPTY_CANVAS, nodes: [], edges: [] } }));
        }
      }
      return;
    }
    openTab('note', baseName(entry.path), entry.path);
    if (contents[entry.path] === undefined) {
      try {
        const raw = await api.readNote(entry.path);
        setContents(prev => ({ ...prev, [entry.path]: raw }));
        setSavedContents(prev => ({ ...prev, [entry.path]: raw }));
      } catch (e: any) { logStatus(`Open failed: ${e}`, 'error'); }
    }
  }

  async function openByPath(path: string) {
    const e = files.find(f => f.path === path);
    if (e) return openFile(e);
    // maybe not loaded
    if (isMarkdown(path) || isCanvas(path)) {
      const fake: FileEntry = { name: fileName(path), path, is_dir: false };
      return openFile(fake);
    }
  }

  async function openWikiLink(name: string) {
    const target = resolveWikiLink(name, index);
    if (target) return openByPath(target.path);
    if (!vaultPath) return;
    const newPath = joinPath(vaultPath, `${normalizeName(name)}.md`);
    try {
      if (!(await api.pathExists(newPath))) {
        await api.createNote(newPath, `# ${normalizeName(name)}\n\n`);
      }
      await refreshVault();
      await openByPath(newPath);
      logStatus(`Created note: ${normalizeName(name)}`, 'ok');
    } catch (e: any) { logStatus(`Could not create linked note: ${e}`, 'error'); }
  }

  function updateActiveContent(next: string) {
    if (!activePath) return;
    setContents(prev => ({ ...prev, [activePath]: next }));
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void saveFile(activePath, next); }, settings.autoSaveMs);
  }

  async function saveFile(path: string, content?: string) {
    const c = content ?? contents[path] ?? '';
    try {
      await api.writeNote(path, c);
      setSavedContents(prev => ({ ...prev, [path]: c }));
      logStatus(`Saved ${fileName(path)}`, 'ok');
      // refresh index info by ensuring content state is current
    } catch (e: any) { logStatus(`Save failed: ${e}`, 'error'); }
  }

  async function createNewNote() {
    if (!vaultPath) return;
    const name = prompt('New note name (without .md):', 'Untitled');
    if (!name) return;
    const path = joinPath(vaultPath, `${name.trim()}.md`);
    try {
      await api.createNote(path, `# ${name.trim()}\n\n`);
      await refreshVault();
      await openByPath(path);
    } catch (e: any) { logStatus(`Create note failed: ${e}`, 'error'); }
  }

  async function createNewFolder() {
    if (!vaultPath) return;
    const name = prompt('New folder name:');
    if (!name) return;
    try { await api.createFolder(joinPath(vaultPath, name.trim())); await refreshVault(); }
    catch (e: any) { logStatus(`Create folder failed: ${e}`, 'error'); }
  }

  async function createNewCanvas() {
    if (!vaultPath) return;
    const name = prompt('New canvas name (without .canvas):', 'Untitled Canvas');
    if (!name) return;
    const path = joinPath(vaultPath, `${name.trim()}.canvas`);
    const data = { nodes: [{ id: uid(), type: 'text', x: 60, y: 60, width: 260, height: 140, text: 'New card' }], edges: [] };
    try {
      await api.createNote(path, JSON.stringify(data, null, 2));
      await refreshVault();
      await openByPath(path);
    } catch (e: any) { logStatus(`Create canvas failed: ${e}`, 'error'); }
  }

  async function deleteActive() {
    if (!activePath) return;
    if (!confirm(`Delete "${fileName(activePath)}"?`)) return;
    try {
      await api.deletePath(activePath);
      setTabs(prev => prev.filter(t => t.path !== activePath));
      setActiveTabId(prev => {
        const remaining = tabs.filter(t => t.path !== activePath);
        return prev && tabs.find(t=>t.id===prev)?.path === activePath ? (remaining[remaining.length-1]?.id ?? null) : prev;
      });
      await refreshVault();
      logStatus('Deleted.', 'ok');
    } catch (e: any) { logStatus(`Delete failed: ${e}`, 'error'); }
  }

  async function renameActive() {
    if (!activePath) return;
    const current = fileName(activePath);
    const nextName = prompt('Rename to:', current);
    if (!nextName || nextName === current) return;
    const nextPath = joinPath(parentDir(activePath), nextName);
    try {
      await api.renamePath(activePath, nextPath);
      setTabs(prev => prev.map(t => t.path === activePath ? { ...t, path: nextPath, title: baseName(nextPath) } : t));
      setContents(prev => { const c = { ...prev }; if (c[activePath] !== undefined) { c[nextPath] = c[activePath]; delete c[activePath]; } return c; });
      setSavedContents(prev => { const c = { ...prev }; if (c[activePath] !== undefined) { c[nextPath] = c[activePath]; delete c[activePath]; } return c; });
      await refreshVault();
      await openByPath(nextPath);
    } catch (e: any) { logStatus(`Rename failed: ${e}`, 'error'); }
  }

  async function doSearch(q: string) {
    setQuery(q);
    if (!vaultPath || !q.trim()) { setSearchHits([]); return; }
    try { setSearchHits(await api.searchVault(vaultPath, q)); }
    catch (e: any) { logStatus(`Search failed: ${e}`, 'error'); }
  }

  function closeTab(id: string) {
    const t = tabs.find(x => x.id === id);
    if (t?.path && contents[t.path] !== savedContents[t.path]) {
      // autosave before close
      void saveFile(t.path, contents[t.path]);
    }
    const next = tabs.filter(t => t.id !== id);
    setTabs(next);
    if (activeTabId === id) setActiveTabId(next[next.length - 1]?.id ?? null);
  }

  function toggleBookmark(path: string) {
    setBookmarks(prev => prev.includes(path) ? prev.filter(p => p !== path) : [...prev, path]);
  }

  async function openDailyNote() {
    if (!vaultPath) return;
    const folder = joinPath(vaultPath, settings.dailyNotesFolder);
    await api.createFolder(folder);
    const name = `${nowIsoDate()}.md`;
    const path = joinPath(folder, name);
    if (!(await api.pathExists(path))) {
      await api.createNote(path, `# ${nowIsoDate()}\n\n## Tasks\n- [ ] \n\n## Notes\n\n`);
    }
    await refreshVault();
    await openByPath(path);
  }

  async function insertTemplate() {
    if (!vaultPath || !activePath) return;
    const folder = joinPath(vaultPath, settings.templatesFolder);
    await api.createFolder(folder);
    const list = await api.listVault(folder);
    const tpls = flattenFiles(list).filter(f => isMarkdown(f.path));
    if (tpls.length === 0) {
      const sample = joinPath(folder, 'Note Template.md');
      await api.createNote(sample, `# {{title}}\n\nCreated: ${new Date().toLocaleString()}\n\n## Notes\n\n`);
      await refreshVault();
      logStatus('No templates found. Created a sample template in Templates/. Try again.', 'ok');
      return;
    }
    const choice = prompt('Template name:\n' + tpls.map(t => baseName(t.path)).join('\n'));
    if (!choice) return;
    const tpl = tpls.find(t => baseName(t.path).toLowerCase() === choice.toLowerCase());
    if (!tpl) { logStatus('Template not found.', 'error'); return; }
    const tplContent = await api.readNote(tpl.path);
    const merged = tplContent.replace(/\{\{title\}\}/g, baseName(activePath)).replace(/\{\{date\}\}/g, nowIsoDate());
    updateActiveContent(activeContent + (activeContent.endsWith('\n') ? '' : '\n') + merged);
  }

  async function ensureWelcome(vp: string) {
    const welcome = joinPath(vp, 'Welcome to STRIX.md');
    if (!(await api.pathExists(welcome))) {
      await api.createNote(welcome, `# Welcome to STRIX\n\nSTRIX is your local-first desktop knowledge base.\n\n## Try this\n- Create a note and link it like [[Second Note]]\n- Add tags like #ideas #strix\n- Use the command palette (Ctrl/Cmd+P)\n- Open Graph view, Canvas, Sync, Publish, and Plugins from the top bar\n\n## Features in this build\n- Vault file tree (Markdown/canvas)\n- Wiki links + backlinks\n- Tags + search\n- Graph view\n- Canvas editor (.canvas)\n- Daily notes + templates\n- Plugin loader (local JS plugins)\n- Sync/Publish/Collaboration panels (self-hosted prototypes)\n`);
    }
  }

  // palette commands
  const commands = useMemo(() => {
    const base = [
      { name: 'Open Vault', hint: 'Choose a local folder', run: chooseVault },
      { name: 'New Note', hint: 'Create markdown note', run: createNewNote },
      { name: 'New Folder', hint: 'Create folder', run: createNewFolder },
      { name: 'New Canvas', hint: 'Create .canvas file', run: createNewCanvas },
      { name: 'Save Note', hint: 'Save active file', run: () => activePath && saveFile(activePath) },
      { name: 'Rename Current', hint: 'Rename active file', run: renameActive },
      { name: 'Delete Current', hint: 'Delete active file', run: deleteActive },
      { name: 'Daily Note', hint: 'Open/create today note', run: openDailyNote },
      { name: 'Insert Template', hint: 'Insert into current note', run: insertTemplate },
      { name: 'Toggle Preview', hint: 'Show/hide markdown preview', run: () => persistSettings({ ...settings, showPreview: !settings.showPreview }) },
      { name: 'Toggle Theme', hint: 'Dark/light', run: () => persistSettings({ ...settings, theme: settings.theme === 'dark' ? 'light' : 'dark' }) },
      { name: 'Open Graph', hint: 'Knowledge graph view', run: () => openTab('graph', 'Graph') },
      { name: 'Open Canvas', hint: 'Open/create canvas view', run: () => activePath && isCanvas(activePath) ? openByPath(activePath) : openTab('canvas', 'Canvas', activePath && isCanvas(activePath) ? activePath : undefined) },
      { name: 'Open Sync', hint: 'Sync panel', run: () => openTab('sync', 'Sync') },
      { name: 'Open Publish', hint: 'Publish/export panel', run: () => openTab('publish', 'Publish') },
      { name: 'Open Collaboration', hint: 'Real-time collab panel', run: () => openTab('collab', 'Collaboration') },
      { name: 'Open Plugins', hint: 'Plugin manager', run: () => openTab('plugins', 'Plugins') },
      { name: 'Open Settings', hint: 'App settings', run: () => openTab('settings', 'Settings') },
      { name: 'Refresh Vault', hint: 'Reload files', run: () => refreshVault() },
    ];
    const noteCmds = mdFiles.slice(0, 200).map(f => ({ name: `Open: ${baseName(f.path)}`, hint: f.path.replace(vaultPath || '', ''), run: () => openByPath(f.path) }));
    return [...base, ...noteCmds];
  }, [mdFiles, activePath, settings, vaultPath, contents, savedContents, tabs]);

  const filteredCommands = useMemo(() => {
    const q = paletteQuery.toLowerCase().trim();
    if (!q) return commands.slice(0, 30);
    return commands.filter(c => c.name.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)).slice(0, 40);
  }, [commands, paletteQuery]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); setPaletteQuery(''); setShowPalette(v => !v); }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (activePath) void saveFile(activePath); }
      if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); void chooseVault(); }
      if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); void createNewNote(); }
      if (e.key === 'Escape') setShowPalette(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePath, contents, vaultPath, settings]);

  // when vault selected first time, create welcome note
  useEffect(() => { (async () => {
    if (!vaultPath) return;
    try { await ensureWelcome(vaultPath); await refreshVault(vaultPath); } catch {}
  })(); }, [vaultPath]);

  // search on side tab
  useEffect(() => { if (sideTab === 'search') void doSearch(query); }, [sideTab]);

  function onPreviewClick(e: React.MouseEvent) {
    const a = (e.target as HTMLElement).closest('a[data-wikilink]') as HTMLElement | null;
    if (a) {
      e.preventDefault();
      const name = decodeURIComponent(a.getAttribute('data-wikilink') || '');
      if (name) void openWikiLink(name);
      return;
    }
    const tag = (e.target as HTMLElement).closest('[data-tag]') as HTMLElement | null;
    if (tag) {
      const t = tag.getAttribute('data-tag');
      if (t) { setSideTab('search'); setQuery(`#${t}`); void doSearch(`#${t}`); }
    }
  }

  // Graph data
  const graph = useMemo(() => {
    const nodes = index.map((n, i) => ({ id: n.path, label: n.name, x: 120 + (i % 10) * 110, y: 80 + Math.floor(i / 10) * 90 }));
    const byLower = new Map(index.map(n => [n.name.toLowerCase(), n.path]));
    const edges: { from: string; to: string }[] = [];
    for (const n of index) for (const l of n.links) { const to = byLower.get(l.toLowerCase()); if (to) edges.push({ from: n.path, to }); }
    // simple circle layout
    const cx = 520, cy = 340, r = Math.max(140, Math.min(320, nodes.length * 18));
    nodes.forEach((n, i) => { const a = (i / Math.max(1, nodes.length)) * Math.PI * 2; n.x = cx + Math.cos(a) * r; n.y = cy + Math.sin(a) * r; });
    return { nodes, edges };
  }, [index]);

  // Canvas helpers
  function getCanvas(path: string): CanvasData { return canvasData[path] || EMPTY_CANVAS; }
  function updateCanvas(path: string, next: CanvasData) {
    setCanvasData(prev => ({ ...prev, [path]: next }));
    const raw = JSON.stringify(next, null, 2);
    setContents(prev => ({ ...prev, [path]: raw }));
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void saveFile(path, raw); }, settings.autoSaveMs);
  }
  function addCanvasNode(path: string, type: 'text' | 'file') {
    const c = getCanvas(path);
    const node: any = { id: uid(), type, x: 80 + c.nodes.length * 30, y: 80 + c.nodes.length * 20, width: 260, height: 140 };
    if (type === 'text') node.text = 'New card'; else node.file = mdFiles[0]?.path || '';
    updateCanvas(path, { ...c, nodes: [...c.nodes, node] });
  }
  function updateCanvasNode(path: string, id: string, patch: any) {
    const c = getCanvas(path);
    updateCanvas(path, { ...c, nodes: c.nodes.map(n => n.id === id ? { ...n, ...patch } : n) });
  }
  function removeCanvasNode(path: string, id: string) {
    const c = getCanvas(path);
    updateCanvas(path, { ...c, nodes: c.nodes.filter(n => n.id !== id), edges: c.edges.filter(e => e.fromNode !== id && e.toNode !== id) });
  }
  function addCanvasEdge(path: string) {
    const c = getCanvas(path);
    if (c.nodes.length < 2) return;
    const fromNode = c.nodes[c.nodes.length - 2].id;
    const toNode = c.nodes[c.nodes.length - 1].id;
    updateCanvas(path, { ...c, edges: [...c.edges, { id: uid(), fromNode, toNode, label: '' }] });
  }

  // Plugins
  async function loadPlugins() {
    if (!vaultPath) return;
    const dir = joinPath(vaultPath, '.strix', 'plugins');
    try {
      await api.createFolder(dir);
      const list = await api.listVault(dir);
      const folders = list.filter(e => e.is_dir);
      const loaded: any[] = [];
      for (const f of folders) {
        const manifestPath = joinPath(f.path, 'manifest.json');
        let manifest: any = undefined;
        try { if (await api.pathExists(manifestPath)) manifest = JSON.parse(await api.readNote(manifestPath)); } catch {}
        const enabled = manifest?.enabled !== false;
        loaded.push({ name: manifest?.name || f.name, path: f.path, enabled, manifest });
      }
      setPlugins(loaded);
      // run enabled plugins (simple hook)
      for (const p of loaded) {
        if (!p.enabled || !p.manifest?.entry) continue;
        try {
          const entryPath = joinPath(p.path, p.manifest.entry);
          if (!(await api.pathExists(entryPath))) continue;
          const code = await api.readNote(entryPath);
          const apiObj = {
            appName: 'STRIX',
            getActiveNote: () => activePath ? { path: activePath, content: contents[activePath] || '' } : null,
            listNotes: () => mdFiles.map(f => ({ path: f.path, name: baseName(f.path) })),
            notify: (msg: string) => logStatus(`[Plugin ${p.name}] ${msg}`, 'ok'),
          };
          // sandbox-lite: execute with limited globals
          const fn = new Function('strix', `"use strict";\n${code}\n; return (typeof activate==='function') ? activate(strix) : null;`);
          await fn(apiObj);
        } catch (e: any) {
          setPlugins(prev => prev.map(x => x.path === p.path ? { ...x, error: String(e) } : x));
        }
      }
      logStatus(`Loaded ${loaded.length} plugin(s).`, 'ok');
    } catch (e: any) { logStatus(`Plugin load failed: ${e}`, 'error'); }
  }

  async function scaffoldPlugin() {
    if (!vaultPath) return;
    const name = prompt('Plugin id/name (folder):', 'sample-plugin');
    if (!name) return;
    const dir = joinPath(vaultPath, '.strix', 'plugins', name.trim());
    await api.createFolder(dir);
    await api.createNote(joinPath(dir, 'manifest.json'), JSON.stringify({ id: name.trim(), name: name.trim(), version: '0.1.0', description: 'Sample STRIX plugin', entry: 'main.js', enabled: true }, null, 2));
    await api.createNote(joinPath(dir, 'main.js'), `function activate(strix) {\n  strix.notify('Sample plugin activated. Notes: ' + strix.listNotes().length);\n}\n`);
    await refreshVault();
    await loadPlugins();
  }

  // Sync (self-hosted prototype: export/import vault snapshot via HTTP endpoint)
  async function runSyncPush() {
    if (!vaultPath) return;
    setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Starting push sync...`, ...l]);
    try {
      const payload: any = { vault: baseName(vaultPath), files: [] };
      for (const f of mdFiles.concat(files.filter(x=>isCanvas(x.path)))) {
        try { payload.files.push({ path: f.path.replace(vaultPath + '\\', '').replace(vaultPath + '/', ''), content: await api.readNote(f.path) }); } catch {}
      }
      const res = await fetch(settings.syncServerUrl.replace(/\/$/, '') + '/sync/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Push response: ${res.status}`, ...l]);
    } catch (e: any) { setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Push failed: ${e}`, ...l]); }
  }
  async function runSyncPull() {
    if (!vaultPath) return;
    setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Starting pull sync...`, ...l]);
    try {
      const res = await fetch(settings.syncServerUrl.replace(/\/$/, '') + '/sync/pull?vault=' + encodeURIComponent(baseName(vaultPath)));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      for (const f of (data.files || [])) {
        const abs = joinPath(vaultPath, f.path);
        await api.createFolder(parentDir(abs));
        await api.writeNote(abs, f.content ?? '');
      }
      await refreshVault();
      setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Pull applied ${data.files?.length || 0} file(s).`, ...l]);
    } catch (e: any) { setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Pull failed: ${e}`, ...l]); }
  }

  // Publish (static HTML export)
  async function runPublish() {
    if (!vaultPath) return;
    setPublishLog(l => [`[${new Date().toLocaleTimeString()}] Publishing...`, ...l]);
    try {
      const outDir = joinPath(vaultPath, settings.publishDir || 'publish');
      await api.createFolder(outDir);
      const notes = mdFiles;
      const indexHtml = `<!doctype html><html><head><meta charset="utf-8"><title>STRIX Publish</title>
      <style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 16px;line-height:1.6}a{color:#4f6bed}li{margin:6px 0}.muted{color:#666}</style></head>
      <body><h1>STRIX Publish</h1><p class="muted">Exported from ${escapeHtmlLocal(vaultPath)}</p><ul>${notes.map(n=>`<li><a href="${encodeURIComponent(baseName(n.path))}.html">${escapeHtmlLocal(baseName(n.path))}</a></li>`).join('')}</ul></body></html>`;
      await api.writeNote(joinPath(outDir, 'index.html'), indexHtml);
      for (const n of notes) {
        const raw = await api.readNote(n.path);
        const body = renderMarkdown(raw, (name) => !!resolveWikiLink(name, index));
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtmlLocal(baseName(n.path))}</title>
        <style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 16px;line-height:1.7}a{color:#4f6bed}pre{background:#f5f5f5;padding:12px;border-radius:8px;overflow:auto}code{background:#f2f2f2;padding:1px 4px;border-radius:4px}.wikilink.missing{color:#b26a00}</style></head>
        <body><p><a href="index.html">← Index</a></p>${body}</body></html>`;
        await api.writeNote(joinPath(outDir, `${baseName(n.path)}.html`), html);
      }
      setPublishLog(l => [`[${new Date().toLocaleTimeString()}] Exported ${notes.length} notes to ${outDir}`, ...l]);
      logStatus(`Published ${notes.length} notes to ${outDir}`, 'ok');
    } catch (e: any) { setPublishLog(l => [`[${new Date().toLocaleTimeString()}] Publish failed: ${e}`, ...l]); }
  }

  function escapeHtmlLocal(s: string) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  // Collaboration (prototype WebSocket client)
  const collabWs = useRef<WebSocket | null>(null);
  function collabConnect() {
    try {
      collabWs.current?.close();
      const ws = new WebSocket(settings.collabServerUrl);
      collabWs.current = ws;
      ws.onopen = () => setCollabLog(l => [`Connected to ${settings.collabServerUrl}`, ...l]);
      ws.onmessage = (ev) => {
        setCollabLog(l => [`Remote: ${String(ev.data).slice(0, 120)}`, ...l]);
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'content' && typeof msg.content === 'string') {
            setCollabText(msg.content);
            if (activePath && msg.path === activePath) setContents(prev => ({ ...prev, [activePath]: msg.content }));
          }
        } catch {
          setCollabText(String(ev.data));
        }
      };
      ws.onclose = () => setCollabLog(l => [`Disconnected.`, ...l]);
      ws.onerror = () => setCollabLog(l => [`WebSocket error.`, ...l]);
    } catch (e: any) { setCollabLog(l => [`Connect failed: ${e}`, ...l]); }
  }
  function collabSend() {
    const ws = collabWs.current;
    if (!ws || ws.readyState !== 1) { setCollabLog(l => ['Not connected.', ...l]); return; }
    const payload = JSON.stringify({ type: 'content', path: activePath, content: collabText || activeContent });
    ws.send(payload);
    setCollabLog(l => [`Sent update (${(collabText || activeContent).length} chars).`, ...l]);
  }
  function collabPullIntoNote() {
    if (activePath && collabText) updateActiveContent(collabText);
  }

  // derived for right panel
  const activeBacklinks = activePath ? (backlinks[activePath] || []) : [];
  const outline = activeContent ? extractHeadings(activeContent) : [];
  const activeTags = activeContent ? extractTags(activeContent) : [];

  const mainView = () => {
    if (!activeTab) return (
      <div className="empty-state">
        <div className="box">
          <img src={strixLogo} alt="STRIX" className="empty-logo" />
          <h2>STRIX</h2>
          <p>Your local-first knowledge workspace. Open a vault to capture notes, connect ideas with <code>[[wikilinks]]</code>, and work across graph, canvas, sync, publish, and collaboration tools.</p>
          <div className="empty-actions">
            <button className="primary" onClick={chooseVault}>Open Vault</button>
            <button onClick={createNewNote}>Create Note</button>
            <button className="ghost" onClick={() => openTab('settings', 'Settings')}>Settings</button>
          </div>
          {vaultPath && <p className="small muted" style={{marginTop:18}}>Last vault: {vaultPath}</p>}
        </div>
      </div>
    );

    if (activeTab.kind === 'settings') return (
      <div className="settings">
        <h2>Settings</h2>
        <div className="settings-grid">
          <label>Theme</label>
          <select value={settings.theme} onChange={e => persistSettings({ ...settings, theme: e.target.value as any })}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
          <label>Vault path</label>
          <div className="row"><input value={settings.vaultPath || ''} readOnly style={{flex:1}} /><button onClick={chooseVault}>Choose...</button></div>
          <label>Daily notes folder</label>
          <input value={settings.dailyNotesFolder} onChange={e => persistSettings({ ...settings, dailyNotesFolder: e.target.value })} />
          <label>Templates folder</label>
          <input value={settings.templatesFolder} onChange={e => persistSettings({ ...settings, templatesFolder: e.target.value })} />
          <label>Auto-save (ms)</label>
          <input type="number" value={settings.autoSaveMs} onChange={e => persistSettings({ ...settings, autoSaveMs: Number(e.target.value) || 800 })} />
          <label>Sync server URL</label>
          <input value={settings.syncServerUrl} onChange={e => persistSettings({ ...settings, syncServerUrl: e.target.value })} />
          <label>Collab server URL</label>
          <input value={settings.collabServerUrl} onChange={e => persistSettings({ ...settings, collabServerUrl: e.target.value })} />
          <label>Publish folder (inside vault)</label>
          <input value={settings.publishDir} onChange={e => persistSettings({ ...settings, publishDir: e.target.value })} />
        </div>
        <div className="section">
          <h3>About STRIX</h3>
          <div className="help">
            STRIX is a local-first desktop notes app built with Tauri + React. It supports Markdown notes, wikilinks/backlinks, tags, search, graph view, canvas files, daily notes/templates, a local plugin loader, and prototype sync/publish/collaboration panels.
            <br /><br />
            <strong>Scope notes:</strong> Sync/Collaboration are self-hosted prototypes (bring your own local server endpoints). Publish exports a static site to a folder inside your vault. The plugin API is a simple STRIX API (not Obsidian plugin-compatible). Mobile support is scaffolded via Tauri mobile config but requires platform SDKs to build.
          </div>
        </div>
      </div>
    );

    if (activeTab.kind === 'graph') return (
      <div className="graph-wrap">
        <div className="graph-legend">Graph view: {graph.nodes.length} notes, {graph.edges.length} links. Click a node to open.</div>
        <svg viewBox="0 0 1100 700" preserveAspectRatio="xMidYMid meet">
          {graph.edges.map((e, i) => {
            const a = graph.nodes.find(n => n.id === e.from); const b = graph.nodes.find(n => n.id === e.to);
            if (!a || !b) return null;
            return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(124,140,255,0.35)" strokeWidth="1.5" />;
          })}
          {graph.nodes.map(n => (
            <g key={n.id} onClick={() => openByPath(n.id)} style={{ cursor: 'pointer' }}>
              <circle cx={n.x} cy={n.y} r={18} fill={activePath===n.id? '#7c8cff':'#2f3b4a'} stroke="#9aa6ff" strokeWidth={activePath===n.id?2:1} />
              <text x={n.x} y={n.y + 32} textAnchor="middle" fontSize="10" fill="#c9d3df">{n.label.slice(0, 18)}</text>
            </g>
          ))}
        </svg>
      </div>
    );

    if (activeTab.kind === 'canvas') {
      const path = activeTab.path;
      if (!path) return <div className="empty-state"><div className="box"><h2>Canvas</h2><p>Create or open a <code>.canvas</code> file from the file tree.</p><button className="primary" onClick={createNewCanvas}>New Canvas</button></div></div>;
      const c = getCanvas(path);
      const nodePos = new Map(c.nodes.map(n => [n.id, n]));
      return <div style={{display:'flex', flexDirection:'column', minHeight:0, flex:1}}>
        <div className="canvas-toolbar">
          <span className="muted small">{path}</span>
          <span className="spacer" />
          <button className="small" onClick={() => addCanvasNode(path, 'text')}>+ Text Card</button>
          <button className="small" onClick={() => addCanvasNode(path, 'file')}>+ Note Card</button>
          <button className="small" onClick={() => addCanvasEdge(path)}>+ Connect Last Two</button>
          <button className="small" onClick={() => saveFile(path, JSON.stringify(c, null, 2))}>Save</button>
        </div>
        <div className="canvas-wrap">
          <div className="canvas-inner">
            <svg className="canvas-svg">
              {c.edges.map(e => {
                const a = nodePos.get(e.fromNode); const b = nodePos.get(e.toNode);
                if (!a || !b) return null;
                const x1=a.x+a.width, y1=a.y+a.height/2, x2=b.x, y2=b.y+b.height/2;
                return <g key={e.id}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7c8cff" strokeWidth="2" /><circle cx={x2} cy={y2} r="3" fill="#7c8cff" /></g>;
              })}
            </svg>
            {c.nodes.map(n => (
              <div key={n.id} className="canvas-node" style={{ left: n.x, top: n.y, width: n.width, height: n.height }}>
                <div className="node-title" style={{display:'flex', justifyContent:'space-between', gap:8}}>
                  <span>{n.type === 'file' ? 'Note' : 'Text'}</span>
                  <span style={{cursor:'pointer'}} onClick={() => removeCanvasNode(path, n.id)}>✕</span>
                </div>
                {n.type === 'text' ? (
                  <textarea value={n.text || ''} onChange={e => updateCanvasNode(path, n.id, { text: e.target.value })} />
                ) : (
                  <div>
                    <select style={{width:'100%', marginBottom:8}} value={n.file || ''} onChange={e => updateCanvasNode(path, n.id, { file: e.target.value })}>
                      <option value="">Select note...</option>
                      {mdFiles.map(f => <option key={f.path} value={f.path}>{baseName(f.path)}</option>)}
                    </select>
                    <button className="small" onClick={() => n.file && openByPath(n.file)}>Open note</button>
                  </div>
                )}
                <div className="row" style={{marginTop:8}}>
                  <label className="small muted">x</label><input style={{width:70}} type="number" value={n.x} onChange={e=>updateCanvasNode(path,n.id,{x:Number(e.target.value)})} />
                  <label className="small muted">y</label><input style={{width:70}} type="number" value={n.y} onChange={e=>updateCanvasNode(path,n.id,{y:Number(e.target.value)})} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>;
    }

    if (activeTab.kind === 'sync') return (
      <div className="settings">
        <h2>Sync (Self-hosted prototype)</h2>
        <p className="help">This is a simple vault sync client. It expects a local/self-hosted server with <code>POST /sync/push</code> and <code>GET /sync/pull?vault=...</code>. It is not Obsidian's hosted E2EE sync service.</p>
        <div className="settings-grid">
          <label>Sync server URL</label>
          <input value={settings.syncServerUrl} onChange={e => persistSettings({ ...settings, syncServerUrl: e.target.value })} />
          <label>Vault</label>
          <input value={vaultPath || ''} readOnly />
        </div>
        <div className="row" style={{marginTop:14}}>
          <button className="primary" onClick={runSyncPush}>Push Vault</button>
          <button onClick={runSyncPull}>Pull Vault</button>
        </div>
        <div className="section"><h3>Log</h3><div className="status-line">{syncLog.join('\n') || 'No sync activity yet.'}</div></div>
      </div>
    );

    if (activeTab.kind === 'publish') return (
      <div className="settings">
        <h2>Publish (Static export)</h2>
        <p className="help">Exports Markdown notes as a static HTML site into a folder inside your vault. This is local publish/export (not a hosted Obsidian Publish service). You can serve the output folder with any static file server.</p>
        <div className="settings-grid">
          <label>Publish folder (inside vault)</label>
          <input value={settings.publishDir} onChange={e => persistSettings({ ...settings, publishDir: e.target.value })} />
          <label>Notes to export</label>
          <input value={`${mdFiles.length} markdown notes`} readOnly />
        </div>
        <div className="row" style={{marginTop:14}}>
          <button className="primary" onClick={runPublish}>Export Static Site</button>
          {vaultPath && <span className="muted small">Output: {joinPath(vaultPath, settings.publishDir || 'publish')}</span>}
        </div>
        <div className="section"><h3>Log</h3><div className="status-line">{publishLog.join('\n') || 'No publish activity yet.'}</div></div>
      </div>
    );

    if (activeTab.kind === 'collab') return (
      <div className="settings" style={{display:'flex', flexDirection:'column', minHeight:0}}>
        <h2>Real-time Collaboration (Prototype)</h2>
        <p className="help">Connects to a WebSocket server for shared note editing. Protocol: JSON messages <code>{`{type:"content", path, content}`}</code>. This is a prototype for local/self-hosted collaboration.</p>
        <div className="settings-grid">
          <label>Collab server URL</label>
          <input value={settings.collabServerUrl} onChange={e => persistSettings({ ...settings, collabServerUrl: e.target.value })} />
          <label>Active note</label>
          <input value={activePath || '(none)'} readOnly />
        </div>
        <div className="row" style={{marginTop:14}}>
          <button className="primary" onClick={collabConnect}>Connect</button>
          <button onClick={collabSend}>Send Current/Shared Text</button>
          <button onClick={() => { setCollabText(activeContent); }}>Load Active Note</button>
          <button onClick={collabPullIntoNote}>Apply Shared Text to Note</button>
        </div>
        <div className="section" style={{flex:1, minHeight:0, display:'flex', flexDirection:'column'}}>
          <h3>Shared text</h3>
          <textarea style={{minHeight:180, flex:1}} value={collabText} onChange={e=>setCollabText(e.target.value)} placeholder="Shared note content..." />
          <h3 style={{marginTop:12}}>Log</h3>
          <div className="status-line">{collabLog.join('\n') || 'Not connected.'}</div>
        </div>
      </div>
    );

    if (activeTab.kind === 'plugins') return (
      <div className="settings">
        <h2>Plugins</h2>
        <p className="help">STRIX loads local plugins from <code>&lt;vault&gt;/.strix/plugins/&lt;plugin&gt;/</code>. Each plugin has a <code>manifest.json</code> and a JS entry file exposing <code>activate(strix)</code>. This is a simple STRIX plugin API (not Obsidian-compatible).</p>
        <div className="row" style={{marginTop:8}}>
          <button className="primary" onClick={loadPlugins}>Load / Reload Plugins</button>
          <button onClick={scaffoldPlugin}>Create Sample Plugin</button>
        </div>
        <div className="section">
          <h3>Installed plugins</h3>
          {plugins.length === 0 ? <div className="muted">No plugins found in this vault.</div> : (
            <div style={{display:'flex', flexDirection:'column', gap:10}}>
              {plugins.map(p => (
                <div key={p.path} style={{padding:'14px 16px', border:'1px solid var(--border)', borderRadius:10, background:'var(--bg-elev)'}}>
                  <div style={{display:'flex', justifyContent:'space-between', gap:10, alignItems:'center'}}>
                    <strong>{p.name}</strong>
                    <span className={`pill ${p.enabled ? 'ok' : ''}`}>{p.manifest?.version || 'v0.0.0'} · {p.enabled ? 'enabled' : 'disabled'}</span>
                  </div>
                  <div className="small muted" style={{marginTop:6}}>{p.manifest?.description || p.path}</div>
                  {p.error && <div className="status-line error" style={{marginTop:10}}>Error: {p.error}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="section">
          <h3>Plugin API (prototype)</h3>
          <div className="help"><code>strix.notify(msg)</code>, <code>strix.listNotes()</code>, <code>strix.getActiveNote()</code>. Plugins run in a lightweight sandbox (Function wrapper) and should be trusted local code only.</div>
        </div>
      </div>
    );

    // note editor / image view
    const activeIsImage = !!activePath && isImage(activePath);
    return (
      <div className="editor-area">
        <div className="editor-toolbar">
          <span className="path" title={activePath || ''}>{activePath || 'No file'}</span>
          {activePath && !activeIsImage && <span className={`pill ${isDirty ? 'warn' : 'ok'}`}>{isDirty ? 'Unsaved' : 'Saved'}</span>}
          <span className="spacer" />
          {activePath && <button className="small" onClick={() => toggleBookmark(activePath)}>{bookmarks.includes(activePath) ? '★ Bookmarked' : '☆ Bookmark'}</button>}
          {!activeIsImage && <button className="small" onClick={() => persistSettings({ ...settings, showPreview: !settings.showPreview })}>{settings.showPreview ? 'Hide Preview' : 'Show Preview'}</button>}
          {!activeIsImage && <button className="small" onClick={() => activePath && saveFile(activePath)}>Save</button>}
          <button className="small" onClick={renameActive}>Rename</button>
          <button className="small danger" onClick={deleteActive}>Delete</button>
        </div>
        {activeIsImage ? (
          <div className="preview-pane" style={{flex:1}}>
            <div className="muted small" style={{marginBottom:10}}>Image file: {activePath}</div>
            <div className="help">This build stores images in the vault. For full inline image embedding, place images in the vault and reference them in Markdown. (Native image preview rendering depends on Tauri asset protocol configuration.)</div>
          </div>
        ) : (
          <div className="split">
            <div className="pane editor-pane">
              <textarea value={activeContent} onChange={e => updateActiveContent(e.target.value)} placeholder="Start writing Markdown..." spellCheck={false} />
            </div>
            {settings.showPreview && (
              <div className="pane preview-pane" onClick={onPreviewClick}>
                {activeContent ? <div dangerouslySetInnerHTML={{ __html: rendered }} /> : <div className="muted">Preview</div>}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="app">
      <div className="titlebar">
        <div className="brand">
          <img src={strixLogo} alt="STRIX logo" className="logo-img" />
          <span className="brand-name">STRIX</span>
          <span className="vault-name" title={vaultPath || 'No vault opened'}>{vaultPath ? fileName(vaultPath) : 'No vault opened'}</span>
        </div>
        <div className="titlebar-actions">
          <button className="small ghost mobile-only" onClick={() => setMobileNavOpen(v => !v)}>{mobileNavOpen ? 'Close' : 'Menu'}</button>
          <button className="small ghost" onClick={chooseVault}>Open Vault</button>
          <button className="small" onClick={createNewNote}>+ Note</button>
          <button className="small" onClick={openDailyNote}>Daily</button>
          <button className="small" onClick={() => { setPaletteQuery(''); setShowPalette(true); }}>Command</button>
          <span className="sep" />
          <button className="small ghost" onClick={() => openTab('graph', 'Graph')}>Graph</button>
          <button className="small ghost" onClick={() => openTab('canvas', 'Canvas')}>Canvas</button>
          <button className="small ghost" onClick={() => openTab('sync', 'Sync')}>Sync</button>
          <button className="small ghost" onClick={() => openTab('publish', 'Publish')}>Publish</button>
          <button className="small ghost" onClick={() => openTab('collab', 'Collaboration')}>Collab</button>
          <button className="small ghost" onClick={() => openTab('plugins', 'Plugins')}>Plugins</button>
          <span className="sep" />
          <button className="small ghost" onClick={() => openTab('settings', 'Settings')}>Settings</button>
          <button className="small ghost desktop-only" onClick={() => setRightOpen(v => !v)}>{rightOpen ? 'Hide Panel' : 'Panel'}</button>
        </div>
      </div>

      <div className="workspace">
        {mobileNavOpen && <button className="mobile-nav-backdrop" aria-label="Close menu" onClick={() => setMobileNavOpen(false)} />}
        <aside className={`sidebar ${mobileNavOpen ? 'mobile-open' : ''}`}>
          <div className="sidebar-tabs">
            {(['files','search','tags','bookmarks','plugins'] as SideTab[]).map(t => (
              <button key={t} className={sideTab===t?'active':''} onClick={() => setSideTab(t)}>{t[0].toUpperCase()+t.slice(1)}</button>
            ))}
          </div>

          {sideTab === 'files' && (
            <>
              <div className="sidebar-section">
                <div className="row">
                  <button className="small" onClick={createNewNote}>+ Note</button>
                  <button className="small" onClick={createNewFolder}>+ Folder</button>
                  <button className="small" onClick={createNewCanvas}>+ Canvas</button>
                  <button className="small" onClick={() => refreshVault()}>↻</button>
                </div>
              </div>
              <div className="file-tree">
                {vaultPath ? <FileTree entries={entries} activePath={activePath} onOpen={(e)=>void openFile(e)} onToggle={(p)=>setExpanded(prev=>({...prev,[p]:!prev[p]}))} expanded={expanded} /> : <div className="muted small" style={{padding:10}}>Open a vault to see files.</div>}
              </div>
            </>
          )}

          {sideTab === 'search' && (
            <div style={{display:'flex', flexDirection:'column', minHeight:0, flex:1}}>
              <div className="sidebar-section">
                <input placeholder="Search notes..." value={query} onChange={e => void doSearch(e.target.value)} />
                <div className="help">Searches file names/content in the vault (Markdown/text/canvas).</div>
              </div>
              <div className="search-results">
                {searchHits.map((h, i) => (
                  <div key={i} className="search-hit" onClick={() => openByPath(h.path)}>
                    <div className="hit-name">{h.name} <span className="muted">:{h.line}</span></div>
                    <div className="hit-snippet">{h.snippet}</div>
                  </div>
                ))}
                {query && searchHits.length === 0 && <div className="muted small" style={{padding:8}}>No matches.</div>}
              </div>
            </div>
          )}

          {sideTab === 'tags' && (
            <div className="sidebar-section" style={{overflow:'auto', flex:1}}>
              <h3>Tags</h3>
              {tags.length === 0 ? <div className="muted small">No tags yet. Use <code>#tag</code> in notes.</div> :
                <div>{tags.map(t => <span key={t.tag} className="tag-pill" onClick={() => { setSideTab('search'); setQuery(`#${t.tag}`); void doSearch(t.tag); }}>#{t.tag} ({t.count})</span>)}</div>}
            </div>
          )}

          {sideTab === 'bookmarks' && (
            <div className="sidebar-section" style={{overflow:'auto', flex:1}}>
              <h3>Bookmarks</h3>
              {bookmarks.length === 0 ? <div className="muted small">Bookmark notes from the editor toolbar.</div> :
                <ul className="panel-list">{bookmarks.map(p => <li key={p} className="link" onClick={()=>openByPath(p)}>{baseName(p)}</li>)}</ul>}
            </div>
          )}

          {sideTab === 'plugins' && (
            <div className="sidebar-section" style={{overflow:'auto', flex:1}}>
              <h3>Plugins</h3>
              <div className="row" style={{marginBottom:8}}>
                <button className="small" onClick={loadPlugins}>Load</button>
                <button className="small" onClick={scaffoldPlugin}>Create Sample</button>
              </div>
              <div className="muted small">Manage plugins in the Plugins tab. Local plugins live in <code>.strix/plugins</code>.</div>
            </div>
          )}
        </aside>

        <main className="main">
          <div className="tabs-bar">
            {tabs.map(t => (
              <div key={t.id} className={`tab ${t.id === activeTabId ? 'active' : ''}`} onClick={() => setActiveTabId(t.id)}>
                <span>{t.title}</span>
                <span className="close" onClick={(e) => { e.stopPropagation(); closeTab(t.id); }}>×</span>
              </div>
            ))}
          </div>
          {mainView()}
          <div className="status-bar">
            <span className={`status-dot ${statusKind}`}></span>
            <span style={{flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{status}</span>
            <span className="muted small">{activePath ? (isDirty ? 'Unsaved changes' : 'All changes saved') : (vaultPath ? 'Vault ready' : 'No vault')}</span>
          </div>
        </main>

        {rightOpen && (
          <aside className="rightbar">
            <div className="panel">
              <h3>Backlinks</h3>
              {!activePath ? <div className="muted small">Open a note to see backlinks.</div> :
                activeBacklinks.length === 0 ? <div className="muted small">No backlinks.</div> :
                <ul className="panel-list">{activeBacklinks.map(p => <li key={p} className="link" onClick={()=>openByPath(p)}>{baseName(p)}</li>)}</ul>}
            </div>
            <div className="panel">
              <h3>Outline</h3>
              {outline.length === 0 ? <div className="muted small">No headings.</div> :
                <ul className="panel-list">{outline.map((h,i)=><li key={i}>{h}</li>)}</ul>}
            </div>
            <div className="panel">
              <h3>Tags in note</h3>
              {activeTags.length === 0 ? <div className="muted small">No tags.</div> :
                <div>{activeTags.map(t => <span key={t} className="tag-pill" onClick={()=>{ setSideTab('search'); setQuery(t); void doSearch(t); }}>#{t}</span>)}</div>}
            </div>
            <div className="panel">
              <h3>Quick actions</h3>
              <div className="row">
                <button className="small" onClick={openDailyNote}>Daily note</button>
                <button className="small" onClick={insertTemplate}>Template</button>
                <button className="small" onClick={() => openTab('graph','Graph')}>Graph</button>
              </div>
              <div className="help" style={{marginTop:10}}>Shortcuts: <span className="kbd">Ctrl+P</span> command palette, <span className="kbd">Ctrl+S</span> save, <span className="kbd">Ctrl+O</span> open vault, <span className="kbd">Ctrl+N</span> new note.</div>
            </div>
          </aside>
        )}
      </div>

      {showPalette && (
        <div className="modal-backdrop" onClick={() => setShowPalette(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">Command Palette</div>
            <div className="modal-body">
              <input autoFocus placeholder="Type a command or note name..." value={paletteQuery} onChange={e => setPaletteQuery(e.target.value)} />
              <ul className="command-list">
                {filteredCommands.map((c, i) => (
                  <li key={i} onClick={() => { setShowPalette(false); void c.run(); }}>
                    <span className="cmd-name">{c.name}</span>
                    <span className="cmd-hint">{c.hint}</span>
                  </li>
                ))}
                {filteredCommands.length === 0 && <li><span className="cmd-name muted">No matches</span></li>}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
