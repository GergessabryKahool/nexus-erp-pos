/**
 * In-Memory High-Performance TTL Cache
 * Provides sub-millisecond caching for database queries, license state, and reference catalogs.
 */

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
  tag?: string;
};

class MemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private maxEntries: number;

  constructor(maxEntries = 5000) {
    this.maxEntries = maxEntries;
  }

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number, tag?: string): void {
    if (this.store.size >= this.maxEntries) {
      // Evict expired or oldest entries
      const now = Date.now();
      let evicted = 0;
      for (const [k, v] of this.store) {
        if (v.expiresAt <= now) {
          this.store.delete(k);
          evicted++;
        }
      }
      if (evicted === 0) {
        // Evict first 100 entries if none expired
        const keys = Array.from(this.store.keys()).slice(0, 100);
        for (const k of keys) this.store.delete(k);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + Math.max(100, ttlMs),
      tag,
    });
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  invalidateTag(tag: string): void {
    for (const [key, entry] of this.store) {
      if (entry.tag === tag || key.startsWith(`${tag}:`)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }

  async getOrSet<T>(key: string, fetcher: () => Promise<T>, ttlMs: number, tag?: string): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) {
      return cached;
    }
    const fresh = await fetcher();
    this.set(key, fresh, ttlMs, tag);
    return fresh;
  }
}

// Global singleton instance across Next.js re-evaluations
declare global {
  // eslint-disable-next-line no-var
  var __gergesMemoryCache: MemoryCache | undefined;
}

export function getMemoryCache(): MemoryCache {
  if (!global.__gergesMemoryCache) {
    global.__gergesMemoryCache = new MemoryCache();
  }
  return global.__gergesMemoryCache;
}

export const memoryCache = getMemoryCache();
