import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Calendar, Clock, MapPin, Users, Trophy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { config } from '../config';
import { formatToBeijingTime } from '../utils/date';

interface MatchItem {
  id: number;
  date: string;
  status: string;
  league_id: number;
  home_team_id: number;
  away_team_id: number;
  home_goals: number | null;
  away_goals: number | null;
  home_team?: { id: number; name: string; name_zh?: string; logo?: string };
  away_team?: { id: number; name: string; name_zh?: string; logo?: string };
  league?: { id: number; name: string; name_zh?: string; logo?: string };
}

const Matches: React.FC = () => {
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    fetchMatches();
  }, []);

  const fetchMatches = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await axios.get(`${config.apiUrl}/matches?limit=20`);
      if (response.data.success) {
        // Backend returns { data: { data: [...], pagination: {...} } }
        const data = response.data.data?.data || response.data.data || [];
        setMatches(data);
      } else {
        setError(response.data.error || t('matches.placeholder'));
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || t('matches.placeholder'));
    } finally {
      setLoading(false);
    }
  };

  const teamName = (team?: { name: string; name_zh?: string }) =>
    team ? (team.name_zh || team.name || '未知') : '未知';

  const formatDate = (dateStr: string) => {
    return formatToBeijingTime(dateStr);
  };

  const statusClass = (status: string) =>
    status === 'FINISHED' ? 'bg-gray-100 text-gray-600' :
    status === 'LIVE' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600';
  const statusLabel = (status: string) =>
    status === 'FINISHED' ? '已完赛' : status === 'LIVE' ? '进行中' : '未开始';

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">
          {t('matches.title')}
        </h1>
        <p className="text-xl text-gray-600">
          {t('matches.subtitle')}
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="card animate-pulse">
              <div className="h-4 bg-gray-200 rounded mb-4"></div>
              <div className="h-4 bg-gray-200 rounded mb-2"></div>
              <div className="h-4 bg-gray-200 rounded w-3/4"></div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="card text-center py-12">
          <p className="text-red-600 text-lg">{error}</p>
        </div>
      ) : matches.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-gray-500 text-lg">{t('matches.placeholder')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {matches.map((match, index) => (
            <motion.div
              key={match.id ?? `match-${index}`}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.05 }}
              className="bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow duration-300 overflow-hidden"
            >
              <div className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    {match.league?.logo && (
                      <img src={match.league.logo} alt="" className="h-4 w-4 rounded-full" />
                    )}
                    <span className="text-sm font-medium text-gray-700">
                      {match.league ? (match.league.name_zh || match.league.name) : t('home.leaguesSection')}
                    </span>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${statusClass(match.status)}`}>
                    {statusLabel(match.status)}
                  </span>
                </div>

                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2 flex-1">
                    {match.home_team?.logo && (
                      <img src={match.home_team.logo} alt="" className="h-8 w-8 rounded-full object-cover" />
                    )}
                    <span className="font-medium text-gray-900 truncate">
                      {teamName(match.home_team)}
                    </span>
                  </div>
                  <div className="text-center mx-4 px-3">
                    <span className="text-lg font-bold text-gray-900">
                      {match.home_goals !== null && match.away_goals !== null
                        ? `${match.home_goals} : ${match.away_goals}`
                        : 'VS'}
                    </span>
                  </div>
                  <div className="flex items-center space-x-2 flex-1 justify-end">
                    <span className="font-medium text-gray-900 truncate">
                      {teamName(match.away_team)}
                    </span>
                    {match.away_team?.logo && (
                      <img src={match.away_team.logo} alt="" className="h-8 w-8 rounded-full object-cover" />
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-sm text-gray-500 border-t border-gray-100 pt-2">
                  <div className="flex items-center space-x-1">
                    <Calendar className="h-3 w-3" />
                    <span>{formatDate(match.date)}</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <MapPin className="h-3 w-3" />
                    <span>{t('home.leaguesSection')}</span>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Matches;
