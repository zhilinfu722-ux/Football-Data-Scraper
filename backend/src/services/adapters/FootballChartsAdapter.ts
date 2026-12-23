import axios from 'axios';
import { DataSourceAdapter, DataSourceInfo, LeagueData, TeamData, MatchData } from './types';

export class FootballChartsAdapter implements DataSourceAdapter {
  readonly info: DataSourceInfo = {
    name: 'FootballCharts',
    sourceType: 'secondary',
    baseUrl: process.env.FOOTBALLCHARTS_BASE_URL || 'https://www.footballcharts.co.uk',
    frequency: 'mid',
    leagueCount: 98,
    isActive: true
  };

  private async request(endpoint: string): Promise<any> {
    try {
      const response = await axios.get(`${this.info.baseUrl}${endpoint}`, {
        headers: { 'User-Agent': 'Football-Predictions-App/1.0' },
        timeout: 15000
      });
      return response.data;
    } catch (error: any) {
      if (error.response?.status === 429) {
        console.error(`[429 Rate Limit] Source: ${this.info.name} | Endpoint: ${endpoint} | Daily quota (200) exhausted`);
      }
      return null;
    }
  }

  async fetchLeagues(season: number): Promise<LeagueData[]> {
    const data = await this.request(`/api/leagues?season=${season}`);
    if (!data || !Array.isArray(data) || data.length === 0) return [];
    return data.map((l: any) => ({
      name: l.name || l.league_name || 'Unknown',
      country: l.country || 'Unknown',
      logo: l.logo || l.flag_url || undefined,
      season,
      round: l.phase || 'Regular Season',
      source: 'footballcharts',
      originId: String(l.id || l.league_id || l.name)
    }));
  }

  async fetchTeams(leagueId: number, season: number): Promise<TeamData[]> {
    const data = await this.request(`/api/teams?league=${leagueId}&season=${season}`);
    if (!data || !Array.isArray(data) || data.length === 0) return [];
    return data.map((t: any) => ({
      name: t.name || t.team_name || 'Unknown',
      code: t.code || t.team_code || undefined,
      country: t.country || undefined,
      founded: t.founded || undefined,
      national: t.is_national || false,
      logo: t.logo || t.crest_url || undefined,
      source: 'footballcharts',
      originId: String(t.id || t.team_id || t.name)
    }));
  }

  async fetchMatches(leagueId: number, season: number, fromDate: string, toDate: string): Promise<MatchData[]> {
    const data = await this.request(`/api/fixtures?league=${leagueId}&season=${season}&from=${fromDate}&to=${toDate}`);
    if (!data || !Array.isArray(data) || data.length === 0) return [];
    return data.map((f: any) => ({
      date: f.date || f.datetime || new Date().toISOString(),
      homeTeamId: f.home_team_id || f.home,
      awayTeamId: f.away_team_id || f.away,
      leagueId,
      homeGoals: f.home_goals ?? f.home_score ?? null,
      awayGoals: f.away_goals ?? f.away_score ?? null,
      status: f.status || 'SCHEDULED',
      source: 'footballcharts',
      originId: String(f.id || f.fixture_id || `${leagueId}-${f.date}-${f.home}-${f.away}`)
    }));
  }
}
