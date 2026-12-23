import axios from 'axios';
import { DataSourceAdapter, DataSourceInfo, ChineseNameMapping } from './types';
import { LEAGUE_NAME_ZH, TEAM_NAME_ZH } from '../../data/chineseNames';

export class QiuxiaoceAdapter implements DataSourceAdapter {
  readonly info: DataSourceInfo = {
    name: 'Qiuxiaoce',
    sourceType: 'tertiary',
    baseUrl: process.env.QIUXIAOCE_BASE_URL || 'https://www.qiuxiaoce.com',
    frequency: 'low',
    leagueCount: 0,
    isActive: true
  };

  private localMap: ChineseNameMapping = { ...LEAGUE_NAME_ZH, ...TEAM_NAME_ZH };

  private async request(path: string): Promise<any> {
    try {
      const response = await axios.get(`${this.info.baseUrl}${path}`, {
        headers: { 'User-Agent': 'Football-Predictions-App/1.0' },
        timeout: 10000
      });
      return response.data;
    } catch {
      return null;
    }
  }

  async fetchLeagues(): Promise<any[]> {
    return [];
  }

  async fetchTeams(): Promise<any[]> {
    return [];
  }

  async fetchMatches(): Promise<any[]> {
    return [];
  }

  async fetchChineseNames(): Promise<ChineseNameMapping> {
    const remote = await this.request('/api/chinese-names');
    if (remote && typeof remote === 'object') {
      this.localMap = { ...this.localMap, ...remote };
    }
    return this.localMap;
  }

  getLocalMap(): ChineseNameMapping {
    return this.localMap;
  }
}
