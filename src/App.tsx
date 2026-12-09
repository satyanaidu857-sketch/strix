import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, baseName, fileName, isCanvas, isImage, isMarkdown, joinPath, parentDir } from './lib/api';
import { loadSettings, saveSettings, defaultSettings } from './lib/store';
import { renderMarkdown, extractHeadings } from './lib/markdown';
import { allTags, buildBacklinks, buildIndex, flattenFiles, resolveWikiLink } from './lib/indexer';
import {
  hasCapability,
  importPluginModule,
  starterPlugin,
  validateManifest,
  type PluginApi,
  type PluginCapability,
  type PluginCommand,
  type PluginManifest,
} from './lib/plugins';
import {
  buildSyncPayload,
  normalizeServerUrl,
  planPull,
  relativeVaultPath,
  syncHeaders,
  type SyncFile,
} from './lib/sync';
import type { AppSettings, CanvasData, FileEntry, SearchHit, Tab, TabKind } from './lib/types';
import { applyMotion, fx, motionEnabled } from './lib/motion';
import Sky from './components/Sky';
import Constellation from './components/Constellation';
import FileTree from './components/FileTree';
import GraphView from './components/GraphView';
import CommandPalette, { type PaletteCommand } from './components/CommandPalette';
import EditorPane from './components/EditorPane';
import PointerFX from './components/PointerFX';
import Intro from './components/Intro';
import type { CodeEditorHandle } from './components/CodeEditor';

type SideTab = 'files' | 'search' | 'tags' | 'bookmarks' | 'plugins';
type ViewMode = 'write' | 'graph' | 'canvas';
type SettingsTab = 'Settings' | 'Sync' | 'Publish' | 'Collaborate' | 'Plugins';

function uid() { return Math.random().toString(36).slice(2, 10); }
function nowIsoDate() { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; }
function normalizeName(s: string) { return s.replace(/\.md$/i, '').trim(); }
const EMPTY_CANVAS: CanvasData = { nodes: [], edges: [] };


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
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [rightOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('write');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('Settings');
  const [published, setPublished] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const saveTimer = useRef<number | null>(null);
  const lastTypeFx = useRef(0);
  const editorRef = useRef<CodeEditorHandle | null>(null);
  const pluginEvents = useRef<Record<'save' | 'open', Set<(path: string) => void>>>({
    save: new Set(),
    open: new Set(),
  });
  const [canvasData, setCanvasData] = useState<Record<string, CanvasData>>({});
  const [plugins, setPlugins] = useState<{ name: string; path: string; manifest?: PluginManifest; error?: string }[]>([]);
  const [pluginCommands, setPluginCommands] = useState<PluginCommand[]>([]);
  const [collabText, setCollabText] = useState('');
  const [collabLog, setCollabLog] = useState<string[]>([]);
  const [syncLog, setSyncLog] = useState<string[]>([]);
  const [publishLog, setPublishLog] = useState<string[]>([]);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [publishEnabled, setPublishEnabled] = useState(true);
  const [collabEnabled, setCollabEnabled] = useState(false);
  const [pluginsEnabled, setPluginsEnabled] = useState(true);

  const files = useMemo(() => flattenFiles(entries), [entries]);
  const mdFiles = useMemo(() => files.filter(f => isMarkdown(f.path)), [files]);
  const index = useMemo(() => buildIndex(files, contents), [files, contents]);
  const backlinks = useMemo(() => buildBacklinks(index), [index]);
  const activeTab = tabs.find(t => t.id === activeTabId) || null;
  const activePath = activeTab?.path || null;
  const activeContent = activePath ? (contents[activePath] ?? '') : '';
  const activeSaved = activePath ? (savedContents[activePath] ?? '') : '';
  const isDirty = !!activePath && activeContent !== activeSaved;
  const noteExists = useCallback((name: string) => !!resolveWikiLink(name, index), [index]);
  const rendered = useMemo(() => renderMarkdown(activeContent, noteExists), [activeContent, noteExists]);
  const noteNames = useMemo(() => index.map((n) => n.name), [index]);
  const tagNames = useMemo(() => allTags(index).map((t) => t.tag), [index]);
  const linkCount = useMemo(() => (activeContent.match(/\[\[[^\]]+\]\]/g) || []).length, [activeContent]);

  // Refs let plugin callbacks and autosave timers read the latest state.
  const activePathRef = useRef<string | null>(null);
  const contentsRef = useRef<Record<string, string>>({});
  const mdFilesRef = useRef<FileEntry[]>([]);
  activePathRef.current = activePath;
  contentsRef.current = contents;
  mdFilesRef.current = mdFiles;

  const logStatus = (msg: string, kind: 'ok' | 'error' | '' = '') => { setStatus(msg); setStatusKind(kind); };
  const persistSettings = useCallback(async (next: AppSettings) => { setSettings(next); await saveSettings(next); }, []);

  useEffect(() => { (async () => {
    const s = await loadSettings();
    setSettings(s);
    try { const b = localStorage.getItem('strix-bookmarks'); if (b) setBookmarks(JSON.parse(b)); } catch {}
    if (s.vaultPath) { setVaultPath(s.vaultPath); await refreshVault(s.vaultPath, s); }
  })(); }, []);

  useEffect(() => { document.documentElement.setAttribute('data-theme', settings.theme); }, [settings.theme]);
  useEffect(() => { applyMotion(settings.motion); }, [settings.motion]);
  useEffect(() => { document.documentElement.dataset.speed = settings.motionSpeed; }, [settings.motionSpeed]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.scale = settings.uiScale;
    root.dataset.panels = settings.solidPanels ? 'solid' : 'glass';
    root.style.setProperty('--editor-font', `${settings.editorFontSize}px`);
  }, [settings.uiScale, settings.solidPanels, settings.editorFontSize]);
  useEffect(() => { try { localStorage.setItem('strix-bookmarks', JSON.stringify(bookmarks)); } catch {} }, [bookmarks]);

  async function refreshVault(path = vaultPath, s = settings) {
    if (!path) return;
    try {
      const list = await api.listVault(path);
      setEntries(list);
      const flat = flattenFiles(list).filter(f => isMarkdown(f.path)).slice(0, 400);
      const next: Record<string,string> = { ...contents };
      for (const f of flat) { if (next[f.path] === undefined) { try { next[f.path] = await api.readNote(f.path); } catch {} } }
      setContents(next);
      setSavedContents(prev => { const copy = { ...prev }; for (const f of flat) if (copy[f.path] === undefined && next[f.path] !== undefined) copy[f.path] = next[f.path]; return copy; });
      logStatus(`Loaded vault: ${fileName(path)}`, 'ok');
      void s;
    } catch (e: any) { logStatus(`Failed to load vault: ${e?.toString?.() || e}`, 'error'); }
  }

  async function chooseVault() {
    try {
      const picked = await api.pickVault();
      if (!picked) return;
      setVaultPath(picked);
      const next = { ...settings, vaultPath: picked };
      await persistSettings(next);
      setTabs([]); setActiveTabId(null); setContents({}); setSavedContents({}); setExpanded({});
      await refreshVault(picked, next);
    } catch (e: any) { logStatus(`Open vault failed: ${e?.toString?.() || e}`, 'error'); }
  }

  function openTab(kind: TabKind, title: string, path?: string) {
    const existing = tabs.find(t => t.kind === kind && (path ? t.path === path : t.title === title));
    if (existing) { setActiveTabId(existing.id); setMobileNavOpen(false); return existing; }
    const t: Tab = { id: uid(), kind, title, path };
    setTabs(prev => [...prev, t]);
    setActiveTabId(t.id);
    setMobileNavOpen(false);
    if (kind === 'graph') setViewMode('graph');
    if (kind === 'canvas') setViewMode('canvas');
    if (kind === 'note') setViewMode('write');
    return t;
  }

  async function openFile(entry: FileEntry) {
    if (entry.is_dir) return;
    setMobileNavOpen(false);
    if (isCanvas(entry.path)) {
      openTab('canvas', entry.name, entry.path);
      if (canvasData[entry.path] === undefined) {
        try {
          const raw = await api.readNote(entry.path);
          setCanvasData(prev => ({ ...prev, [entry.path]: raw.trim() ? JSON.parse(raw) : { ...EMPTY_CANVAS } }));
          setContents(prev => ({ ...prev, [entry.path]: raw }));
          setSavedContents(prev => ({ ...prev, [entry.path]: raw }));
        } catch { setCanvasData(prev => ({ ...prev, [entry.path]: { ...EMPTY_CANVAS } })); }
      }
      setViewMode('canvas');
      return;
    }
    openTab('note', baseName(entry.path), entry.path);
    setViewMode('write');
    for (const fn of pluginEvents.current.open) { try { fn(entry.path); } catch { /* plugin errors are isolated */ } }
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
    if (isMarkdown(path) || isCanvas(path)) return openFile({ name: fileName(path), path, is_dir: false });
  }

  async function openWikiLink(name: string) {
    const target = resolveWikiLink(name, index);
    if (target) return openByPath(target.path);
    if (!vaultPath) return;
    const newPath = joinPath(vaultPath, `${normalizeName(name)}.md`);
    try {
      if (!(await api.pathExists(newPath))) await api.createNote(newPath, `# ${normalizeName(name)}\n\n`);
      await refreshVault();
      await openByPath(newPath);
      logStatus(`Created note: ${normalizeName(name)}`, 'ok');
    } catch (e: any) { logStatus(`Could not create linked note: ${e}`, 'error'); }
  }

  function updateActiveContent(next: string) {
    if (!activePath) return;
    setContents(prev => ({ ...prev, [activePath]: next }));
    const now = performance.now();
    if (now - lastTypeFx.current > 90) {
      lastTypeFx.current = now;
      fx('typing');
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void saveFile(activePath, next); }, settings.autoSaveMs);
  }

  async function saveFile(path: string, content?: string) {
    const c = content ?? contents[path] ?? '';
    try {
      await api.writeNote(path, c);
      setSavedContents(prev => ({ ...prev, [path]: c }));
      for (const fn of pluginEvents.current.save) { try { fn(path); } catch { /* plugin errors are isolated */ } }
      logStatus(`Saved ${fileName(path)}`, 'ok');
      const rootStyle = getComputedStyle(document.documentElement);
      const mx = parseFloat(rootStyle.getPropertyValue('--mx')) || window.innerWidth * 0.5;
      const my = parseFloat(rootStyle.getPropertyValue('--my')) || window.innerHeight * 0.5;
      fx('burst', { x: mx, y: my, tint: '#FFB547', strength: 0.9 });
      fx('pulse');
    }
    catch (e: any) { logStatus(`Save failed: ${e}`, 'error'); }
  }

  async function createNewNote() {
    if (!vaultPath) return logStatus('Open a vault first.', 'error');
    const name = prompt('New note name (without .md):', 'Untitled');
    if (!name) return;
    const path = joinPath(vaultPath, `${name.trim()}.md`);
    try { await api.createNote(path, `# ${name.trim()}\n\n`); await refreshVault(); await openByPath(path); }
    catch (e: any) { logStatus(`Create note failed: ${e}`, 'error'); }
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
    try { await api.createNote(path, JSON.stringify(data, null, 2)); await refreshVault(); await openByPath(path); }
    catch (e: any) { logStatus(`Create canvas failed: ${e}`, 'error'); }
  }

  async function deleteActive() {
    if (!activePath) return;
    if (!confirm(`Delete "${fileName(activePath)}"?`)) return;
    try {
      await api.deletePath(activePath);
      setTabs(prev => prev.filter(t => t.path !== activePath));
      setActiveTabId(prev => { const remaining = tabs.filter(t => t.path !== activePath); return prev && tabs.find(t=>t.id===prev)?.path === activePath ? (remaining[remaining.length-1]?.id ?? null) : prev; });
      await refreshVault(); logStatus('Deleted.', 'ok');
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
      await refreshVault(); await openByPath(nextPath);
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
    if (t?.path && contents[t.path] !== savedContents[t.path]) void saveFile(t.path, contents[t.path]);
    const next = tabs.filter(t => t.id !== id);
    setTabs(next);
    if (activeTabId === id) setActiveTabId(next[next.length - 1]?.id ?? null);
  }

  function toggleBookmark(path: string) { setBookmarks(prev => prev.includes(path) ? prev.filter(p => p !== path) : [...prev, path]); }

  async function openDailyNote() {
    if (!vaultPath) return;
    const folder = joinPath(vaultPath, settings.dailyNotesFolder);
    await api.createFolder(folder);
    const name = `${nowIsoDate()}.md`;
    const path = joinPath(folder, name);
    if (!(await api.pathExists(path))) await api.createNote(path, `# ${nowIsoDate()}\n\n## Tasks\n- [ ] \n\n## Notes\n\n`);
    await refreshVault(); await openByPath(path);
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
      await api.createNote(welcome, `# Welcome to STRIX\n\nYour notes live here as plain Markdown files. This vault is local-first, so your ideas stay on your device.\n\n## Try this\n- Create a note and link it like [[Night sky mapping]]\n- Add tags like #ideas #strix\n- Open Graph view to see connections\n- Use the command palette (Ctrl+K)\n\n## What STRIX can do\n- Wikilinks and backlinks\n- Graph and canvas\n- Daily notes and templates\n- Local publish export\n- Self-hosted sync/collaboration prototypes\n- Local plugins\n`);
    }
  }
  useEffect(() => { (async () => { if (!vaultPath) return; try { await ensureWelcome(vaultPath); await refreshVault(vaultPath); } catch {} })(); }, [vaultPath]);

  const commands: PaletteCommand[] = useMemo(() => {
    const base: PaletteCommand[] = [
      { name: 'Open Vault', hint: 'Choose a local folder', run: chooseVault },
      { name: 'New Note', hint: 'Create markdown note', run: createNewNote },
      { name: 'New Folder', hint: 'Create folder', run: createNewFolder },
      { name: 'New Canvas', hint: 'Create .canvas file', run: createNewCanvas },
      { name: 'Save Note', hint: 'Save active file', run: () => activePath && saveFile(activePath) },
      { name: 'Rename Current', hint: 'Rename active file', run: renameActive },
      { name: 'Delete Current', hint: 'Delete active file', run: deleteActive },
      { name: 'Daily Note', hint: 'Open/create today note', run: openDailyNote },
      { name: 'Insert Template', hint: 'Insert into current note', run: insertTemplate },
      { name: 'Toggle Preview', hint: 'Markdown preview / editor', run: () => setShowPreview((v) => !v) },
      { name: 'Toggle Theme', hint: 'Dark / Light / OLED', run: () => persistSettings({ ...settings, theme: nextTheme(settings.theme) }) },
      { name: 'Open Graph', hint: 'Interactive knowledge graph', run: () => { openTab('graph', 'Graph'); setViewMode('graph'); } },
      { name: 'Open Canvas', hint: 'Canvas view', run: () => { openTab('canvas', 'Canvas'); setViewMode('canvas'); } },
      { name: 'Open Settings', hint: 'App settings', run: () => { openTab('settings', 'Settings'); setSettingsTab('Settings'); } },
      { name: 'Refresh Vault', hint: 'Reload files', run: () => refreshVault() },
    ];
    const noteCmds: PaletteCommand[] = mdFiles.slice(0, 300).map((f) => ({
      name: `Open: ${baseName(f.path)}`,
      hint: f.path.replace(vaultPath || '', '').replace(/^[/\\]/, ''),
      run: () => openByPath(f.path),
    }));
    const pluginCmds: PaletteCommand[] = pluginCommands.map((c) => ({
      name: c.title,
      hint: 'Plugin command',
      run: c.run,
    }));
    return [...base, ...noteCmds, ...pluginCmds];
  }, [mdFiles, activePath, settings, vaultPath, contents, savedContents, tabs, pluginCommands]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setShowPalette(v => !v); }
      if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); setShowPalette(v => !v); }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (activePath) void saveFile(activePath); }
      if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); void chooseVault(); }
      if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); void createNewNote(); }
      if (e.key === 'Escape') setShowPalette(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePath, contents, vaultPath, settings]);

  function onPreviewClick(e: React.MouseEvent) {
    const a = (e.target as HTMLElement).closest('a[data-wikilink]') as HTMLElement | null;
    if (a) { e.preventDefault(); const name = decodeURIComponent(a.getAttribute('data-wikilink') || ''); if (name) void openWikiLink(name); return; }
    const tag = (e.target as HTMLElement).closest('[data-tag]') as HTMLElement | null;
    if (tag) { const t = tag.getAttribute('data-tag'); if (t) { setSideTab('search'); setQuery(`#${t}`); void doSearch(`#${t}`); } }
  }

  const graphNodesForPanel = useMemo(() => {
    const active = activePath ? index.find(n => n.path === activePath) : index[0];
    if (!active) return mdFiles.slice(0, 4).map(f => ({ id: f.path, label: baseName(f.path) }));
    const linked = active.links.map(l => resolveWikiLink(l, index)).filter(Boolean) as any[];
    const arr = [{ id: active.path, label: active.name }, ...linked.map(l => ({ id: l.path, label: l.name }))];
    const seen = new Set<string>();
    return arr.filter(x => { if (seen.has(x.id)) return false; seen.add(x.id); return true; }).slice(0, 4);
  }, [index, activePath, mdFiles]);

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
  function updateCanvasNode(path: string, id: string, patch: any) { const c = getCanvas(path); updateCanvas(path, { ...c, nodes: c.nodes.map(n => n.id === id ? { ...n, ...patch } : n) }); }
  function removeCanvasNode(path: string, id: string) { const c = getCanvas(path); updateCanvas(path, { ...c, nodes: c.nodes.filter(n => n.id !== id), edges: c.edges.filter(e => e.fromNode !== id && e.toNode !== id) }); }
  function addCanvasEdge(path: string) { const c = getCanvas(path); if (c.nodes.length < 2) return; updateCanvas(path, { ...c, edges: [...c.edges, { id: uid(), fromNode: c.nodes[c.nodes.length - 2].id, toNode: c.nodes[c.nodes.length - 1].id, label: '' }] }); }

  // Plugins (v2 API: validated manifests, capabilities, sandboxed module load)
  async function loadPlugins() {
    if (!vaultPath) return;
    const dir = joinPath(vaultPath, '.strix', 'plugins');
    const commands: PluginCommand[] = [];
    const loaded: { name: string; path: string; manifest?: PluginManifest; error?: string }[] = [];
    try {
      await api.createFolder(dir);
      const list = await api.listVault(dir);
      for (const f of list.filter((e) => e.is_dir)) {
        const manifestPath = joinPath(f.path, 'manifest.json');
        let raw: unknown = null;
        try {
          if (await api.pathExists(manifestPath)) raw = JSON.parse(await api.readNote(manifestPath));
        } catch {
          loaded.push({ name: f.name, path: f.path, error: 'manifest.json is not valid JSON' });
          continue;
        }
        const checked = validateManifest(raw ?? { id: f.name, name: f.name });
        if (!checked.ok) {
          loaded.push({ name: f.name, path: f.path, error: checked.error });
          continue;
        }
        const manifest = checked.manifest;
        const entry = { name: manifest.name, path: f.path, manifest };
        if (!manifest.enabled) {
          loaded.push(entry);
          continue;
        }
        try {
          const entryPath = joinPath(f.path, manifest.entry);
          if (!(await api.pathExists(entryPath))) throw new Error(`entry not found: ${manifest.entry}`);
          const code = await api.readNote(entryPath);
          const mod = await importPluginModule(code, manifest.id);
          const can = (cap: PluginCapability) => hasCapability(manifest, cap);
          const pluginApi: PluginApi = {
            version: 2,
            app: { name: 'STRIX', version: '0.3.0' },
            capabilities: manifest.capabilities,
            notify: (msg) => logStatus(`[${manifest.name}] ${msg}`, 'ok'),
            listNotes: () =>
              can('notes:read')
                ? mdFilesRef.current.map((x) => ({ path: x.path, name: baseName(x.path) }))
                : [],
            getActiveNote: () => {
              if (!can('notes:read')) return null;
              const path = activePathRef.current;
              return path ? { path, content: contentsRef.current[path] ?? '' } : null;
            },
            insertText: (text) => {
              if (!can('notes:write')) return false;
              const path = activePathRef.current;
              if (!path) return false;
              setContents((prev) => ({ ...prev, [path]: (prev[path] ?? '') + text }));
              return true;
            },
            registerCommand: (id, title, run) => {
              if (!can('commands')) return false;
              commands.push({ id, title, run });
              return true;
            },
            on: (event, handler) => {
              pluginEvents.current[event].add(handler);
              return () => {
                pluginEvents.current[event].delete(handler);
              };
            },
          };
          await mod.activate?.(pluginApi);
          loaded.push(entry);
        } catch (e: any) {
          loaded.push({ ...entry, error: e?.message || String(e) });
        }
      }
      setPlugins(loaded);
      setPluginCommands(commands);
      logStatus(`Loaded ${loaded.filter((p) => !p.error).length} plugin(s), ${commands.length} command(s).`, 'ok');
    } catch (e: any) { logStatus(`Plugin load failed: ${e}`, 'error'); }
  }
  async function scaffoldPlugin() {
    if (!vaultPath) return;
    const name = prompt('Plugin id/name (folder):', 'sample-plugin');
    if (!name) return;
    const dir = joinPath(vaultPath, '.strix', 'plugins', name.trim());
    const sample = starterPlugin(name.trim());
    await api.createFolder(dir);
    await api.createNote(joinPath(dir, 'manifest.json'), JSON.stringify(sample.manifest, null, 2));
    await api.createNote(joinPath(dir, sample.manifest.entry), sample.code);
    await refreshVault();
    await loadPlugins();
  }

  // Sync
  async function runSyncPush() {
    if (!vaultPath) return;
    setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Starting push sync...`, ...l]);
    try {
      const filesToPush: SyncFile[] = [];
      for (const f of mdFiles.concat(files.filter(x => isCanvas(x.path)))) {
        try {
          filesToPush.push({ path: relativeVaultPath(vaultPath, f.path), content: await api.readNote(f.path) });
        } catch { /* skip unreadable files */ }
      }
      const payload = buildSyncPayload(baseName(vaultPath), filesToPush);
      const res = await fetch(normalizeServerUrl(settings.syncServerUrl) + '/sync/push', {
        method: 'POST',
        headers: syncHeaders(settings.syncToken),
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Push response: ${res.status} (${filesToPush.length} files)`, ...l]);
    } catch (e: any) { setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Push failed: ${e}`, ...l]); }
  }
  async function runSyncPull() {
    if (!vaultPath) return;
    setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Starting pull sync...`, ...l]);
    try {
      const res = await fetch(
        normalizeServerUrl(settings.syncServerUrl) + '/sync/pull?vault=' + encodeURIComponent(baseName(vaultPath)),
        { headers: syncHeaders(settings.syncToken) },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const incoming: SyncFile[] = Array.isArray(data.files) ? data.files : [];
      const local: Record<string, string> = { ...contents };
      const plan = planPull(incoming, local, (p) => joinPath(vaultPath, p.replace(/\//g, '\\')));
      for (const f of plan.toWrite) {
        const abs = joinPath(vaultPath, f.path.replace(/\//g, '\\'));
        await api.createFolder(parentDir(abs));
        await api.writeNote(abs, f.content ?? '');
      }
      await refreshVault();
      const conflictNote = plan.conflicts.length ? `, ${plan.conflicts.length} conflict(s) kept local` : '';
      setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Pull applied ${plan.toWrite.length} file(s), ${plan.unchanged} unchanged${conflictNote}.`, ...l]);
    } catch (e: any) { setSyncLog(l => [`[${new Date().toLocaleTimeString()}] Pull failed: ${e}`, ...l]); }
  }

  // Publish
  function escapeHtmlLocal(s: string) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  async function runPublish() {
    if (!vaultPath) return;
    setPublishLog(l => [`[${new Date().toLocaleTimeString()}] Publishing...`, ...l]);
    try {
      const outDir = joinPath(vaultPath, settings.publishDir || 'publish');
      await api.createFolder(outDir);
      const notes = mdFiles;
      const indexHtml = `<!doctype html><html><head><meta charset="utf-8"><title>STRIX Publish</title><style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 16px;line-height:1.6}a{color:#4f6bed}li{margin:6px 0}.muted{color:#666}</style></head><body><h1>STRIX Publish</h1><p class="muted">Exported from ${escapeHtmlLocal(vaultPath)}</p><ul>${notes.map(n=>`<li><a href="${encodeURIComponent(baseName(n.path))}.html">${escapeHtmlLocal(baseName(n.path))}</a></li>`).join('')}</ul></body></html>`;
      await api.writeNote(joinPath(outDir, 'index.html'), indexHtml);
      for (const n of notes) {
        const raw = await api.readNote(n.path);
        const body = renderMarkdown(raw, (name) => !!resolveWikiLink(name, index));
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtmlLocal(baseName(n.path))}</title><style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 16px;line-height:1.7}a{color:#4f6bed}pre{background:#f5f5f5;padding:12px;border-radius:8px;overflow:auto}code{background:#f2f2f2;padding:1px 4px;border-radius:4px}</style></head><body><p><a href="index.html">← Index</a></p>${body}</body></html>`;
        await api.writeNote(joinPath(outDir, `${baseName(n.path)}.html`), html);
      }
      setPublishLog(l => [`[${new Date().toLocaleTimeString()}] Exported ${notes.length} notes to ${outDir}`, ...l]);
      logStatus(`Published ${notes.length} notes.`, 'ok');
      return true;
    } catch (e: any) { setPublishLog(l => [`[${new Date().toLocaleTimeString()}] Publish failed: ${e}`, ...l]); return false; }
  }

  // Collab
  const collabWs = useRef<WebSocket | null>(null);
  function collabConnect() {
    try {
      collabWs.current?.close();
      const token = settings.syncToken.trim();
      const base = settings.collabServerUrl;
      const wsUrl = token ? base + (base.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token) : base;
      const ws = new WebSocket(wsUrl);
      collabWs.current = ws;
      ws.onopen = () => setCollabLog(l => [`Connected to ${settings.collabServerUrl}`, ...l]);
      ws.onmessage = (ev) => {
        setCollabLog(l => [`Remote: ${String(ev.data).slice(0, 120)}`, ...l]);
        try { const msg = JSON.parse(String(ev.data)); if (msg.type === 'content' && typeof msg.content === 'string') { setCollabText(msg.content); if (activePath && msg.path === activePath) setContents(prev => ({ ...prev, [activePath]: msg.content })); } }
        catch { setCollabText(String(ev.data)); }
      };
      ws.onclose = () => setCollabLog(l => [`Disconnected.`, ...l]);
      ws.onerror = () => setCollabLog(l => [`WebSocket error.`, ...l]);
    } catch (e: any) { setCollabLog(l => [`Connect failed: ${e}`, ...l]); }
  }
  function collabSend() {
    const ws = collabWs.current;
    if (!ws || ws.readyState !== 1) { setCollabLog(l => ['Not connected.', ...l]); return; }
    ws.send(JSON.stringify({ type: 'content', path: activePath, content: collabText || activeContent }));
    setCollabLog(l => [`Sent update (${(collabText || activeContent).length} chars).`, ...l]);
  }
  function collabPullIntoNote() { if (activePath && collabText) updateActiveContent(collabText); }

  // Publish sparks
  function burstSparks(origin?: {x:number;y:number}) {
    const btn = document.getElementById('publishBtn');
    const rect = btn?.getBoundingClientRect();
    const cx = origin?.x ?? ((rect?.left ?? window.innerWidth / 2) + (rect?.width ?? 0) / 2);
    const cy = origin?.y ?? ((rect?.top ?? 60) + (rect?.height ?? 0) / 2);
    const container = document.getElementById('sparks');
    if (!container) return;
    const colors = ['#FFB547', '#8B7CFF', '#00C2D1', '#FF5FA8', '#FF7FBB', '#00E0F0'];
    for (let i = 0; i < 36; i++) {
      const s = document.createElement('span');
      s.className = 'spark';
      const angle = (Math.PI * 2 * i) / 36;
      const dist = 50 + (i % 6) * 16;
      s.style.left = cx + 'px';
      s.style.top = cy + 'px';
      s.style.background = colors[i % colors.length];
      s.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
      s.style.setProperty('--dy', Math.sin(angle) * dist + 'px');
      s.style.animationDelay = (i % 5) * 0.01 + 's';
      container.appendChild(s);
      s.addEventListener('animationend', () => s.remove());
    }
  }
  async function handlePublishClick() {
    if (!published) {
      const ok = await runPublish();
      if (ok) { setPublished(true); burstSparks(); }
      else { burstSparks(); } // still give feedback? better only on success; but spec says fires sparks
    } else {
      setPublished(false);
    }
  }

  const activeBacklinks = activePath ? (backlinks[activePath] || []) : [];
  const outline = activeContent ? extractHeadings(activeContent) : [];
  const activeIsImage = !!activePath && isImage(activePath);
  const headingTitle = activeContent.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const noteTitle = activeTab?.kind === 'note' && activePath ? (headingTitle || baseName(activePath)) : (activeTab?.title || 'Untitled note');

  function updateNoteTitle(nextTitle: string) {
    if (!activePath) return;
    const lines = activeContent.split(/\r?\n/);
    if (lines[0]?.startsWith('# ')) {
      lines[0] = `# ${nextTitle}`;
      updateActiveContent(lines.join('\n'));
    } else {
      updateActiveContent(`# ${nextTitle}\n\n${activeContent}`);
    }
  }

  function openSettings(tab: SettingsTab = 'Settings') { setSettingsTab(tab); setViewMode('write'); openTab('settings', 'Settings'); }

  function nextTheme(theme: AppSettings['theme']): AppSettings['theme'] {
    return theme === 'dark' ? 'light' : theme === 'light' ? 'oled' : 'dark';
  }

  function toggleTheme(e?: { clientX: number; clientY: number }) {
    const next: AppSettings = { ...settings, theme: nextTheme(settings.theme) };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (e && doc.startViewTransition && motionEnabled()) {
      document.documentElement.style.setProperty('--tx', `${e.clientX}px`);
      document.documentElement.style.setProperty('--ty', `${e.clientY}px`);
      doc.startViewTransition(() => { void persistSettings(next); });
    } else {
      void persistSettings(next);
    }
  }

  const mainView = () => {
    if (viewMode === 'graph' || activeTab?.kind === 'graph') {
      return (
        <GraphView
          index={index}
          activePath={activePath}
          onOpen={(path) => { void openByPath(path); setViewMode('write'); }}
        />
      );
    }

    if (viewMode === 'canvas' || activeTab?.kind === 'canvas') {
      const path = activeTab?.path;
      if (!path) return <div className="empty-state"><div className="box"><h2>Canvas</h2><p className="muted">Create or open a <code>.canvas</code> file from the sidebar.</p><div className="empty-actions"><button className="btn btn-primary" onClick={createNewCanvas}>New canvas</button></div></div></div>;
      const c = getCanvas(path);
      const nodePos = new Map(c.nodes.map(n => [n.id, n]));
      return <div style={{display:'flex', flexDirection:'column', minHeight:0, flex:1}}>
        <div className="canvas-toolbar">
          <span className="muted" style={{fontSize:12}}>{fileName(path)}</span>
          <span className="spacer" />
          <button className="btn btn-small btn-ghost" onClick={() => addCanvasNode(path, 'text')}>+ Text card</button>
          <button className="btn btn-small btn-ghost" onClick={() => addCanvasNode(path, 'file')}>+ Note card</button>
          <button className="btn btn-small btn-ghost" onClick={() => addCanvasEdge(path)}>Connect last two</button>
          <button className="btn btn-small btn-primary" onClick={() => saveFile(path, JSON.stringify(c, null, 2))}>Save</button>
        </div>
        <div className="canvas-wrap">
          <div className="canvas-inner">
            <svg className="canvas-svg">{c.edges.map(e => { const a=nodePos.get(e.fromNode); const b=nodePos.get(e.toNode); if(!a||!b) return null; const x1=a.x+a.width, y1=a.y+a.height/2, x2=b.x, y2=b.y+b.height/2; return <g key={e.id}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#8B7CFF" strokeWidth="2" /><circle cx={x2} cy={y2} r="3" fill="#8B7CFF" /></g>; })}</svg>
            {c.nodes.map(n => (
              <div key={n.id} className="canvas-node" style={{ left:n.x, top:n.y, width:n.width, height:n.height }}>
                <div className="node-title" style={{display:'flex', justifyContent:'space-between', gap:8}}><span>{n.type === 'file' ? 'Note' : 'Text'}</span><button className="mini-btn" onClick={() => removeCanvasNode(path, n.id)}>Remove</button></div>
                {n.type === 'text' ? <textarea value={n.text || ''} onChange={e => updateCanvasNode(path, n.id, { text: e.target.value })} style={{width:'100%', minHeight:70}} /> : <div><select style={{width:'100%', marginBottom:8}} value={n.file || ''} onChange={e => updateCanvasNode(path, n.id, { file: e.target.value })}><option value="">Select note...</option>{mdFiles.map(f => <option key={f.path} value={f.path}>{baseName(f.path)}</option>)}</select><button className="btn btn-small btn-ghost" onClick={() => n.file && void openByPath(n.file)}>Open note</button></div>}
                <div className="row" style={{marginTop:8}}><label className="muted" style={{fontSize:12}}>x</label><input style={{width:72}} type="number" value={n.x} onChange={e=>updateCanvasNode(path,n.id,{x:Number(e.target.value)})} /><label className="muted" style={{fontSize:12}}>y</label><input style={{width:72}} type="number" value={n.y} onChange={e=>updateCanvasNode(path,n.id,{y:Number(e.target.value)})} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>;
    }

    if (activeTab?.kind === 'settings') {
      const tabBtn = (t: SettingsTab) => <button className={`tab ${settingsTab===t?'active':''}`} onClick={() => setSettingsTab(t)} type="button">{t}</button>;
      return (
        <div style={{display:'flex', flexDirection:'column', minHeight:0, flex:1}}>
          <div className="tabs">{tabBtn('Settings')}{tabBtn('Sync')}{tabBtn('Publish')}{tabBtn('Collaborate')}{tabBtn('Plugins')}</div>
          <div className="settings">
            {settingsTab === 'Settings' && <>
              <h2>Settings</h2>
              <p className="help">STRIX keeps your vault local. Choose how the workspace behaves.</p>
              <div className="settings-grid">
                <label>Theme</label>
                <select value={settings.theme} onChange={e => persistSettings({ ...settings, theme: e.target.value as AppSettings['theme'] })}><option value="dark">Dark</option><option value="light">Light</option><option value="oled">OLED black</option></select>
                <label>Vault path</label>
                <div className="row"><input value={settings.vaultPath || ''} readOnly style={{flex:1}} /><button className="btn btn-small btn-ghost" onClick={chooseVault}>Choose...</button></div>
                <label>Daily notes folder</label><input value={settings.dailyNotesFolder} onChange={e => persistSettings({ ...settings, dailyNotesFolder: e.target.value })} />
                <label>Templates folder</label><input value={settings.templatesFolder} onChange={e => persistSettings({ ...settings, templatesFolder: e.target.value })} />
                <label>Auto-save (ms)</label><input type="number" value={settings.autoSaveMs} onChange={e => persistSettings({ ...settings, autoSaveMs: Number(e.target.value) || 800 })} />
                <label>Preview</label><button className="btn btn-small btn-ghost" onClick={() => setShowPreview(v=>!v)}>{showPreview ? 'On' : 'Off'}</button>
                <label>Motion</label>
                <select value={settings.motion} onChange={e => persistSettings({ ...settings, motion: e.target.value as AppSettings['motion'] })}>
                  <option value="system">Follow system</option>
                  <option value="full">Full — force on</option>
                  <option value="reduced">Reduced</option>
                </select>
                <label>Motion speed</label>
                <select value={settings.motionSpeed} onChange={e => persistSettings({ ...settings, motionSpeed: e.target.value as AppSettings['motionSpeed'] })}>
                  <option value="instant">Instant — 100 ms clicks</option>
                  <option value="fast">Fast — 180 ms</option>
                  <option value="cinematic">Cinematic — 320 ms</option>
                </select>
                <label>Effects</label>
                <div className="row">
                  <button className="btn btn-small btn-ghost" type="button" onClick={() => { fx('warp', { strength: 0.85 }); fx('burst', { x: window.innerWidth * 0.5, y: window.innerHeight * 0.44, tint: '#00E0F0', strength: 1.2 }); }}>Test effects</button>
                  <button className="btn btn-small btn-ghost" type="button" onClick={() => fx('replay-intro')}>Replay intro</button>
                </div>
                <label>UI scale</label>
                <select value={settings.uiScale} onChange={e => persistSettings({ ...settings, uiScale: e.target.value as AppSettings['uiScale'] })}>
                  <option value="compact">Compact — 90%</option>
                  <option value="default">Default — 100%</option>
                  <option value="large">Large — 112%</option>
                  <option value="4k">4K — 130%</option>
                </select>
                <label>Editor font size</label>
                <input type="number" min={11} max={28} step={0.5} value={settings.editorFontSize} onChange={e => persistSettings({ ...settings, editorFontSize: Number(e.target.value) || 15.5 })} />
                <label>Star density</label>
                <select value={settings.starDensity} onChange={e => persistSettings({ ...settings, starDensity: e.target.value as AppSettings['starDensity'] })}>
                  <option value="off">Off — calm</option>
                  <option value="subtle">Subtle</option>
                  <option value="normal">Normal</option>
                  <option value="dense">Dense</option>
                </select>
                <label>Panels</label>
                <button className="btn btn-small btn-ghost" type="button" onClick={() => persistSettings({ ...settings, solidPanels: !settings.solidPanels })}>{settings.solidPanels ? 'Solid' : 'Glass'}</button>
                <label>Pointer FX</label>
                <button className="btn btn-small btn-ghost" type="button" onClick={() => persistSettings({ ...settings, pointerFx: !settings.pointerFx })}>{settings.pointerFx ? 'On' : 'Off'}</button>
                <label>Intro animation</label>
                <button className="btn btn-small btn-ghost" type="button" onClick={() => persistSettings({ ...settings, showIntro: !settings.showIntro })}>{settings.showIntro ? 'On' : 'Off'}</button>
              </div>
              <p className="help" style={{ marginTop: 12 }}>Motion is fully controllable: force it on to preview effects even when your OS asks for reduced motion. “Instant” makes every click land in about 0.1s.</p>
            </>}
            {settingsTab === 'Sync' && <>
              <h2>Sync</h2><p className="help">Self-hosted sync prototype. Push or pull your vault through your own server.</p>
              <div className="settings-grid">
                <label>Sync enabled</label><button className="btn btn-small btn-ghost" onClick={()=>setSyncEnabled(v=>!v)}>{syncEnabled ? 'On' : 'Off'}</button>
                <label>Sync server URL</label><input value={settings.syncServerUrl} onChange={e => persistSettings({ ...settings, syncServerUrl: e.target.value })} />
                <label>Access token</label><input type="password" placeholder="optional" value={settings.syncToken} onChange={e => persistSettings({ ...settings, syncToken: e.target.value })} />
              </div>
              <div className="row" style={{marginTop:14}}><button className="btn btn-primary" disabled={!syncEnabled} onClick={runSyncPush}>Push vault</button><button className="btn btn-ghost" disabled={!syncEnabled} onClick={runSyncPull}>Pull vault</button></div>
              <div className="section"><h3>Log</h3><div className="status-line">{syncLog.join('\n') || 'No sync activity yet.'}</div></div>
            </>}
            {settingsTab === 'Publish' && <>
              <h2>Publish</h2><p className="help">Export your notes as a static site to a folder inside the vault.</p>
              <div className="settings-grid">
                <label>Publish enabled</label><button className="btn btn-small btn-ghost" onClick={()=>setPublishEnabled(v=>!v)}>{publishEnabled ? 'On' : 'Off'}</button>
                <label>Publish folder</label><input value={settings.publishDir} onChange={e => persistSettings({ ...settings, publishDir: e.target.value })} />
              </div>
              <div className="row" style={{marginTop:14}}><button className="btn btn-primary" disabled={!publishEnabled} onClick={() => void handlePublishClick()}>Export static site</button>{vaultPath && <span className="muted">Output: {joinPath(vaultPath, settings.publishDir || 'publish')}</span>}</div>
              <div className="section"><h3>Log</h3><div className="status-line">{publishLog.join('\n') || 'No publish activity yet.'}</div></div>
            </>}
            {settingsTab === 'Collaborate' && <>
              <h2>Collaborate</h2><p className="help">Real-time collaboration prototype over WebSocket. Use on trusted local networks.</p>
              <div className="settings-grid">
                <label>Collaboration enabled</label><button className="btn btn-small btn-ghost" onClick={()=>setCollabEnabled(v=>!v)}>{collabEnabled ? 'On' : 'Off'}</button>
                <label>Collab server URL</label><input value={settings.collabServerUrl} onChange={e => persistSettings({ ...settings, collabServerUrl: e.target.value })} />
              </div>
              <div className="row" style={{marginTop:14}}><button className="btn btn-primary" disabled={!collabEnabled} onClick={collabConnect}>Connect</button><button className="btn btn-ghost" disabled={!collabEnabled} onClick={collabSend}>Send</button><button className="btn btn-ghost" onClick={()=>setCollabText(activeContent)}>Load active note</button><button className="btn btn-ghost" onClick={collabPullIntoNote}>Apply to note</button></div>
              <div className="section"><h3>Shared text</h3><textarea style={{minHeight:160, width:'100%'}} value={collabText} onChange={e=>setCollabText(e.target.value)} placeholder="Shared note content..." /></div>
              <div className="section"><h3>Log</h3><div className="status-line">{collabLog.join('\n') || 'Not connected.'}</div></div>
            </>}
            {settingsTab === 'Plugins' && <>
              <h2>Plugins</h2><p className="help">Load local STRIX plugins from <code>.strix/plugins</code> in your vault. Treat plugins as trusted code.</p>
              <div className="settings-grid"><label>Plugins enabled</label><button className="btn btn-small btn-ghost" onClick={()=>setPluginsEnabled(v=>!v)}>{pluginsEnabled ? 'On' : 'Off'}</button></div>
              <div className="row" style={{marginTop:14}}><button className="btn btn-primary" disabled={!pluginsEnabled} onClick={loadPlugins}>Load / reload plugins</button><button className="btn btn-ghost" onClick={scaffoldPlugin}>Create sample plugin</button></div>
              <div className="section"><h3>Installed plugins</h3>
                {plugins.length === 0 ? <div className="muted">No plugins found in this vault.</div> : <div style={{display:'flex', flexDirection:'column', gap:10}}>{plugins.map(p => <div key={p.path} className="link-card" style={{cursor:'default'}}><h4>{p.name}</h4><p>{p.manifest?.description || p.path}</p>{p.error && <p style={{color:'#ff9aa6'}}>Error: {p.error}</p>}</div>)}</div>}
              </div>
            </>}
          </div>
        </div>
      );
    }

    // Write/editor view
    if (!activeTab || activeTab.kind !== 'note') {
      return (
        <div className="empty-state">
          <div className="box">
            <svg className="empty-logo" viewBox="0 0 72 72" aria-hidden="true">
              <defs><radialGradient id="eg" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#FFB547" stopOpacity=".9"/><stop offset="100%" stopColor="#FFB547" stopOpacity="0"/></radialGradient></defs>
              <rect width="72" height="72" rx="18" fill="#171A45"/>
              <circle cx="36" cy="36" r="20" fill="none" stroke="#6A6FA8" strokeDasharray="3 5"/>
              <line x1="36" y1="36" x2="20" y2="22" stroke="#8B7CFF" strokeWidth="1.2"/>
              <line x1="36" y1="36" x2="52" y2="24" stroke="#8B7CFF" strokeWidth="1.2"/>
              <line x1="36" y1="36" x2="44" y2="52" stroke="#8B7CFF" strokeWidth="1.2"/>
              <circle cx="20" cy="22" r="3" fill="#8B7CFF"/><circle cx="52" cy="24" r="3" fill="#8B7CFF"/><circle cx="44" cy="52" r="3" fill="#8B7CFF"/>
              <circle cx="36" cy="36" r="10" fill="url(#eg)"/><circle cx="36" cy="36" r="5" fill="#FFB547"/>
            </svg>
            <h2>Your sky is empty</h2>
            <p>Open a vault or create a note. Links will appear here as your constellation grows.</p>
            <div className="empty-actions">
              <button className="btn btn-primary" onClick={createNewNote}>New note</button>
              <button className="btn btn-ghost" onClick={chooseVault}>Open vault</button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <EditorPane
        ref={editorRef}
        tabs={tabs}
        activeTabId={activeTabId}
        activePath={activePath}
        content={activeContent}
        isDirty={isDirty}
        noteTitle={noteTitle}
        showPreview={showPreview}
        rendered={rendered}
        activeIsImage={activeIsImage}
        bookmarks={bookmarks}
        noteNames={noteNames}
        tags={tagNames}
        linkCount={linkCount}
        onSelectTab={(id) => { setActiveTabId(id); setViewMode('write'); }}
        onCloseTab={closeTab}
        onContentChange={updateActiveContent}
        onPreviewClick={onPreviewClick}
        onSave={() => { if (activePath) void saveFile(activePath); }}
        onToggleBookmark={() => { if (activePath) toggleBookmark(activePath); }}
        onTogglePreview={() => setShowPreview((v) => !v)}
        onTitleChange={updateNoteTitle}
      />
    );
  };

  return (
    <div className="app">
      <Sky theme={settings.theme} density={settings.starDensity} />
      {settings.pointerFx && <PointerFX />}

      <header className="topbar load-rise delay-1">
        <div className="vault-name">
          <span className="vault-mark" />
          <span className="vault-name-text" title={vaultPath || 'No vault opened'}>{vaultPath ? fileName(vaultPath) : 'No vault opened'}</span>
          <button className="mini-btn mobile-only" onClick={() => setMobileNavOpen(v=>!v)}>{mobileNavOpen ? 'Close' : 'Menu'}</button>
        </div>

        <div className="switcher" aria-label="View mode">
          <button className={viewMode==='write' && activeTab?.kind !== 'graph' && activeTab?.kind !== 'canvas' && activeTab?.kind !== 'settings' ? 'active' : ''} type="button" onClick={() => { setViewMode('write'); if (activeTab?.kind !== 'note') { const n = tabs.find(t=>t.kind==='note'); if (n) setActiveTabId(n.id); } }}>Write</button>
          <button className={viewMode==='graph' || activeTab?.kind==='graph' ? 'active' : ''} type="button" onClick={() => { setViewMode('graph'); openTab('graph', 'Graph'); }}>Graph</button>
          <button className={viewMode==='canvas' || activeTab?.kind==='canvas' ? 'active' : ''} type="button" onClick={() => { setViewMode('canvas'); if (activeTab?.kind === 'canvas') return; const c = files.find(f=>isCanvas(f.path)); if (c) void openByPath(c.path); else openTab('canvas','Canvas'); }}>Canvas</button>
        </div>

        <button className="search-pill" id="openPalette" type="button" aria-haspopup="dialog" onClick={() => setShowPalette(true)}>
          <span>Search notes, links, commands</span>
          <span className="kbd">Ctrl K</span>
        </button>

        <div className="top-actions">
          <button className="btn btn-ghost btn-icon" onClick={() => void chooseVault()} title="Open vault" aria-label="Open vault">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2h6.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z" stroke="currentColor" strokeWidth="1.6"/></svg>
          </button>
          <button className="btn btn-ghost btn-icon" id="themeToggle" type="button" aria-label="Switch theme" title="Switch theme" onClick={(e) => toggleTheme(e)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 14.5A8.5 8.5 0 0 1 9.5 3a7 7 0 1 0 11.5 11.5Z" stroke="currentColor" strokeWidth="1.6"/></svg>
          </button>
          <button className="btn btn-primary" id="publishBtn" type="button" onClick={() => void handlePublishClick()}>{published ? 'Published' : 'Publish'}</button>
        </div>
      </header>

      <div className="workspace">
        {mobileNavOpen && <button className="mobile-nav-backdrop" aria-label="Close menu" onClick={() => setMobileNavOpen(false)} />}
        <aside className={`panel sidebar load-rise delay-1 ${mobileNavOpen ? 'mobile-open' : ''}`}>
          <button className="new-note" type="button" onClick={() => void createNewNote()}><span aria-hidden="true">+</span> New note</button>

          <div className="sidebar-actions">
            <button className="mini-btn" onClick={() => void createNewFolder()}>Folder</button>
            <button className="mini-btn" onClick={() => void createNewCanvas()}>Canvas</button>
            <button className="mini-btn" onClick={() => void openDailyNote()}>Daily</button>
            <button className="mini-btn" onClick={() => void refreshVault()}>Refresh</button>
          </div>

          <div className="nav-group">
            <div className="nav-label">Notes</div>
            {vaultPath ? (
              <div style={{maxHeight: 340, overflow:'auto'}}>
                <FileTree entries={entries} activePath={activePath} onOpen={(e)=>void openFile(e)} onToggle={(p)=>setExpanded(prev=>({...prev,[p]:!prev[p]}))} expanded={expanded} />
              </div>
            ) : <div className="muted" style={{padding:'8px 10px', fontSize:13}}>Open a vault to see files.</div>}
          </div>

          <div className="nav-group">
            <div className="nav-label">Workspace</div>
            <button className={`nav-item ${sideTab==='search'?'active':''}`} onClick={() => setSideTab('search')}><span className="nav-icon">⌕</span><span className="nav-text">Search</span></button>
            <button className={`nav-item ${activeTab?.kind==='settings'?'active':''}`} onClick={() => openSettings('Settings')}><span className="nav-icon">⚙</span><span className="nav-text">Settings</span></button>
            <button className={`nav-item ${activeTab?.kind==='sync' || settingsTab==='Sync' && activeTab?.kind==='settings' ?'active':''}`} onClick={() => openSettings('Sync')}><span className="nav-icon">↻</span><span className="nav-text">Sync</span></button>
            <button className={`nav-item ${settingsTab==='Publish' && activeTab?.kind==='settings' ?'active':''}`} onClick={() => openSettings('Publish')}><span className="nav-icon">↗</span><span className="nav-text">Publish</span></button>
            <button className={`nav-item ${settingsTab==='Collaborate' && activeTab?.kind==='settings' ?'active':''}`} onClick={() => openSettings('Collaborate')}><span className="nav-icon">◎</span><span className="nav-text">Collaborate</span></button>
            <button className={`nav-item ${settingsTab==='Plugins' && activeTab?.kind==='settings' ?'active':''}`} onClick={() => openSettings('Plugins')}><span className="nav-icon">◫</span><span className="nav-text">Plugins</span></button>
          </div>

          {sideTab === 'search' && (
            <div className="nav-group">
              <div className="nav-label">Search results</div>
              <input placeholder="Search notes..." value={query} onChange={e => void doSearch(e.target.value)} />
              <div style={{maxHeight:160, overflow:'auto'}}>
                {searchHits.slice(0,8).map((h) => <div key={`${h.path}-${h.line}`} className="search-hit" onClick={() => void openByPath(h.path)}><div className="hit-name">{h.name}</div><div className="hit-snippet">{h.snippet}</div></div>)}
              </div>
            </div>
          )}

          <div className="sidebar-spacer" />
          <div className="sidebar-note">
            <strong style={{color:'var(--text)', fontWeight:600}}>Local vault</strong><br />
            Your notes stay on this device. Links update as you write.
          </div>
        </aside>

        <main className="panel editor load-rise delay-2">
          {mainView()}
        </main>

        <aside className="panel right-panel load-rise delay-3" style={{display: rightOpen ? undefined : 'none'}}>
          <div className="panel-title"><div>Constellation</div><span>{Math.max(0, graphNodesForPanel.length - 1)} linked notes</span></div>
          <div className="graph-wrap">
            <Constellation nodes={graphNodesForPanel} activePath={activePath} onOpen={(p) => { void openByPath(p); setViewMode('write'); }} />
          </div>

          <div className="panel-title" style={{marginTop:4}}><div>Linked from</div></div>
          <div className="linked-list">
            {activeBacklinks.length > 0 ? activeBacklinks.slice(0, 5).map(p => (
              <button key={p} className="link-card" onClick={() => void openByPath(p)}>
                <h4>{baseName(p)}</h4>
                <p>Links to this note.</p>
              </button>
            )) : graphNodesForPanel.filter(n => n.id !== activePath).slice(0,3).map(n => (
              <button key={n.id} className="link-card" onClick={() => void openByPath(n.id)}>
                <h4>{n.label}</h4>
                <p>Open this note to explore its connections.</p>
              </button>
            ))}
            {graphNodesForPanel.length <= 1 && activeBacklinks.length === 0 && <div className="link-card" style={{cursor:'default'}}><h4>No links yet</h4><p>Add a [[wikilink]] to connect notes.</p></div>}
          </div>

          <div className="panel-title" style={{marginTop:4}}><div>Outline</div></div>
          <div className="linked-list">
            {outline.length > 0 ? outline.slice(0,6).map((h,i)=>(<div key={i} className="link-card" style={{cursor:'default'}}><p>{h}</p></div>)) : <div className="link-card" style={{cursor:'default'}}><p className="muted">Headings from the active note appear here.</p></div>}
          </div>
        </aside>
      </div>

      <footer className="statusbar load-rise delay-3">
        <div className="status-left">
          <span><span className="status-dot" style={{background: statusKind==='error' ? '#ff7b8a' : '#58D38C'}} />{statusKind==='error' ? 'Attention' : 'Synced'}</span>
          <span>{(activeContent.match(/\[\[[^\]]+\]\]/g) || []).length} links</span>
          <span className="muted">{status}</span>
        </div>
        <div className="status-right"><span>Markdown</span><span>UTF-8</span></div>
      </footer>

      <CommandPalette open={showPalette} commands={commands} onClose={() => setShowPalette(false)} />

      <div className="sparks" id="sparks" aria-hidden="true"></div>
      <Intro auto={settings.showIntro} />
    </div>
  );
}
