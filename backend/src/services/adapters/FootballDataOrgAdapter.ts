import axios from 'axios';
import { DataSourceAdapter, DataSourceInfo, LeagueData, TeamData, MatchData, ChineseNameMapping } from './types';
import { getChineseName } from '../../data/chineseNames';

export class FootballDataOrgAdapter implements DataSourceAdapter {
  readonly info: DataSourceInfo = {
    name: 'football-data.org',
    sourceType: 'primary',
    baseUrl: 'https://api.football-data.org/v4',
    frequency: 'high',
    leagueCount: 12,
    isActive: true
  };

  private apiKey: string;

  // Map API-Football league IDs to football-data.org competition codes
  private static readonly CODE_MAP: Record<number, string> = {
    39: 'PL',       // Premier League
    140: 'PD',      // La Liga
    135: 'SA',      // Serie A
    78: 'BL1',      // Bundesliga
    61: 'FL1',      // Ligue 1
    71: 'BSA',      // Brasileir￣o
    2: 'CL',        // Champions League
    // 106/103/113 (Veikkausliiga/Eliteserien/Allsvenskan) not in free tier
  };

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private async request<T>(endpoint: string): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await axios.get<T>(`${this.info.baseUrl}${endpoint}`, {
          headers: { 'X-Auth-Token': this.apiKey },
          timeout: 15000
        });
        return response.data;
      } catch (error: any) {
        if (error.response?.status === 429) {
          const waitMs = (attempt + 1) * 12000;
          console.error(`[429 Rate Limit] Source: football-data.org | Endpoint: ${endpoint} | Retry ${attempt + 1}/3 after ${waitMs / 1000}s`);
          await new Promise(r => setTimeout(r, waitMs));
          continue;
        }
        throw error;
      }
    }
    throw new Error(`Max retries exceeded for ${endpoint}`);
  }

  async fetchLeagues(season: number): Promise<LeagueData[]> {
    try {
      const data = await this.request<{ competitions: any[] }>('/competitions');
      if (!data?.competitions) return [];

      return data.competitions
        .filter((c: any) => c.area?.name && c.code)
        .map((c: any) => ({
          name: c.name || c.competition_name || c.code,
          name_zh: getChineseName(c.name || c.competition_name || c.code),
          country: c.area?.name || 'Unknown',
          logo: c.flag || undefined,
          flag: c.flag || undefined,
          season,
          round: 'Regular Season',
          source: 'football-data.org',
          originId: c.code || String(c.id)
        }));
    } catch (error: any) {
      console.error('[football-data.org] fetchLeagues error:', error.message);
      return [];
    }
  }

  async fetchTeams(leagueId: number, season: number): Promise<TeamData[]> {
    try {
      const code = FootballDataOrgAdapter.CODE_MAP[leagueId];
      if (!code) {
        console.error('[football-data.org] No competition code for leagueId:', leagueId);
        return [];
      }

      const data = await this.request<{ teams: any[] }>(`/competitions/${code}/teams`);
      if (!data?.teams) return [];

      return data.teams.map((t: any) => ({
        name: t.name || t.team_name || 'Unknown',
        name_zh: getChineseName(t.name || t.team_name || 'Unknown'),
        code: t.code || t.team_code || undefined,
        country: t.area?.name || undefined,
        founded: t.founded || undefined,
        national: false,
        logo: t.crest || undefined,
        source: 'football-data.org',
        originId: String(t.id)
      }));
    } catch (error: any) {
      console.error('[football-data.org] fetchTeams error:', error.message);
      return [];
    }
  }

  private static readonly STATUS_MAP: Record<string, string> = {
    NS: 'SCHEDULED', TIMED: 'SCHEDULED',
    '1H': 'LIVE', '2H': 'LIVE', HT: 'LIVE', PA: 'LIVE',
    FT: 'FINISHED', AET: 'FINISHED', PEN: 'FINISHED',
    PST: 'POSTPONED', CANC: 'CANCELLED',
  };

  async fetchMatches(leagueId: number, season: number, fromDate: string, toDate: string): Promise<MatchData[]> {
    try {
      const code = FootballDataOrgAdapter.CODE_MAP[leagueId];
      if (!code) {
        console.error('[football-data.org] No competition code for leagueId:', leagueId);
        return [];
      }

      // API limits to 10-day windows; chunk into 10-day segments
      const from = new Date(fromDate);
      const to = new Date(toDate);
      const allMatches: MatchData[] = [];

      let current = new Date(from);
      while (current <= to) {
        const chunkEnd = new Date(Math.min(current.getTime() + 10 * 86400000, to.getTime()));
        const chunkFrom = current.toISOString().slice(0, 10);
        const chunkTo = chunkEnd.toISOString().slice(0, 10);

        try {
          const data = await this.request<{ matches: any[] }>(
            `/matches?competitions=${code}&dateFrom=${chunkFrom}&dateTo=${chunkTo}&limit=100`
          );
          if (data?.matches) {
            allMatches.push(...data.matches.map((m: any) => ({
          date: m.utcDate || m.date,
          homeTeamName: m.homeTeam?.name || '',
          awayTeamName: m.awayTeam?.name || '',
          leagueId,
          homeGoals: m.score?.fullTime?.home ?? null,
          awayGoals: m.score?.fullTime?.away ?? null,
          status: FootballDataOrgAdapter.STATUS_MAP[m.status] || 'SCHEDULED',
          source: 'football-data.org',
          originId: String(m.id)
        })));
          }
        } catch (e: any) {
          console.error(`[football-data.org] chunk ${chunkFrom}-${chunkTo} error:`, e.message);
        }

        current = new Date(chunkEnd.getTime() + 86400000);
      }

      return allMatches;
    } catch (error: any) {
      console.error('[football-data.org] fetchMatches error:', error.message);
      return [];
    }
  }

  async fetchChineseNames(): Promise<ChineseNameMapping> {
    return {};
  }
}
