import axios from 'axios';
import { DataSourceAdapter, DataSourceInfo, LeagueData, TeamData, MatchData } from './types';
import { getChineseName } from '../../data/chineseNames';

/**
 * TheSportsDB - free tier metadata + team crest URLs
 * Used for team logo/metadata enrichment (not primary fixtures).
 */
export class TheSportsDBAdapter implements DataSourceAdapter {
  readonly info: DataSourceInfo = {
    name: 'TheSportsDB',
    sourceType: 'tertiary',
    baseUrl: 'https://www.thesportsdb.com/api/v1',
    frequency: 'low',
    leagueCount: 5,
    isActive: true
  };

  private static readonly LEAGUE_MAP: Record<number, string> = {
    39: 'GHAQ',    // Premier League -> search by name handled below
    140: 'Spa1',   // La Liga
    135: 'Ita1',   // Serie A
    78: 'Ger1',    // Bundesliga
    61: 'Fra1'     // Ligue 1
  };

  async fetchLeagues(season: number): Promise<LeagueData[]> {
    return [];
  }

  async fetchTeams(leagueId: number, season: number): Promise<TeamData[]> {
    const code = TheSportsDBAdapter.LEAGUE_MAP[leagueId];
    if (!code) return [];
    try {
      const response = await axios.get(`${this.info.baseUrl}/search_teams.php?l=${code}`, { timeout: 15000 });
      const rows = response.data?.teams || [];
      return rows.map((t: any) => ({
        name: t.teamName || 'Unknown',
        name_zh: getChineseName(t.teamName || 'Unknown'),
        code: t.teamID ? undefined : undefined,
        country: t.formed || undefined,
        founded: t.formed ? parseInt(String(t.formed).slice(0, 4)) : undefined,
        national: false,
        logo: t.teamBadge || t.teamLogo || undefined,
        source: 'thesportsdb',
        originId: String(t.idTeam)
      }));
    } catch (error: any) {
      console.error('[TheSportsDB] fetchTeams error:', error.message);
      return [];
    }
  }

  async fetchMatches(leagueId: number, season: number, fromDate: string, toDate: string): Promise<MatchData[]> {
    return [];
  }
}
