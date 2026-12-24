import { SupabaseClient } from '@supabase/supabase-js';
import axios from 'axios';
import winston from 'winston';
import moment from 'moment';
import { League, Team, Match, SUPPORTED_LEAGUES, LeagueConfig } from '../types';
import { AdapterRegistry, createDefaultRegistry } from './adapters';
import { DataSourceAdapter } from './adapters/types';
import { CacheService } from './CacheService';
import { getChineseName } from '../data/chineseNames';

export interface SyncSourceResult {
  source: string;
  success: boolean;
  leaguesUpdated: number;
  teamsUpdated: number;
  matchesUpdated: number;
  skipReason: string | null;
  error: string | null;
  httpStatus: number | null;
  rateLimitRemaining: number | null;
  timestamp: string;
}

export interface SyncStatus {
  lastRun: string | null;
  lastRunSuccess: boolean | null;
  source: string | null;
  leaguesUpdated: number;
  teamsUpdated: number;
  matchesUpdated: number;
  error: string | null;
  lastSuccessRun: string | null;
  sourceResults: SyncSourceResult[];
  totalTeamsInDb: number | null;
  totalMatchesInDb: number | null;
  upcoming48hCount: number | null;
}

export class DataService {
  private supabase: SupabaseClient;
  private logger: winston.Logger;
  private registry: AdapterRegistry;
  private cache: CacheService;

  // Map SUPPORTED_LEAGUES.id -> leagues table id (from footballcharts sync)
  private static readonly LEAGUE_ID_MAP: Record<number, number> = {
    1: 65,   // Premier League -> 英格兰超级联赛
    2: 86,   // La Liga -> 西班牙甲级联赛
    3: 44,   // Serie A -> 意大利甲级联赛
    4: 31,   // Bundesliga -> 德国甲级联赛
    5: 27,   // Ligue 1 -> 法国甲级联赛
    6: 9,    // Brasileirão -> 巴西甲级联赛
    7: 95,   // Champions League -> 欧洲冠军联赛
    8: 114,  // Club World Cup -> FIFA World Cup
    9: 25,   // Veikkausliiga -> 芬兰超级联赛
    10: 60,  // Eliteserien -> 挪威超级联赛
    11: 88,  // Allsvenskan -> 瑞典超级联赛
  };

  /** Resolve correct leagues table id from SUPPORTED_LEAGUES id */
  private resolveLeagueId(leagueId: number): number {
    return DataService.LEAGUE_ID_MAP[leagueId] || leagueId;
  }

  // In-memory sync status (most recent run)
  private syncStatus: SyncStatus = {
    lastRun: null,
    lastRunSuccess: null,
    source: null,
    leaguesUpdated: 0,
    teamsUpdated: 0,
    matchesUpdated: 0,
    error: null,
    lastSuccessRun: null,
    sourceResults: [],
    totalTeamsInDb: null,
    totalMatchesInDb: null,
    upcoming48hCount: null,
  };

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

  getSyncStatus(): SyncStatus {
    return { ...this.syncStatus };
  }

  private setSyncStatus(partial: Partial<SyncStatus>): void {
    this.syncStatus = { ...this.syncStatus, ...partial, lastRun: new Date().toISOString() };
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
    let leaguesUpdated = 0;
    let teamsUpdated = 0;
    let matchesUpdated = 0;
    let usedSource: string | null = null;
    let lastError: string | null = null;
    const sourceResults: SyncSourceResult[] = [];
    const season = new Date().getFullYear();
    const fromDate = moment().subtract(30, 'days').format('YYYY-MM-DD');
    const toDate = moment().add(30, 'days').format('YYYY-MM-DD');

    // Per-league fallback: for each league, try sources in priority order until one returns data
    const sourceOrder = this.registry.getActiveAdapters();

    for (const league of SUPPORTED_LEAGUES) {
      if (!league.active) continue;

      let leagueTeams = 0;
      let leagueMatches = 0;
      let leagueSource: string | null = null;
      const perLeagueResults: SyncSourceResult[] = [];

      for (const adapter of sourceOrder) {
        if (!adapter.info.isActive) continue;

        // API-Football quota gate
        if (adapter.info.name === 'API-Football' && adapter.hasQuota && !adapter.hasQuota()) {
          perLeagueResults.push({ source: adapter.info.name, success: false, leaguesUpdated: 0, teamsUpdated: 0, matchesUpdated: 0, skipReason: 'quota exhausted', error: null, httpStatus: null, rateLimitRemaining: null, timestamp: new Date().toISOString() });
          continue;
        }

        const adapterResult: SyncSourceResult = {
          source: adapter.info.name, success: false, leaguesUpdated: 0, teamsUpdated: 0, matchesUpdated: 0,
          skipReason: null, error: null, httpStatus: null, rateLimitRemaining: null,
          timestamp: new Date().toISOString(),
        };

        try {
          this.logger.info(`[${league.name}] trying ${adapter.info.name}...`);

          // Try teams
          let teams: any[] = [];
          try {
            teams = await adapter.fetchTeams(league.apiId, season);
          } catch (e) {
            adapterResult.skipReason = `teams failed: ${e instanceof Error ? e.message : String(e)}`;
          }

          // Try matches
          let matches: any[] = [];
          try {
            matches = await adapter.fetchMatches(league.apiId, season, fromDate, toDate);
          } catch (e) {
            if (adapterResult.skipReason) adapterResult.skipReason += `; matches failed: ${e instanceof Error ? e.message : String(e)}`;
            else adapterResult.skipReason = `matches failed: ${e instanceof Error ? e.message : String(e)}`;
          }

          adapterResult.teamsUpdated = teams.length;
          adapterResult.matchesUpdated = matches.length;

          this.logger.info(`[${league.name}] ${adapter.info.name}: teams=${teams.length} matches=${matches.length}`);

          // If this source returned any data, use it and stop trying further sources for this league
          if (teams.length > 0 || matches.length > 0) {
            // Upsert teams
            for (const team of teams) {
              const teamInfo: Partial<Team> = {
                name: team.name,
                name_zh: team.name_zh || getChineseName(team.name),
                code: team.code, country: team.country, founded: team.founded,
                national: team.national, logo: team.logo, venue_id: team.venueId || null,
                source: team.source, origin_id: team.originId,
                league_id: this.resolveLeagueId(league.id),
              };
              const { error } = await this.supabase.from('teams').upsert([teamInfo], { onConflict: 'source,origin_id' });
              if (error) this.logger.error(`Failed to upsert team ${team.name}:`, error);
            }

            // Upsert matches
            const { data: existingTeams } = await this.supabase.from('teams').select('id,name');
            const nameToId = new Map<string, number>();
            if (existingTeams) for (const t of existingTeams) nameToId.set(t.name.toLowerCase(), t.id);

            for (const match of matches) {
              if (!match.homeTeamName || !match.awayTeamName) continue;
              const homeTeamId = nameToId.get(match.homeTeamName.toLowerCase()) || 0;
              const awayTeamId = nameToId.get(match.awayTeamName.toLowerCase()) || 0;
              const matchInfo: Partial<Match> = {
                date: match.date, league_id: this.resolveLeagueId(league.id),
                home_team_id: homeTeamId || null, away_team_id: awayTeamId || null,
                home_goals: match.homeGoals, away_goals: match.awayGoals,
                status: match.status as Match['status'], source: match.source, origin_id: match.originId,
              };
              const { error } = await this.supabase.from('matches').upsert([matchInfo], { onConflict: 'source,origin_id' });
              if (error) this.logger.error(`Failed to upsert match ${match.originId}:`, error);
            }

            leagueTeams = teams.length;
            leagueMatches = matches.length;
            leagueSource = adapter.info.name;
            adapterResult.success = true;
            perLeagueResults.push(adapterResult);
            usedSource = adapter.info.name;
            break; // This league has data from this source, stop trying further sources
          } else {
            // No data from this source, try next
            adapterResult.skipReason = adapterResult.skipReason || 'no data returned';
            perLeagueResults.push(adapterResult);
          }
        } catch (error) {
          adapterResult.error = error instanceof Error ? error.message : String(error);
          perLeagueResults.push(adapterResult);
          lastError = adapterResult.error;
        }
      }

      // Log per-league diagnostics
      this.logger.info(`[${league.name}] final: source=${leagueSource} teams=${leagueTeams} matches=${leagueMatches}`);
      sourceResults.push(...perLeagueResults);
      teamsUpdated += leagueTeams;
      matchesUpdated += leagueMatches;
    }

    // Upsert leagues from primary source
    try {
      const primary = sourceOrder[0];
      if (primary) {
        const leagues = await primary.fetchLeagues(season);
        if (leagues.length > 0) {
          await this.upsertLeagues(leagues);
          leaguesUpdated += leagues.length;
        }
      }
    } catch (e) {
      this.logger.warn('Leagues upsert failed:', e);
    }

    const success = sourceResults.some(r => r.success);
    
    // Query DB totals
    let totalTeamsInDb = 0;
    let totalMatchesInDb = 0;
    try {
      const { count: tc } = await this.supabase.from('teams').select('*', { count: 'exact', head: true });
      totalTeamsInDb = tc || 0;
    } catch { /* ignore */ }
    try {
      const { count: mc } = await this.supabase.from('matches').select('*', { count: 'exact', head: true });
      totalMatchesInDb = mc || 0;
    } catch { /* ignore */ }

    this.setSyncStatus({
      lastRunSuccess: success, source: usedSource, leaguesUpdated, teamsUpdated, matchesUpdated,
      error: lastError, lastSuccessRun: success ? new Date().toISOString() : null,
      sourceResults, totalTeamsInDb, totalMatchesInDb,
    });
    this.logger.info(`Update completed: ${leaguesUpdated} leagues, ${teamsUpdated} teams, ${matchesUpdated} matches | DB: ${totalTeamsInDb} teams, ${totalMatchesInDb} matches`);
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
      const { error } = await this.supabase.from('leagues').upsert([leagueInfo], { onConflict: 'source,origin_id' });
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
      // Resolve apiId -> leagues.id via SUPPORTED_LEAGUES for league_id.
      const cfg = SUPPORTED_LEAGUES.find(l => l.apiId === leagueId);
      const leagueDbId = cfg ? this.resolveLeagueId(cfg.id) : leagueId;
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
          origin_id: team.originId,
          league_id: leagueDbId,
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
      const { error } = await this.supabase.from('leagues').upsert([leagueInfo], { onConflict: 'source,origin_id' });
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

  /**
   * Sync upcoming 48h SCHEDULED matches with per-league fallback.
   * UTC compare, UTC+8 display. Only upserts status='SCHEDULED' matches in [now, now+48h].
   */
  async syncUpcoming48h(): Promise<{ synced: number; upcoming48h: number }> {
    this.logger.info('Starting 48h upcoming sync...');
    const now = new Date();
    const to48h = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const fromDate = now.toISOString().slice(0, 10);
    const toDate = to48h.toISOString().slice(0, 10);
    const season = now.getFullYear();
    const sourceOrder = this.registry.getActiveAdapters();
    let synced = 0;

    for (const league of SUPPORTED_LEAGUES) {
      if (!league.active) continue;
      let leagueSynced = 0;

      for (const adapter of sourceOrder) {
        if (!adapter.info.isActive) continue;
        if (adapter.info.name === 'API-Football' && adapter.hasQuota && !adapter.hasQuota()) continue;

        try {
          this.logger.info(`[48h ${league.name}] trying ${adapter.info.name}...`);
          const matches = await adapter.fetchMatches(league.apiId, season, fromDate, toDate);
          const upcoming = matches.filter(m => {
          if (!m.date) return false;
          const d = new Date(m.date);
          return d >= now && d <= to48h && m.status === 'SCHEDULED';
        });

        if (upcoming.length > 0) {
          const { data: existingTeams } = await this.supabase.from('teams').select('id,name');
          const nameToId = new Map<string, number>();
          if (existingTeams) for (const t of existingTeams) nameToId.set(t.name.toLowerCase(), t.id);

          for (const match of upcoming) {
            if (!match.homeTeamName || !match.awayTeamName) continue;
            const homeTeamId = nameToId.get(match.homeTeamName.toLowerCase()) || 0;
            const awayTeamId = nameToId.get(match.awayTeamName.toLowerCase()) || 0;
            const matchInfo: Partial<Match> = {
              date: match.date, league_id: this.resolveLeagueId(league.id),
              home_team_id: homeTeamId || null, away_team_id: awayTeamId || null,
              home_goals: match.homeGoals, away_goals: match.awayGoals,
              status: 'SCHEDULED' as Match['status'], source: match.source, origin_id: match.originId,
            };
            const { error } = await this.supabase.from('matches').upsert([matchInfo], { onConflict: 'source,origin_id' });
            if (error) this.logger.error(`48h upsert failed ${match.originId}:`, error);
          }
          leagueSynced = upcoming.length;
          this.logger.info(`[48h ${league.name}] ${adapter.info.name}: ${upcoming.length} upcoming matches`);
          break; // This league has 48h data, stop trying further sources
        } else {
          this.logger.info(`[48h ${league.name}] ${adapter.info.name}: no 48h upcoming matches`);
        }
        } catch (e) {
          this.logger.warn(`[48h ${league.name}] ${adapter.info.name} failed:`, e);
        }
      }

      synced += leagueSynced;
    }

    // Count upcoming 48h matches in DB
    let upcoming48h = 0;
    try {
      const { count, error } = await this.supabase
        .from('matches')
        .select('*', { count: 'exact', head: true })
        .gte('date', now.toISOString())
        .lte('date', to48h.toISOString())
        .eq('status', 'SCHEDULED');
      if (!error) upcoming48h = count || 0;
    } catch { /* ignore */ }

    this.setSyncStatus({ upcoming48hCount: upcoming48h });
    this.logger.info(`48h sync completed: ${synced} synced, ${upcoming48h} upcoming in DB`);
    return { synced, upcoming48h };
  }

  /**
   * Generate predictions for 48h upcoming matches that lack predictions.
   * Preserves source='manual' and is_locked=true records.
   */
  async generateUpcomingPredictions(): Promise<number> {
    this.logger.info('Generating predictions for 48h upcoming matches...');
    const now = new Date();
    const to48h = new Date(now.getTime() + 48 * 60 * 60 * 1000);

    // Find 48h SCHEDULED matches without predictions
    const { data: upcomingMatches, error } = await this.supabase
      .from('matches')
      .select('id, date, league_id, home_team_id, away_team_id')
      .gte('date', now.toISOString())
      .lte('date', to48h.toISOString())
      .eq('status', 'SCHEDULED')
      .order('date', { ascending: true });

    if (error || !upcomingMatches || upcomingMatches.length === 0) {
      this.logger.info('No 48h upcoming matches to predict');
      return 0;
    }

    // Fetch ALL FINISHED matches for Elo history
    const { data: allHistory } = await this.supabase
      .from('matches')
      .select('home_team_id, away_team_id, home_goals, away_goals')
      .eq('status', 'FINISHED')
      .order('date', { ascending: true })
      .limit(200);

    const { data: allTeams } = await this.supabase.from('teams').select('id, name, name_zh');
    const teamMap = new Map<number, any>();
    if (allTeams) for (const t of allTeams) teamMap.set(t.id, t);

    let generated = 0;
    for (const match of upcomingMatches) {
      // Check if prediction already exists
      const { data: existingPred } = await this.supabase
        .from('predictions')
        .select('id, source, is_locked')
        .eq('match_id', match.id)
        .single();

      if (existingPred) {
        // Skip if locked or source='manual'
        if (existingPred.is_locked || existingPred.source === 'manual') continue;
        // Delete non-locked, non-manual prediction so we can regenerate
        await this.supabase.from('predictions').delete().eq('match_id', match.id);
      }

      // Build Elo history for both teams
      let homeHistory: any[] = [];
      let awayHistory: any[] = [];
      const homeTeamId = match.home_team_id;
      const awayTeamId = match.away_team_id;
      if (allHistory && homeTeamId && awayTeamId) {
        for (const h of allHistory) {
          if (h.home_team_id === homeTeamId || h.away_team_id === homeTeamId)
            homeHistory.push(h);
          if (h.home_team_id === awayTeamId || h.away_team_id === awayTeamId)
            awayHistory.push(h);
        }
      }

      // Simple Elo + Poisson prediction (same formula as cold-start)
      const homeTeamInfo = teamMap.get(homeTeamId);
      const awayTeamInfo = teamMap.get(awayTeamId);
      const homeName = homeTeamInfo?.name_zh || homeTeamInfo?.name || '';
      const awayName = awayTeamInfo?.name_zh || awayTeamInfo?.name || '';
      if (!homeName || !awayName || !homeTeamId || !awayTeamId) continue;

      // Calculate Elo
      const calcElo = (teamId: number, history: any[]) => {
        let elo = 1500;
        for (const m of history) {
          const isHome = m.home_team_id === teamId;
          const isAway = m.away_team_id === teamId;
          if (!isHome && !isAway) continue;
          const hg = m.home_goals || 0, ag = m.away_goals || 0;
          const actual = isHome ? (hg > ag ? 1 : hg < ag ? 0 : 0.5) : (ag > hg ? 1 : ag < hg ? 0 : 0.5);
          const expected = 1 / (1 + Math.pow(10, (1500 - elo) / 400));
          elo = elo + 20 * (actual - expected);
        }
        return Math.round(elo);
      };

      const homeElo = calcElo(homeTeamId, homeHistory);
      const awayElo = calcElo(awayTeamId, awayHistory);
      const eloDiff = Math.max(-80, Math.min(80, homeElo - awayElo));
      const homeExp = Math.max(0.5, Math.min(2.8, 1.4 + eloDiff / 200));
      const awayExp = Math.max(0.5, Math.min(2.8, 1.4 - eloDiff / 200));

      const poisson = (lambda: number, k: number) =>
        Math.pow(lambda, k) * Math.exp(-lambda) / factorial(k);
      const factorial = (n: number) => { if (n <= 1) return 1; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };

      let hw = 0, d = 0, aw = 0;
      for (let h = 0; h <= 5; h++) for (let a = 0; a <= 5; a++) {
        const p = poisson(homeExp, h) * poisson(awayExp, a);
        if (h > a) hw += p; else if (h === a) d += p; else aw += p;
      }
      const total = hw + d + aw;

      // Best score
      let bestScore = '1-1';
      let bestProb = 0;
      const isHomeWin = hw > d && hw > aw;
      const isAwayWin = aw > d && aw > hw;
      for (let h = 0; h <= 4; h++) for (let a = 0; a <= 4; a++) {
          if (isHomeWin && h <= a) continue;
          if (isAwayWin && a <= h) continue;
          const p = poisson(homeExp, h) * poisson(awayExp, a);
          if (p > bestProb) { bestProb = p; bestScore = `${h}-${a}`; }
        }

      const predictedWinner = isHomeWin ? homeName : isAwayWin ? awayName : '平局';
      const confidence = Math.max(0.3, Math.min(0.6, 0.3 + Math.min(homeHistory.length, awayHistory.length) * 0.05));

      await this.supabase.from('predictions').insert({
        match_id: match.id,
        home_win_probability: hw / total,
        draw_probability: d / total,
        away_win_probability: aw / total,
        both_teams_score_probability: 0.5,
        over_2_5_goals_probability: 0.5,
        under_2_5_goals_probability: 0.5,
        home_win_or_draw_probability: (hw + d) / total,
        away_win_or_draw_probability: (aw + d) / total,
        home_handicap_1_5_probability: 0.3,
        away_handicap_1_5_probability: 0.3,
        confidence_score: confidence,
        prediction_date: new Date().toISOString(),
        source: 'auto',
      });

      generated++;
    }

    this.logger.info(`Generated ${generated} predictions for 48h upcoming matches`);
    return generated;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
