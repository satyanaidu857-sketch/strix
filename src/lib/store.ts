import { readTextFile, writeTextFile, exists, mkdir, BaseDirectory } from '@tauri-apps/plugin-fs';
import type { AppSettings } from './types';

const SETTINGS_FILE = 'strix-settings.json';
export const defaultSettings: AppSettings = {
  theme: 'dark',
  vaultPath: null,
  dailyNotesFolder: 'Daily Notes',
  templatesFolder: 'Templates',
  syncServerUrl: 'http://localhost:8787',
  syncToken: '',
  collabServerUrl: 'ws://localhost:8787/collab',
  publishDir: 'publish',
  autoSaveMs: 800,
  showPreview: false,
  motion: 'full',
  motionSpeed: 'instant',
  uiScale: 'default',
  editorFontSize: 15.5,
  starDensity: 'normal',
  solidPanels: false,
  pointerFx: true,
  showIntro: true,
};

export async function loadSettings(): Promise<AppSettings> {
  try {
    const ok = await exists(SETTINGS_FILE, { baseDir: BaseDirectory.AppConfig });
    if (!ok) return { ...defaultSettings };
    const raw = await readTextFile(SETTINGS_FILE, { baseDir: BaseDirectory.AppConfig });
    return { ...defaultSettings, ...JSON.parse(raw) };
  } catch {
    // fallback to localStorage when running in web dev
    try {
      const raw = localStorage.getItem(SETTINGS_FILE);
      if (raw) return { ...defaultSettings, ...JSON.parse(raw) };
    } catch {}
    return { ...defaultSettings };
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const raw = JSON.stringify(settings, null, 2);
  // Mirror to localStorage so the pre-paint script can apply theme/motion early.
  try {
    localStorage.setItem(SETTINGS_FILE, raw);
  } catch {
    /* storage may be unavailable */
  }
  try {
    await mkdir('', { baseDir: BaseDirectory.AppConfig, recursive: true });
    await writeTextFile(SETTINGS_FILE, raw, { baseDir: BaseDirectory.AppConfig });
  } catch {
    try { localStorage.setItem(SETTINGS_FILE, raw); } catch {}
  }
}
