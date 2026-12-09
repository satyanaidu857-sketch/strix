export type FileEntry = {
  name: string;
  path: string;
  is_dir: boolean;
  children?: FileEntry[] | null;
};

export type SearchHit = {
  path: string;
  name: string;
  line: number;
  snippet: string;
};

export type NoteIndex = {
  path: string;
  name: string;
  title: string;
  links: string[];
  tags: string[];
  headings: string[];
};

export type TabKind = 'note' | 'canvas' | 'graph' | 'settings' | 'publish' | 'sync' | 'collab' | 'plugins';

export type Tab = {
  id: string;
  path?: string;
  title: string;
  kind: TabKind;
};

export type CanvasNode = {
  id: string;
  type: 'text' | 'file';
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  file?: string;
  color?: string;
};

export type CanvasEdge = {
  id: string;
  fromNode: string;
  toNode: string;
  label?: string;
};

export type CanvasData = {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
};

export type PluginManifest = {
  id: string;
  name: string;
  version: string;
  description?: string;
  entry: string; // js file relative to plugin folder
  enabled?: boolean;
};

export type AppSettings = {
  theme: 'dark' | 'light' | 'oled';
  vaultPath: string | null;
  dailyNotesFolder: string;
  templatesFolder: string;
  syncServerUrl: string;
  syncToken: string;
  collabServerUrl: string;
  publishDir: string;
  autoSaveMs: number;
  showPreview: boolean;
  motion: 'system' | 'full' | 'reduced';
  motionSpeed: 'instant' | 'fast' | 'cinematic';
  uiScale: 'compact' | 'default' | 'large' | '4k';
  editorFontSize: number;
  starDensity: 'off' | 'subtle' | 'normal' | 'dense';
  solidPanels: boolean;
  pointerFx: boolean;
  showIntro: boolean;
};
