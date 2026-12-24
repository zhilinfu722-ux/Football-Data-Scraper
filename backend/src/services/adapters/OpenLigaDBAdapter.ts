import axios from 'axios';
import { DataSourceAdapter, DataSourceInfo, LeagueData, TeamData, MatchData } from './types';
import { getChineseName } from '../../data/chineseNames';

/**
 * OpenLigaDB - free German football data (no API key required)
 * Used as backup source for Bundesliga (apiId 78) and 2. Bundesliga.
 */
export class OpenLigaDBAdapter implements DataSourceAdapter {
  readonly info: DataSourceInfo = {
    name: 'OpenLigaDB',
    sourceType: 'secondary',
    baseUrl: 'https://api.openligadb.de/api/v1',
    frequency: 'mid',
    leagueCount: 2,
    isActive: true
  };

  // OpenLigaDB league IDs
  private static readonly LEAGUE_MAP: Record<number, number> = {
    78: 1,   // Bundesliga -> OpenLigaDB leagueID 1
    // 2. Bundesliga would be leagueID 2
  };

  async fetchLeagues(season: number): Promise<LeagueData[]> {
    return [];
  }

  async fetchTeams(leagueId: number, season: number): Promise<TeamData[]> {
    const olId = OpenLigaDBAdapter.LEAGUE_MAP[leagueId];
    if (!olId) return [];
    try {
      const response = await axios.get(`${this.info.baseUrl}/getbltable/${season}/${olId}`, { timeout: 15000 });
      const data = response.data;
      const rows = data?.Table || [];
      return rows.map((t: any) => ({
        name: t.mannschaft || 'Unknown',
        name_zh: getChineseName(t.mannschaft || 'Unknown'),
        country: 'Germany',
        founded: undefined,
        national: false,
        logo: undefined,
        source: 'openligadb',
        originId: String(t.mannschaft)
      }));
    } catch (error: any) {
      console.error('[OpenLigaDB] fetchTeams error:', error.message);
      return [];
    }
  }

  async fetchMatches(leagueId: number, season: number, fromDate: string, toDate: string): Promise<MatchData[]> {
    const olId = OpenLigaDBAdapter.LEAGUE_MAP[leagueId];
    if (!olId) return [];
    try {
      const response = await axios.get(`${this.info.baseUrl}/getmatchdata/${season}/${olId}`, { timeout: 15000 });
      const rows = response.data || [];
      return rows.map((m: any) => {
      const groupMatch = m.Gruppe?.match || {};
      const homeName = groupMatch.Heimmannschaft || m.Heimmannschaft || '';
      const awayName = groupMatch.Gastmannschaft || m.Gastmannschaft || '';
      return {
        date: new Date((groupMatch.matchDateTimeISO || m.matchDateTimeISO || Date.now())).toISOString(),
        homeTeamName: homeName,
        awayTeamName: awayName,
        leagueId,
        homeGoals: groupMatch.Ergebnis?.heim || null,
        awayGoals: groupMatch.Ergebnis?.gast || null,
        status: 'FINISHED',
        source: 'openligadb',
        originId: String(m.matchID || groupMatch.matchID)
      };
    });
    } catch (error: any) {
      console.error('[OpenLigaDB] fetchMatches error:', error.message);
      return [];
    }
  }
}
