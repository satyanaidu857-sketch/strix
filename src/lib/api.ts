import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type { FileEntry, SearchHit } from './types';

export const api = {
  pickVault: () => invoke<string | null>('pick_vault'),
  pickFolder: () => open({ directory: true, multiple: false }) as Promise<string | null>,
  listVault: (vaultPath: string) => invoke<FileEntry[]>('list_vault', { vaultPath }),
  readNote: (path: string) => invoke<string>('read_note', { path }),
  writeNote: (path: string, content: string) => invoke<void>('write_note', { path, content }),
  createNote: (path: string, content?: string) => invoke<void>('create_note', { path, content }),
  createFolder: (path: string) => invoke<void>('create_folder', { path }),
  renamePath: (oldPath: string, newPath: string) => invoke<void>('rename_path', { oldPath, newPath }),
  deletePath: (path: string) => invoke<void>('delete_path', { path }),
  pathExists: (path: string) => invoke<boolean>('path_exists', { path }),
  searchVault: (vaultPath: string, query: string) => invoke<SearchHit[]>('search_vault', { vaultPath, query }),
  readBinary: (path: string) => invoke<number[]>('read_binary', { path }),
  writeBinary: (path: string, bytes: number[]) => invoke<void>('write_binary', { path, bytes }),
};

export function fileName(path: string): string {
  return path.split(/[/\\]/).pop() || path;
}

export function baseName(path: string): string {
  const n = fileName(path);
  return n.replace(/\.(md|canvas|txt)$/i, '');
}

export function joinPath(...parts: string[]): string {
  const cleaned = parts.filter(Boolean).map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, '') : p.replace(/^[\\/]+|[\\/]+$/g, '')));
  return cleaned.join('\\');
}

export function parentDir(path: string): string {
  const i = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
  return i <= 0 ? path : path.slice(0, i);
}

export function isMarkdown(path: string) { return /\.md$/i.test(path); }
export function isCanvas(path: string) { return /\.canvas$/i.test(path); }
export function isImage(path: string) { return /\.(png|jpg|jpeg|gif|svg|webp)$/i.test(path); }
