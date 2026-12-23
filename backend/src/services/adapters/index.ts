import { DataSourceAdapter } from './types';
import { ApiFootballAdapter } from './ApiFootballAdapter';
import { FootballDataOrgAdapter } from './FootballDataOrgAdapter';
import { FootballChartsAdapter } from './FootballChartsAdapter';
import { QiuxiaoceAdapter } from './QiuxiaoceAdapter';

export class AdapterRegistry {
  private adapters: Map<string, DataSourceAdapter> = new Map();
  private order: string[] = [];

  register(adapter: DataSourceAdapter): void {
    if (!this.adapters.has(adapter.info.name)) {
      this.adapters.set(adapter.info.name, adapter);
      this.order.push(adapter.info.name);
    }
  }

  get(name: string): DataSourceAdapter | undefined {
    return this.adapters.get(name);
  }

  getPrimary(): DataSourceAdapter | undefined {
    // Try API-Football first, then football-data.org
    return this.adapters.get('API-Football') || this.adapters.get('football-data.org');
  }

  getAll(): DataSourceAdapter[] {
    return this.order.map(name => this.adapters.get(name)!).filter(Boolean);
  }

  getActiveAdapters(): DataSourceAdapter[] {
    return this.getAll().filter(a => a.info.isActive);
  }

  getByFrequency(freq: 'high' | 'mid' | 'low'): DataSourceAdapter[] {
    return this.getAll().filter(a => a.info.frequency === freq);
  }
}

export function createDefaultRegistry(apiFootballKey?: string, footballDataKey?: string): AdapterRegistry {
  const registry = new AdapterRegistry();

  if (apiFootballKey) {
    registry.register(new ApiFootballAdapter(apiFootballKey));
  }

  if (footballDataKey) {
    registry.register(new FootballDataOrgAdapter(footballDataKey));
  }

  registry.register(new FootballChartsAdapter());
  registry.register(new QiuxiaoceAdapter());

  return registry;
}
