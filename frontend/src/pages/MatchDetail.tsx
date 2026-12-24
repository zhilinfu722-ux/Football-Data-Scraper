import React, { useState, useEffect } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Calendar, Users, Trophy, Target } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { config } from '../config';
import { formatToBeijingTime } from '../utils/date';

const MatchDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const [match, setMatch] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    if (!id) return;
    fetchMatch();
  }, [id]);

  const fetchMatch = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await axios.get(`${config.apiUrl}/matches/${id}`);
      if (response.data.success) {
        const data = response.data.data?.data || response.data.data || null;
        setMatch(data);
      } else {
        setError(response.data.error || '比赛不存在');
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  const teamName = (team: any) => team ? (team.name_zh || team.name || '未知') : '未知';
  const formatDate = (dateStr: string) => {
    return formatToBeijingTime(dateStr);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="card text-center py-12">
        <p className="text-red-600 text-lg mb-4">{error || '比赛不存在'}</p>
        <Link to={(location.state as any)?.from || '/matches'} className="btn btn-primary inline-flex items-center">
          <ArrowLeft className="w-4 h-4 mr-2" />
          {t('navbar.matches')}
        </Link>
      </div>
    );
  }

  const statusClass = match.status === 'FINISHED' ? 'bg-gray-100 text-gray-600' :
    match.status === 'LIVE' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600';
  const statusLabel = match.status === 'FINISHED' ? '已完赛' : match.status === 'LIVE' ? '进行中' : '未开始';
  const backTo = (location.state as any)?.from || '/matches';

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <Link to={backTo} className="inline-flex items-center text-sm text-gray-600 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-400 rounded px-2 py-1">
        <ArrowLeft className="w-4 h-4 mr-1" />
        {(location.state as any)?.fromLabel || t('navbar.matches')}
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="card"
      >
        {/* League */}
        <div className="flex items-center space-x-2 mb-6 pb-4 border-b border-gray-100">
          {match.league?.logo && (
            <img src={match.league.logo} alt="" className="h-6 w-6 rounded-full" />
          )}
          <span className="text-sm font-medium text-gray-700">
            {match.league ? (match.league.name_zh || match.league.name) : t('home.leaguesSection')}
          </span>
          <span className={`ml-auto text-xs px-2 py-0.5 rounded-full ${statusClass}`}>
            {statusLabel}
          </span>
        </div>

        {/* Teams & Score */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex-1 text-center">
            {match.home_team?.logo && (
              <img src={match.home_team.logo} alt="" className="h-16 w-16 mx-auto rounded-full object-cover mb-2" />
            )}
            <p className="font-semibold text-gray-900">{teamName(match.home_team)}</p>
            <p className="text-sm text-gray-500">{match.home_team?.country || ''}</p>
          </div>

          <div className="px-6">
            {match.home_goals !== null && match.away_goals !== null ? (
              <div className="text-center">
                <p className="text-4xl font-bold text-gray-900">
                  {match.home_goals} : {match.away_goals}
                </p>
                <p className="text-sm text-gray-500 mt-1">{t('predictionCard.match')}</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-2xl font-bold text-gray-400">VS</p>
                <p className="text-sm text-gray-500 mt-1">{t('predictionCard.match')}</p>
              </div>
            )}
          </div>

          <div className="flex-1 text-center">
            {match.away_team?.logo && (
              <img src={match.away_team.logo} alt="" className="h-16 w-16 mx-auto rounded-full object-cover mb-2" />
            )}
            <p className="font-semibold text-gray-900">{teamName(match.away_team)}</p>
            <p className="text-sm text-gray-500">{match.away_team?.country || ''}</p>
          </div>
        </div>

        {/* Match Info */}
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div className="flex items-center space-x-2 text-gray-600">
            <Calendar className="h-4 w-4 text-gray-400" />
            <span>{formatDate(match.date)}</span>
          </div>
          <div className="flex items-center space-x-2 text-gray-600">
            <Trophy className="h-4 w-4 text-gray-400" />
            <span>{match.league ? (match.league.name_zh || match.league.name) : ''}</span>
          </div>
        </div>

        {/* Data note */}
        <div className="mt-4 pt-4 border-t border-gray-100 text-xs text-gray-400">
          <p>基于历史样本量，非投注建议</p>
          {match.home_goals !== null && match.away_goals !== null && (
            <p className="mt-1">比分来自实际赛果</p>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default MatchDetail;
