export type SyncFile = {
  path: string;
  content: string;
  /** ISO timestamp of the local file, when known */
  updatedAt?: string;
};

export type SyncPayload = {
  vault: string;
  updatedAt: string;
  files: SyncFile[];
};

export type SyncSnapshot = {
  vault: string;
  updatedAt: string;
  files: SyncFile[];
};

export function normalizeServerUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/** Bearer token plus JSON headers; empty tokens are simply omitted. */
export function syncHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const t = (token || '').trim();
  if (t) headers.authorization = `Bearer ${t}`;
  return headers;
}

/** Path relative to the vault, normalised to forward slashes for the wire. */
export function relativeVaultPath(vaultPath: string, filePath: string): string {
  const base = vaultPath.replace(/[\\/]+$/, '');
  if (filePath.toLowerCase().startsWith(base.toLowerCase())) {
    return filePath.slice(base.length).replace(/^[\\/]+/, '').replace(/\\/g, '/');
  }
  return filePath.replace(/\\/g, '/');
}

export function buildSyncPayload(vault: string, files: SyncFile[]): SyncPayload {
  return { vault, updatedAt: new Date().toISOString(), files };
}

export type PullPlan = {
  toWrite: SyncFile[];
  unchanged: number;
  /** files the server wants to overwrite although local content is newer */
  conflicts: SyncFile[];
};

/**
 * Decide what a pull would change. When the caller knows local content we
 * avoid touching identical files and flag same-path divergence as a conflict
 * instead of silently overwriting the user's vault.
 */
export function planPull(
  incoming: SyncFile[],
  local: Record<string, string>,
  key: (wirePath: string) => string = (p) => p,
): PullPlan {
  const plan: PullPlan = { toWrite: [], unchanged: 0, conflicts: [] };
  for (const f of incoming) {
    const localPath = key(f.path);
    const current = local[localPath];
    if (current === undefined) {
      plan.toWrite.push(f);
    } else if (current === f.content) {
      plan.unchanged += 1;
    } else {
      plan.conflicts.push(f);
    }
  }
  return plan;
}
