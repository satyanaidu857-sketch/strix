export type PluginCapability =
  | 'notes:read'
  | 'notes:write'
  | 'commands'
  | 'ui';

export const PLUGIN_CAPABILITIES: PluginCapability[] = ['notes:read', 'notes:write', 'commands', 'ui'];

export type PluginManifest = {
  id: string;
  name: string;
  version: string;
  description?: string;
  entry: string;
  apiVersion: 2;
  enabled: boolean;
  capabilities: PluginCapability[];
};

export type PluginNote = { path: string; name: string; content: string };

export type PluginCommand = {
  id: string;
  title: string;
  run: () => void | Promise<void>;
};

export type PluginApi = {
  version: 2;
  app: { name: 'STRIX'; version: string };
  capabilities: PluginCapability[];
  notify: (message: string) => void;
  listNotes: () => { path: string; name: string }[];
  getActiveNote: () => { path: string; content: string } | null;
  insertText: (text: string) => boolean;
  registerCommand: (id: string, title: string, run: () => void | Promise<void>) => boolean;
  on: (event: 'save' | 'open', handler: (path: string) => void) => () => void;
};

export type PluginModule = {
  activate?: (api: PluginApi) => void | Promise<void>;
  deactivate?: () => void | Promise<void>;
};

const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/i;

/** Validate a raw manifest.json. Returns a copy with defaults applied. */
export function validateManifest(raw: unknown): { ok: true; manifest: PluginManifest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'manifest.json must be an object' };
  const m = raw as Record<string, unknown>;
  const id = typeof m.id === 'string' ? m.id.trim() : '';
  if (!ID_RE.test(id)) return { ok: false, error: 'manifest.id must be 2-64 chars: letters, digits, . _ -' };
  const name = typeof m.name === 'string' && m.name.trim() ? m.name.trim() : id;
  const version = typeof m.version === 'string' && m.version.trim() ? m.version.trim() : '0.1.0';
  const entry = typeof m.entry === 'string' && m.entry.trim() ? m.entry.trim() : 'main.js';
  if (/[\\/]\.\.|[\\/]|^\.\./.test(entry) && entry !== 'main.js') {
    // entry may be nested, but must stay inside the plugin folder
    if (entry.split(/[\\/]/).includes('..')) return { ok: false, error: 'manifest.entry must stay inside the plugin folder' };
  }
  const apiVersion = m.apiVersion === 1 ? 2 : 2; // v1 manifests are read with v2 defaults
  const enabled = m.enabled !== false;
  const capsRaw = Array.isArray(m.capabilities) ? m.capabilities : ['notes:read', 'ui'];
  const capabilities = capsRaw
    .filter((c): c is PluginCapability => typeof c === 'string' && (PLUGIN_CAPABILITIES as string[]).includes(c))
    .filter((c, i, arr) => arr.indexOf(c) === i);
  return {
    ok: true,
    manifest: {
      id,
      name,
      version,
      description: typeof m.description === 'string' ? m.description : undefined,
      entry,
      apiVersion,
      enabled,
      capabilities: capabilities.length ? capabilities : ['notes:read'],
    },
  };
}

export function hasCapability(manifest: PluginManifest, cap: PluginCapability): boolean {
  return manifest.capabilities.includes(cap);
}

/**
 * Import plugin code as an ES module from a blob URL. This keeps plugins out
 * of the app bundle and gives them a module scope; it is still trusted code,
 * so the UI must warn users before loading a vault that ships plugins.
 */
export async function importPluginModule(code: string, id: string): Promise<PluginModule> {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try {
    const mod = (await import(/* @vite-ignore */ url)) as PluginModule;
    return mod;
  } catch (e) {
    throw new Error(`Plugin "${id}" failed to load: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A safe starter plugin for the scaffold action. */
export function starterPlugin(id: string): { manifest: PluginManifest; code: string } {
  return {
    manifest: {
      id,
      name: id,
      version: '0.1.0',
      description: 'Sample STRIX v3 plugin',
      entry: 'main.js',
      apiVersion: 2,
      enabled: true,
      capabilities: ['notes:read', 'commands', 'ui'],
    },
    code: `export function activate(api) {
  api.notify('Sample plugin activated. Notes: ' + api.listNotes().length);
  if (api.capabilities.includes('commands')) {
    api.registerCommand('sample.hello', 'Sample: say hello', () => api.notify('Hello from ' + api.app.name));
  }
}
export function deactivate() {}
`,
  };
}
