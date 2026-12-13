// Tenant-scoped cache keys. The scope is the active organization, so switching
// organizations can never read another tenant's cached rows. A platform admin
// with no active organization gets a per-user scope for cross-org screens; a
// signed-out session gets no scope at all and therefore no cache read or write.

export interface CacheSessionIdentity {
  orgId: string | null;
  userId: string;
}

export function cacheScopeFor(session: CacheSessionIdentity | null): string | null {
  if (!session) return null;
  const orgId = session.orgId?.trim();
  if (orgId) return orgId;
  const userId = session.userId?.trim();
  return userId ? `user:${userId}` : null;
}

export function scopedCacheKey(scope: string | null, key: string): string | null {
  const value = scope?.trim();
  if (!value || !key) return null;
  return `${value}:${key}`;
}

export function cacheScopePrefix(scope: string | null): string | null {
  const value = scope?.trim();
  if (!value) return null;
  return `${value}:`;
}

export function isKeyInScope(key: string, scope: string | null): boolean {
  const prefix = cacheScopePrefix(scope);
  return Boolean(prefix && key.startsWith(prefix));
}
