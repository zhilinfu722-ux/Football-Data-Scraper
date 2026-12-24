import axios from 'axios';
import { DataSourceAdapter, DataSourceInfo, LeagueData, TeamData, MatchData, ChineseNameMapping } from './types';
import { getChineseName } from '../../data/chineseNames';

export class ApiFootballAdapter implements DataSourceAdapter {
  readonly info: DataSourceInfo = {
    name: 'API-Football',
    sourceType: 'primary',
    baseUrl: 'https://v3.football.api-sports.io',
    frequency: 'high',
    leagueCount: 11,
    isActive: true
  };

  private apiKey: string;
  private quotaRemaining: number | null = null;
  private quotaReset: number | null = null;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  /** Check if daily quota is available (free tier: 100/day) */
  hasQuota(): boolean {
    if (this.quotaRemaining === null) return true; // unknown, allow
    return this.quotaRemaining > 0;
  }

  getQuotaRemaining(): number | null {
    return this.quotaRemaining;
  }

  private async request(endpoint: string): Promise<any> {
    try {
      const response = await axios.get(`${this.info.baseUrl}${endpoint}`, {
        headers: {
          'x-rapidapi-host': 'v3.football.api-sports.io',
          'x-rapidapi-key': this.apiKey
        }
      });
      // Track quota from response headers
      const remaining = response.headers['x-ratelimit-remaining'];
      const reset = response.headers['x-ratelimit-reset'];
      if (remaining !== undefined) this.quotaRemaining = parseInt(String(remaining), 10);
      if (reset !== undefined) this.quotaReset = parseInt(String(reset), 10);
      return response.data;
    } catch (error: any) {
      if (error.response?.status === 429) {
          const remaining = error.response.headers['x-ratelimit-remaining'];
          const reset = error.response.headers['x-ratelimit-reset'];
          if (remaining !== undefined) this.quotaRemaining = parseInt(String(remaining), 10);
          if (reset !== undefined) this.quotaReset = parseInt(String(reset), 10);
          console.error(`[429 Rate Limit] Source: ${this.info.name} | Endpoint: ${endpoint} | Quota exhausted. Reset after ${reset || 'unknown'}s`);
      }
      throw error;
    }
  }

  async fetchLeagues(season: number): Promise<LeagueData[]> {
    const data = await this.request(`/leagues?id=39,140,135,78,61,71,2,73,106,103,113&season=${season}`);
    if (!data || !data.length) return [];
    return data.map((l: any) => ({
      name: l.league.name,
      name_zh: getChineseName(l.league.name),
      country: l.country.name,
      logo: l.league.logo,
      flag: l.country.flag,
      season,
      round: l.seasons?.[0]?.round || 'Regular Season',
      source: 'api-football',
      originId: String(l.league.id)
    }));
  }

  async fetchTeams(leagueId: number, season: number): Promise<TeamData[]> {
    const data = await this.request(`/teams?league=${leagueId}&season=${season}`);
    if (!data || !data.length) return [];
    return data.map((t: any) => ({
      name: t.team.name,
      name_zh: getChineseName(t.team.name),
      code: t.team.code,
      country: t.team.country,
      founded: t.team.founded,
      national: t.team.national,
      logo: t.team.logo,
      venueId: t.venue?.id || undefined,
      source: 'api-football',
      originId: String(t.team.id)
    }));
  }

  async fetchMatches(leagueId: number, season: number, fromDate: string, toDate: string): Promise<MatchData[]> {
    const data = await this.request(`/fixtures?league=${leagueId}&season=${season}&from=${fromDate}&to=${toDate}`);
    if (!data || !data.length) return [];
    return data.map((f: any) => {
      const statusMap: Record<string, string> = {
        'NS': 'SCHEDULED', '1H': 'LIVE', '2H': 'LIVE', 'HT': 'LIVE',
        'FT': 'FINISHED', 'AET': 'FINISHED', 'PEN': 'FINISHED',
        'PST': 'POSTPONED', 'CANC': 'CANCELLED'
      };
      return {
        date: f.fixture.date,
        homeTeamId: f.teams.home,
        awayTeamId: f.teams.away,
        leagueId,
        homeGoals: f.goals.home,
        awayGoals: f.goals.away,
        status: statusMap[f.fixture.status?.short] || 'SCHEDULED',
        source: 'api-football',
        originId: String(f.fixture.id)
      };
    });
  }
}
