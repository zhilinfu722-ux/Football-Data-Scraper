import { DataSourceAdapter } from './types';
import { ApiFootballAdapter } from './ApiFootballAdapter';
import { FootballDataOrgAdapter } from './FootballDataOrgAdapter';
import { FootballChartsAdapter } from './FootballChartsAdapter';
import { QiuxiaoceAdapter } from './QiuxiaoceAdapter';
import { OpenLigaDBAdapter } from './OpenLigaDBAdapter';
import { TheSportsDBAdapter } from './TheSportsDBAdapter';
import { OpenFootballAdapter } from './OpenFootballAdapter';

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

  /**
   * Free-first priority order:
   * 1. football-data.org (free tier, primary)
   * 2. API-Football (if key present, quota-gated)
   * 3. OpenLigaDB (free German backup)
   * 4. FootballCharts (free 98-league breadth)
   * 5. TheSportsDB (free metadata/crests)
   * 6. OpenFootball (free static fixtures last-resort)
   */
  getPrimary(): DataSourceAdapter | undefined {
    const order = [
      'football-data.org',
      'API-Football',
      'OpenLigaDB',
      'FootballCharts',
      'TheSportsDB',
      'OpenFootball'
    ];
    for (const name of order) {
      const adapter = this.adapters.get(name);
      if (adapter && adapter.info.isActive) return adapter;
    }
    return undefined;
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

  // Free-first: football-data.org primary
  if (footballDataKey) {
    registry.register(new FootballDataOrgAdapter(footballDataKey));
  }

  // API-Football (paid, secondary)
  if (apiFootballKey) {
    registry.register(new ApiFootballAdapter(apiFootballKey));
  }

  // Free backups
  registry.register(new OpenLigaDBAdapter());
  registry.register(new FootballChartsAdapter());
  registry.register(new TheSportsDBAdapter());
  registry.register(new OpenFootballAdapter());

  // Chinese names
  registry.register(new QiuxiaoceAdapter());

  return registry;
}
