import axios from 'axios';
import { DataSourceAdapter, DataSourceInfo, LeagueData, TeamData, MatchData } from './types';
import { getChineseName } from '../../data/chineseNames';

/**
 * OpenFootball - free static football fixtures JSON (no API key)
 * https://github.com/openfootball
 * Used as last-resort fallback for fixtures when all other sources fail.
 */
export class OpenFootballAdapter implements DataSourceAdapter {
  readonly info: DataSourceInfo = {
    name: 'OpenFootball',
    sourceType: 'tertiary',
    baseUrl: 'https://raw.githubusercontent.com/openfootball',
    frequency: 'low',
    leagueCount: 5,
    isActive: true
  };

  // Map our league apiId -> { country, path }
  private static readonly LEAGUE_MAP: Record<number, { country: string; path: string }> = {
    39: { country: 'England', path: 'england-premier-league' },
    140: { country: 'Spain', path: 'spain-la-liga' },
    135: { country: 'Italy', path: 'italy-serie-a' },
    78: { country: 'Germany', path: 'germany-bundesliga' },
    61: { country: 'France', path: 'france-ligue-1' },
  };

  async fetchLeagues(season: number): Promise<LeagueData[]> {
    return [];
  }

  async fetchTeams(leagueId: number, season: number): Promise<TeamData[]> {
    return [];
  }

  async fetchMatches(leagueId: number, season: number, fromDate: string, toDate: string): Promise<MatchData[]> {
    const cfg = OpenFootballAdapter.LEAGUE_MAP[leagueId];
    if (!cfg) return [];

    try {
      // Try current season file, then previous
      const urls = [
        `${this.info.baseUrl}/${season}/${cfg.path}.json`,
        `${this.info.baseUrl}/${season - 1}/${cfg.path}.json`,
      ];

      let matches: any[] = [];
      for (const url of urls) {
        try {
          const res = await axios.get(url, { timeout: 15000 });
          matches = res.data?.matches || res.data || [];
          if (matches.length > 0) break;
        } catch {
          continue;
        }
      }

      if (matches.length === 0) return [];

      const filtered = matches.filter((m: any) => {
        if (!m.utcDate) return true; // keep matches without date
        const d = new Date(m.utcDate);
        const from = new Date(fromDate);
        const to = new Date(toDate);
        return d >= from && d <= to;
      });

      return filtered.map((m: any) => ({
        date: m.utcDate || m.date || new Date().toISOString(),
        homeTeamName: m.teams?.[0]?.name || m.home?.name || '',
        awayTeamName: m.teams?.[1]?.name || m.away?.name || '',
        leagueId,
        homeGoals: m.goals?.[0]?.result ?? null,
        awayGoals: m.goals?.[1]?.result ?? null,
        status: m.status || 'SCHEDULED',
        source: 'openfootball',
        originId: String(m.id || m.utcDate || Math.random())
      }));
    } catch (error: any) {
      console.error('[OpenFootball] fetchMatches error:', error.message);
      return [];
    }
  }
}
