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
  try {
    await mkdir('', { baseDir: BaseDirectory.AppConfig, recursive: true });
    await writeTextFile(SETTINGS_FILE, raw, { baseDir: BaseDirectory.AppConfig });
  } catch {
    try { localStorage.setItem(SETTINGS_FILE, raw); } catch {}
  }
}
