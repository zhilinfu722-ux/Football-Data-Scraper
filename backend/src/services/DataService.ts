import { SupabaseClient } from '@supabase/supabase-js';
import axios from 'axios';
import winston from 'winston';
import moment from 'moment';
import { League, Team, Match, SUPPORTED_LEAGUES, LeagueConfig } from '../types';
import { AdapterRegistry, createDefaultRegistry } from './adapters';
import { DataSourceAdapter } from './adapters/types';
import { CacheService } from './CacheService';
import { getChineseName } from '../data/chineseNames';

export class DataService {
  private supabase: SupabaseClient;
  private logger: winston.Logger;
  private registry: AdapterRegistry;
  private cache: CacheService;

  constructor(supabase: SupabaseClient, logger: winston.Logger) {
    this.supabase = supabase;
    this.logger = logger;
    const apiFootballKey = process.env.API_FOOTBALL_KEY || '';
    const footballDataKey = process.env.FOOTBALL_DATA_API_KEY || '';
    this.registry = createDefaultRegistry(apiFootballKey, footballDataKey);
    this.cache = new CacheService(supabase, 3600);

    if (!apiFootballKey && !footballDataKey) {
      this.logger.warn('No primary API key found (API_FOOTBALL_KEY or FOOTBALL_DATA_API_KEY); primary adapter disabled');
    }
  }

  getRegistry(): AdapterRegistry {
    return this.registry;
  }

  getCache(): CacheService {
    return this.cache;
  }

  async initialize(): Promise<void> {
    this.logger.info('Initializing DataService...');
    this.logger.info(`Registered adapters: ${this.registry.getAll().map(a => a.info.name).join(', ')}`);
  }

  private async createTables(): Promise<void> {
    this.logger.info('Tables should be created via Supabase migrations');
  }

  async updateAllData(): Promise<void> {
    this.logger.info('Starting full data update...');
    try {
      const primary = this.registry.getPrimary();
      if (primary) {
        for (const league of SUPPORTED_LEAGUES) {
          if (league.active) {
            await this.updateLeagueData(league, primary);
            await this.delay(7000);
          }
        }
      }

      const secondary = this.registry.get('FootballCharts');
      if (secondary && secondary.info.isActive) {
        await this.updateFromAdapter(secondary, 'mid');
      }

      const tertiary = this.registry.get('Qiuxiaoce');
      if (tertiary && tertiary.info.isActive) {
        await this.refreshChineseNames(tertiary);
      }

      this.cache.invalidateBySource('api-football');
      this.logger.info('Full data update completed');
    } catch (error) {
      this.logger.error('Failed to update all data:', error);
      throw error;
    }
  }

  async updateLeagueData(league: LeagueConfig, adapter?: DataSourceAdapter): Promise<void> {
    this.logger.info(`Updating data for ${league.name}...`);
    const source = adapter || this.registry.getPrimary();
    if (!source) {
      this.logger.error('No adapter available for league update');
      return;
    }

    try {
      const currentSeason = new Date().getFullYear();
      await this.updateLeagueInfo(league, currentSeason, source);
      await this.updateTeams(league.apiId, currentSeason, source);
      const fromDate = moment().subtract(30, 'days').format('YYYY-MM-DD');
      const toDate = moment().add(30, 'days').format('YYYY-MM-DD');
      await this.updateMatches(league.apiId, currentSeason, fromDate, toDate, source);
      this.logger.info(`Data update completed for ${league.name}`);
    } catch (error) {
      this.logger.error(`Failed to update data for ${league.name}:`, error);
    }
  }

  private async updateFromAdapter(adapter: DataSourceAdapter, frequency: 'high' | 'mid' | 'low'): Promise<void> {
    this.logger.info(`Updating data from ${adapter.info.name} (${frequency} frequency)...`);
    try {
      const season = new Date().getFullYear();
      const cacheKey = `${adapter.info.name}:leagues:${season}`;

      if (this.cache.has(cacheKey)) {
        this.logger.info(`Cache hit for ${adapter.info.name} leagues`);
        return;
      }

      const leagues = await adapter.fetchLeagues(season);
      if (leagues.length > 0) {
        await this.upsertLeagues(leagues);
        this.cache.set(cacheKey, leagues, 21600, adapter.info.name);
        this.logger.info(`Upserted ${leagues.length} leagues from ${adapter.info.name}`);
      }

      await this.cache.persistToDb(cacheKey, leagues, adapter.info.name);
    } catch (error) {
      this.logger.error(`Failed to update from ${adapter.info.name}:`, error);
    }
  }

  private async refreshChineseNames(adapter: DataSourceAdapter): Promise<void> {
    this.logger.info(`Refreshing Chinese name mappings from ${adapter.info.name}...`);
    try {
      if (adapter.fetchChineseNames) {
        const mapping = await adapter.fetchChineseNames();
        this.logger.info(`Loaded ${Object.keys(mapping).length} Chinese name mappings from ${adapter.info.name}`);
      }
    } catch (error) {
      this.logger.error(`Failed to refresh Chinese names from ${adapter.info.name}:`, error);
    }
  }

  private async updateLeagueInfo(league: LeagueConfig, season: number, adapter: DataSourceAdapter): Promise<void> {
    try {
      const cacheKey = `${adapter.info.name}:leagues:${league.apiId}:${season}`;
      if (this.cache.has(cacheKey)) {
        return;
      }

      const leagues = await adapter.fetchLeagues(season);
      const match = leagues.find(l => l.originId === String(league.apiId));
      if (match) {
        const leagueInfo: Partial<League> = {
          name: match.name,
          name_zh: match.name_zh,
          country: match.country,
          logo: match.logo,
          flag: match.flag,
          season,
          round: match.round,
          source: match.source,
          origin_id: match.originId
        };
        const { error } = await this.supabase.from('leagues').upsert([leagueInfo], { onConflict: 'id' });
        if (error) this.logger.error(`Failed to upsert league ${league.name}:`, error);
      }
      this.cache.set(cacheKey, leagues, 3600, adapter.info.name);
    } catch (error) {
      this.logger.error(`Failed to update league info for ${league.name}:`, error);
    }
  }

  private async updateTeams(leagueId: number, season: number, adapter: DataSourceAdapter): Promise<void> {
    try {
      const cacheKey = `${adapter.info.name}:teams:${leagueId}:${season}`;
      if (this.cache.has(cacheKey)) {
      return;
      }

      const teams = await adapter.fetchTeams(leagueId, season);
      for (const team of teams) {
        const teamInfo: Partial<Team> = {
          name: team.name,
          name_zh: team.name_zh,
          code: team.code,
          country: team.country,
          founded: team.founded,
          national: team.national,
          logo: team.logo,
          venue_id: team.venueId || null,
          source: team.source,
          origin_id: team.originId
        };
        const { error } = await this.supabase.from('teams').upsert([teamInfo], { onConflict: 'source,origin_id' });
        if (error) this.logger.error(`Failed to upsert team ${team.name}:`, error);
      }
      this.cache.set(cacheKey, teams, 3600, adapter.info.name);
    } catch (error) {
      this.logger.error(`Failed to update teams for league ${leagueId}:`, error);
    }
  }

  private async updateMatches(leagueId: number, season: number, fromDate: string, toDate: string, adapter: DataSourceAdapter): Promise<void> {
    try {
      const cacheKey = `${adapter.info.name}:matches:${leagueId}:${season}:${fromDate}:${toDate}`;
      if (this.cache.has(cacheKey)) {
      return;
      }

      const matches = await adapter.fetchMatches(leagueId, season, fromDate, toDate);

      // Build name->id map for teams in this league
      const { data: existingTeams } = await this.supabase.from('teams').select('id,name');
      const nameToId = new Map<string, number>();
      if (existingTeams) {
        for (const t of existingTeams) {
          nameToId.set(t.name.toLowerCase(), t.id);
        }
      }

      for (const match of matches) {
        const homeTeamId = nameToId.get(match.homeTeamName?.toLowerCase() || '') || 0;
        const awayTeamId = nameToId.get(match.awayTeamName?.toLowerCase() || '') || 0;

        const matchInfo: Partial<Match> = {
          date: match.date,
          league_id: leagueId,
          home_team_id: homeTeamId || null,
          away_team_id: awayTeamId || null,
          home_goals: match.homeGoals,
          away_goals: match.awayGoals,
          status: match.status as Match['status'],
          source: match.source,
          origin_id: match.originId
        };
        const { error } = await this.supabase.from('matches').upsert([matchInfo], { onConflict: 'source,origin_id' });
        if (error) this.logger.error(`Failed to upsert match ${match.originId}:`, error);
      }
      this.cache.set(cacheKey, matches, 1800, adapter.info.name);
    } catch (error) {
      this.logger.error(`Failed to update matches for league ${leagueId}:`, error);
    }
  }

  private async upsertLeagues(leagues: any[]): Promise<void> {
    for (const league of leagues) {
      const leagueInfo: Partial<League> = {
        name: league.name,
        name_zh: league.name_zh,
        country: league.country,
        logo: league.logo,
        flag: league.flag,
        season: league.season,
        round: league.round,
        source: league.source,
        origin_id: league.originId
      };
      const { error } = await this.supabase.from('leagues').upsert([leagueInfo], { onConflict: 'id' });
      if (error) this.logger.error(`Failed to upsert league ${league.name}:`, error);
    }
  }

  async getUpcomingMatches(hours: number = 48): Promise<Match[]> {
    try {
      const fromDate = new Date().toISOString();
      const toDate = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
      const { data, error } = await this.supabase
        .from('matches')
        .select(`*, home_team:teams!home_team_id(*), away_team:teams!away_team_id(*), league:leagues(*)`)
        .gte('date', fromDate)
        .lte('date', toDate)
        .eq('status', 'SCHEDULED')
        .order('date', { ascending: true });
      if (error) { this.logger.error('Failed to get upcoming matches:', error); return []; }
      return data || [];
    } catch (error) {
      this.logger.error('Failed to get upcoming matches:', error);
      return [];
    }
  }

  async getTeamStatistics(teamId: number, lastMatches: number = 10): Promise<any> {
    try {
      const { data, error } = await this.supabase
        .from('matches')
        .select(`*, home_team:teams!home_team_id(*), away_team:teams!away_team_id(*), match_statistics(*)`)
        .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
        .eq('status', 'FINISHED')
        .order('date', { ascending: false })
        .limit(lastMatches);
      if (error) { this.logger.error(`Failed to get team statistics for team ${teamId}:`, error); return null; }
      return data;
    } catch (error) {
      this.logger.error(`Failed to get team statistics for team ${teamId}:`, error);
      return null;
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
