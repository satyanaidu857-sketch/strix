import { describe, expect, it } from 'vitest';
import {
  buildSyncPayload,
  normalizeServerUrl,
  planPull,
  relativeVaultPath,
  syncHeaders,
  type SyncFile,
} from './sync';

describe('sync helpers', () => {
  it('normalises server URLs', () => {
    expect(normalizeServerUrl('  http://localhost:8787/// ')).toBe('http://localhost:8787');
  });

  it('adds a bearer token only when present', () => {
    expect(syncHeaders()).toEqual({ 'content-type': 'application/json' });
    expect(syncHeaders('secret')).toEqual({
      'content-type': 'application/json',
      authorization: 'Bearer secret',
    });
    expect(syncHeaders('   ')).toEqual({ 'content-type': 'application/json' });
  });

  it('computes vault-relative forward-slash paths', () => {
    expect(relativeVaultPath('C:\\Vault', 'C:\\Vault\\notes\\a.md')).toBe('notes/a.md');
    expect(relativeVaultPath('C:\\Vault\\', 'C:\\Vault\\a.md')).toBe('a.md');
    expect(relativeVaultPath('C:\\Vault', 'D:\\Other\\b.md')).toBe('D:/Other/b.md');
  });

  it('builds a stamped payload', () => {
    const payload = buildSyncPayload('Vault', [{ path: 'a.md', content: '# A' }]);
    expect(payload.vault).toBe('Vault');
    expect(payload.files).toHaveLength(1);
    expect(() => new Date(payload.updatedAt).toISOString()).not.toThrow();
  });
});

describe('planPull', () => {
  const incoming: SyncFile[] = [
    { path: 'new.md', content: 'new' },
    { path: 'same.md', content: 'same' },
    { path: 'conflict.md', content: 'server' },
  ];
  const local = { 'same.md': 'same', 'conflict.md': 'local' };

  it('splits new, unchanged and conflicting files', () => {
    const plan = planPull(incoming, local);
    expect(plan.toWrite.map((f) => f.path)).toEqual(['new.md']);
    expect(plan.unchanged).toBe(1);
    expect(plan.conflicts.map((f) => f.path)).toEqual(['conflict.md']);
  });

  it('supports a custom local key mapping', () => {
    const plan = planPull(
      incoming,
      { 'C:\\Vault\\same.md': 'same', 'C:\\Vault\\conflict.md': 'local' },
      (p) => `C:\\Vault\\${p}`,
    );
    expect(plan.conflicts.map((f) => f.path)).toEqual(['conflict.md']);
    expect(plan.toWrite.map((f) => f.path)).toEqual(['new.md']);
  });
});
