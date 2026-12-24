import React, { useState, useEffect } from 'react';
import { Search, Trophy, MapPin, Users, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

interface League {
  id: number;
  name: string;
  name_zh?: string;
  country: string;
  type: string;
  logo?: string;
  season?: number;
}

interface Team {
  id: number;
  name: string;
  name_zh?: string;
  country: string;
  league_id: number;
  logo?: string;
  founded?: number;
}

type Tab = 'leagues' | 'teams';

interface Props {
  initialTab?: Tab;
}

// League heat tier for sorting (lower = hotter). Champions League first,
// then the top-5 leagues by popularity, then everything else.
const LEAGUE_HEAT: Record<number, number> = {
  95: 0, // Champions League
  65: 1, // Premier League
  86: 2, // La Liga
  44: 3, // Serie A
  31: 4, // Bundesliga
  27: 5, // Ligue 1
};

const Leagues: React.FC<Props> = ({ initialTab = 'leagues' }) => {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [searchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') === 'teams' ? 'teams' as Tab : null;

  const [leagues, setLeagues] = useState<League[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [leagueFilter, setLeagueFilter] = useState('');
  const { t } = useTranslation();

  useEffect(() => { if (urlTab) setTab(urlTab); }, [urlTab]);

  useEffect(() => {
    Promise.all([
      fetch(`${import.meta.env.VITE_REACT_APP_API_URL || import.meta.env.REACT_APP_API_URL}/leagues`).then(r => r.json()),
      fetch(`${import.meta.env.VITE_REACT_APP_API_URL || import.meta.env.REACT_APP_API_URL}/teams`).then(r => r.json()),
    ]).then(([leagueData, teamData]) => {
      if (leagueData.success) setLeagues(leagueData.data || []);
      else toast.error(t('leagues.fetchFailed'));
      if (teamData.success) setTeams(teamData.data || []);
      else toast.error(t('teams.fetchFailed'));
    }).catch(err => {
      console.error('Error fetching:', err);
      toast.error(t('leagues.fetchFailed'));
    }).finally(() => setLoading(false));
  }, []);

  const filteredLeagues = leagues.filter(l =>
    (l.name_zh || l.name).toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.country.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredTeams = teams.filter(team => {
    const matchesSearch = (team.name_zh || team.name).toLowerCase().includes(searchTerm.toLowerCase()) ||
      team.country.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLeague = !leagueFilter || String(team.league_id) === leagueFilter;
    return matchesSearch && matchesLeague;
  });

  const leagueOptions = leagues.map(l => ({ id: String(l.id), name: l.name_zh || l.name }));
  const leagueNameMap = new Map(leagues.map(l => [String(l.id), l.name_zh || l.name]));

  // Sort teams by league heat tier (hottest league first), then by name.
  const sortedTeams = [...filteredTeams].sort((a, b) => {
    const ha = LEAGUE_HEAT[a.league_id] ?? 99;
    const hb = LEAGUE_HEAT[b.league_id] ?? 99;
    if (ha !== hb) return ha - hb;
    return (a.name_zh || a.name).localeCompare(b.name_zh || b.name);
  });

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card text-center py-12">
        <p className="text-red-600 text-lg mb-4">{error}</p>
        <button onClick={() => window.location.reload()} className="btn btn-primary inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">
          <RefreshCw className="w-4 h-4" />重试
        </button>
      </div>
    );
  }

  const activeList = tab === 'leagues' ? filteredLeagues : sortedTeams;
  const isEmpty = activeList.length === 0;

  return (
    <div className="space-y-6">
      {/* Header + Tab switch */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center space-x-2">
          {tab === 'leagues' ? <Trophy className="h-8 w-8 text-blue-600" /> : <Users className="h-8 w-8 text-blue-600" />}
          <h1 className="text-3xl font-bold text-gray-900">
            {tab === 'leagues' ? t('leagues.title') : t('teams.title')}
          </h1>
        </div>
        <div className="flex rounded-lg bg-gray-100 p-1">
          <button
            onClick={() => setTab('leagues')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-gray-400 ${
              tab === 'leagues' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
            }`}
          >
            联赛总览
          </button>
          <button
            onClick={() => setTab('teams')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-gray-400 ${
              tab === 'teams' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
            }`}
          >
            联赛球队
          </button>
        </div>
      </div>

      {/* Search + League filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-5 w-5" />
          <input
            type="text"
            placeholder={tab === 'leagues' ? t('leagues.searchPlaceholder') : t('teams.searchPlaceholder')}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
        {tab === 'teams' && (
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-gray-400 shrink-0" />
            <select
              value={leagueFilter}
              onChange={e => setLeagueFilter(e.target.value)}
              className="flex-1 sm:flex-none sm:w-56 px-3 py-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
            >
              <option value="">全部联赛</option>
              {leagueOptions.map(o => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Content */}
      {isEmpty ? (
        <div className="text-center py-12">
          {tab === 'leagues' ? <Trophy className="h-16 w-16 text-gray-400 mx-auto mb-4" /> : <Users className="h-16 w-16 text-gray-400 mx-auto mb-4" />}
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            {searchTerm || leagueFilter
              ? (tab === 'leagues' ? t('leagues.noLeaguesFound') : t('teams.noTeamsFound'))
              : (tab === 'leagues' ? t('leagues.noLeaguesAvailable') : t('teams.noTeamsAvailable'))}
          </h3>
          <p className="text-gray-500">
            {searchTerm || leagueFilter
              ? (tab === 'leagues' ? t('leagues.tryAdjusting') : t('teams.tryAdjusting'))
              : (tab === 'leagues' ? t('leagues.willAppear') : t('teams.willAppear'))}
          </p>
          {(searchTerm || leagueFilter) && (
            <button
              onClick={() => { setSearchTerm(''); setLeagueFilter(''); }}
              className="mt-3 inline-flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-400 rounded"
            >
              <RefreshCw className="w-4 h-4" />重置筛选
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {tab === 'leagues'
            ? filteredLeagues.map((league) => (
                <div key={league.id} className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow">
                  <div className="flex items-center space-x-4">
                    {league.logo && (
                      <img src={league.logo} alt="" className="h-12 w-12 rounded-full object-cover shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-semibold text-gray-900 truncate" title={league.name_zh || league.name}>
                        {league.name_zh || league.name}
                      </h3>
                      <div className="flex items-center space-x-2 text-gray-600 mt-1">
                        <MapPin className="h-4 w-4" />
                        <span className="truncate">{league.country}</span>
                      </div>
                      <p className="text-sm text-gray-500 capitalize">{league.type}</p>
                      {league.season && (
                        <p className="text-sm text-gray-500">{t('leagues.season', { season: league.season })}</p>
                      )}
                    </div>
                  </div>
                </div>
              ))
            : sortedTeams.map((team) => (
                <div key={team.id} className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow">
                  <div className="flex items-center space-x-4">
                    {team.logo && (
                      <img src={team.logo} alt="" className="h-12 w-12 rounded-full object-cover shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-semibold text-gray-900 truncate" title={team.name_zh || team.name}>
                        {team.name_zh || team.name}
                      </h3>
                      <p className="text-gray-600 truncate">{leagueNameMap.get(String(team.league_id)) || team.country}</p>
                      {team.founded && (
                        <p className="text-sm text-gray-500">{t('teams.founded', { year: team.founded })}</p>
                      )}
                    </div>
                  </div>
                </div>
              ))
          }
        </div>
      )}
    </div>
  );
};

export default Leagues;
