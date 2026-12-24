import { SupabaseClient } from '@supabase/supabase-js';

export type SourceFrequency = 'high' | 'mid' | 'low';

export interface DataSourceInfo {
  name: string;
  sourceType: 'primary' | 'secondary' | 'tertiary';
  baseUrl: string;
  apiKey?: string;
  frequency: SourceFrequency;
  leagueCount: number;
  isActive: boolean;
}

export interface LeagueData {
  name: string;
  name_zh?: string;
  country: string;
  logo?: string;
  flag?: string;
  season: number;
  round?: string;
  source: string;
  originId: string;
}

export interface TeamData {
  name: string;
  name_zh?: string;
  code?: string;
  country?: string;
  founded?: number;
  national?: boolean;
  logo?: string;
  venueId?: number;
  source: string;
  originId: string;
}

export interface MatchData {
  date: string;
  homeTeamId?: number;
  awayTeamId?: number;
  homeTeamName?: string;
  awayTeamName?: string;
  leagueId: number;
  homeGoals?: number | null;
  awayGoals?: number | null;
  status: string;
  source: string;
  originId: string;
}

export interface ChineseNameMapping {
  [englishName: string]: string;
}

export interface DataSourceAdapter {
  readonly info: DataSourceInfo;
  fetchLeagues(season: number): Promise<LeagueData[]>;
  fetchTeams(leagueId: number, season: number): Promise<TeamData[]>;
  fetchMatches(leagueId: number, season: number, fromDate: string, toDate: string): Promise<MatchData[]>;
  fetchChineseNames?(): Promise<ChineseNameMapping>;
  /** Optional: check if API quota is available (for quota-gated sources) */
  hasQuota?(): boolean;
}
