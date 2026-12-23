import { SupabaseClient } from '@supabase/supabase-js';

interface CacheEntry {
  key: string;
  value: any;
  expiresAt: number;
  source: string;
}

export class CacheService {
  private memoryCache: Map<string, CacheEntry> = new Map();
  private defaultTtl: number;
  private supabase: SupabaseClient;

  constructor(supabase: SupabaseClient, defaultTtl: number = 3600) {
    this.supabase = supabase;
    this.defaultTtl = defaultTtl;
  }

  get(key: string): any | null {
    const entry = this.memoryCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryCache.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: any, ttlSeconds?: number, source?: string): void {
    const ttl = ttlSeconds ?? this.defaultTtl;
    this.memoryCache.set(key, {
      key,
      value,
      expiresAt: Date.now() + ttl * 1000,
      source: source || 'unknown'
    });
  }

  has(key: string): boolean {
    return this.get(key) !== null;
  }

  delete(key: string): void {
    this.memoryCache.delete(key);
  }

  invalidateBySource(source: string): void {
    for (const [key, entry] of this.memoryCache) {
      if (entry.source === source) {
        this.memoryCache.delete(key);
      }
    }
  }

  clear(): void {
    this.memoryCache.clear();
  }

  size(): number {
    return this.memoryCache.size;
  }

  async persistToDb(key: string, value: any, source: string): Promise<void> {
    try {
      await this.supabase.from('api_cache').upsert({
        cache_key: key,
        cache_value: JSON.stringify(value),
        source,
        expires_at: new Date(Date.now() + this.defaultTtl * 1000).toISOString()
      }, { onConflict: 'cache_key' });
    } catch {
      // DB cache is best-effort
    }
  }

  async loadFromDb(key: string): Promise<any | null> {
    try {
      const { data, error } = await this.supabase
        .from('api_cache')
        .select('cache_value, expires_at')
        .eq('cache_key', key)
        .single();

      if (error || !data) return null;

      const expiresAt = new Date(data.expires_at).getTime();
      if (Date.now() > expiresAt) {
        await this.supabase.from('api_cache').delete().eq('cache_key', key);
        return null;
      }

      return JSON.parse(data.cache_value);
    } catch {
      return null;
    }
  }
}
