import { describe, expect, it } from 'vitest';
import { hasCapability, starterPlugin, validateManifest } from './plugins';

describe('validateManifest', () => {
  it('accepts a minimal manifest with defaults', () => {
    const out = validateManifest({ id: 'sample-plugin', name: 'Sample' });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.manifest.apiVersion).toBe(2);
    expect(out.manifest.enabled).toBe(true);
    expect(out.manifest.entry).toBe('main.js');
    expect(out.manifest.capabilities).toEqual(['notes:read', 'ui']);
  });

  it('normalises and de-duplicates capabilities', () => {
    const out = validateManifest({
      id: 'caps',
      capabilities: ['notes:read', 'notes:read', 'bogus', 'commands', 42],
      enabled: false,
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.manifest.capabilities).toEqual(['notes:read', 'commands']);
    expect(out.manifest.enabled).toBe(false);
  });

  it('rejects invalid ids and traversal in the entry path', () => {
    expect(validateManifest(null).ok).toBe(false);
    expect(validateManifest({ id: 'x' }).ok).toBe(false);
    expect(validateManifest({ id: '../evil' }).ok).toBe(false);
    expect(validateManifest({ id: 'ok-id', entry: '../../evil.js' }).ok).toBe(false);
  });

  it('allows nested entry paths inside the plugin folder', () => {
    const out = validateManifest({ id: 'nested', entry: 'dist/main.js' });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.manifest.entry).toBe('dist/main.js');
  });
});

describe('capabilities and scaffold', () => {
  it('checks capabilities on a validated manifest', () => {
    const out = validateManifest({ id: 'caps', capabilities: ['notes:read', 'commands'] });
    if (!out.ok) throw new Error('expected valid manifest');
    expect(hasCapability(out.manifest, 'notes:read')).toBe(true);
    expect(hasCapability(out.manifest, 'notes:write')).toBe(false);
  });

  it('ships a starter plugin whose manifest validates', () => {
    const sample = starterPlugin('my-plugin');
    const out = validateManifest(sample.manifest);
    expect(out.ok).toBe(true);
    expect(sample.code).toContain('export function activate');
    expect(sample.manifest.apiVersion).toBe(2);
  });
});
