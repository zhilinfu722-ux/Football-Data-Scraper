import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Calendar, MapPin, Trophy, RefreshCw } from 'lucide-react';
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

type StatusFilter = 'all' | 'SCHEDULED' | 'LIVE' | 'FINISHED';

const Matches: React.FC = () => {
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [leagueFilter, setLeagueFilter] = useState('');
  const { t } = useTranslation();

  useEffect(() => {
    fetchMatches();
  }, []);

  const fetchMatches = async () => {
    setLoading(true);
    setError(null);
    try {
      // Request a window around now so current-date matches are included
      // even across a year boundary. Fetch the whole window (no pagination
      // UI on this page); the proximity sort below then surfaces the
      // matches nearest to now first. Backend defaults apply if omitted.
      const now = new Date();
      const dateFrom = new Date(now.getTime() - 21 * 86400000).toISOString().slice(0, 10);
      const dateTo = new Date(now.getTime() + 21 * 86400000).toISOString().slice(0, 10);
      const response = await axios.get(
        `${config.apiUrl}/matches?limit=500&dateFrom=${dateFrom}&dateTo=${dateTo}`
      );
      if (response.data.success) {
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

  const formatDate = (dateStr: string) => formatToBeijingTime(dateStr);

  const statusClass = (status: string) =>
    status === 'FINISHED' ? 'bg-gray-100 text-gray-600' :
    status === 'LIVE' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600';
  const statusLabel = (status: string) =>
    status === 'FINISHED' ? '已完赛' : status === 'LIVE' ? '进行中' : '未开始';

  // Unique leagues from matches
  const leagueOptions = Array.from(
    new Map(matches.map(m => [m.league_id, m.league?.name_zh || m.league?.name || '未知联赛']).entries())
  );

  // Frontend second-pass status check (mirrors backend): upstream status may
  // lag behind kickoff time, so a match that has already started must not be
  // shown as "未开始". Treat SCHEDULED older than 3h as FINISHED (待核对),
  // otherwise as LIVE once kickoff has passed.
  const verifyStatus = (m: MatchItem): string => {
    if (m.status !== 'SCHEDULED' || !m.date) return m.status;
    const kickoff = new Date(m.date).getTime();
    if (isNaN(kickoff)) return m.status;
    const now = Date.now();
    if (now >= kickoff + 3 * 3600 * 1000) return 'FINISHED';
    if (now >= kickoff) return 'LIVE';
    return m.status;
  };

  // UTC+8 date bucket label (Beijing day) for grouping headers
  const beijingDay = (iso: string | undefined): string => {
    if (!iso) return '日期待定';
    const d = new Date(iso);
    const b = new Date(d.getTime() + 8 * 3600 * 1000);
    return `${b.getMonth() + 1}月${b.getDate()}日`;
  };

  const filtered = matches
    .filter(m => {
      if (statusFilter !== 'all' && verifyStatus(m) !== statusFilter) return false;
      if (leagueFilter && String(m.league_id) !== leagueFilter) return false;
      return true;
    });

  // Group by status bucket (进行中 → 未开始 → 已完赛), then by Beijing date.
  // Within 未开始/进行中: kickoff ascending. Within 已完赛: kickoff descending.
  type StatusBucket = 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'OTHER';
  const bucketOrder: StatusBucket[] = ['LIVE', 'SCHEDULED', 'FINISHED', 'OTHER'];
  const bucketMeta: Record<StatusBucket, { label: string; className: string }> = {
    LIVE: { label: '进行中', className: 'bg-red-50 text-red-700 border-red-200' },
    SCHEDULED: { label: '未开始', className: 'bg-blue-50 text-blue-700 border-blue-200' },
    FINISHED: { label: '已完赛', className: 'bg-gray-50 text-gray-600 border-gray-200' },
    OTHER: { label: '其他', className: 'bg-gray-50 text-gray-500 border-gray-200' },
  };

  const grouped = bucketOrder
    .map(bucket => {
      const inBucket = filtered.filter(m => {
        const s = verifyStatus(m);
        if (bucket === 'OTHER') return s !== 'LIVE' && s !== 'SCHEDULED' && s !== 'FINISHED';
        return s === bucket;
      });
      if (inBucket.length === 0) return null;

      // Bucket by Beijing day
      const byDay = new Map<string, MatchItem[]>();
      for (const m of inBucket) {
        const day = beijingDay(m.date);
        if (!byDay.has(day)) byDay.set(day, []);
        byDay.get(day)!.push(m);
      }

      // Sort days: ascending for LIVE/SCHEDULED, descending for FINISHED
      const dayKeys = Array.from(byDay.keys()).sort((a, b) => {
        if (bucket === 'FINISHED') return a < b ? 1 : a > b ? -1 : 0;
        return a < b ? -1 : a > b ? 1 : 0;
      });

      // Sort matches within a day by kickoff (asc for upcoming/live, desc for finished)
      for (const matchesOfDay of byDay.values()) {
        matchesOfDay.sort((a, b) => {
          const ta = a.date ? new Date(a.date).getTime() : 0;
          const tb = b.date ? new Date(b.date).getTime() : 0;
          if (bucket === 'FINISHED') return tb - ta;
          return ta - tb;
        });
      }

      return { bucket, days: dayKeys.map(day => ({ day, matches: byDay.get(day)! })) };
    })
    .filter((g): g is NonNullable<typeof g> => g !== null);

  const statusTabs: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: '全部' },
    { key: 'SCHEDULED', label: '即将开赛' },
    { key: 'LIVE', label: '进行中' },
    { key: 'FINISHED', label: '已完赛' },
  ];

  return (
    <div className="space-y-8">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">{t('matches.title')}</h1>
        <p className="text-xl text-gray-600">{t('matches.subtitle')}</p>
      </div>

      {/* Filters */}
      <div className="space-y-4">
          {/* Status tabs */}
          <div className="flex flex-wrap gap-2">
            {statusTabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-gray-400 ${
                  statusFilter === tab.key
                    ? 'bg-primary-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* League filter */}
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-gray-400 shrink-0" />
            <select
              value={leagueFilter}
              onChange={e => setLeagueFilter(e.target.value)}
              className="flex-1 max-w-xs px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
            >
              <option value="">全部联赛</option>
              {leagueOptions.map(([id, name]) => (
                <option key={id} value={String(id)}>{name}</option>
              ))}
            </select>
            <button
              onClick={fetchMatches}
              className="inline-flex items-center gap-1 px-3 py-2 text-sm text-gray-600 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-400 rounded"
            >
              <RefreshCw className="h-4 w-4" />刷新
            </button>
          </div>
        </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="card animate-pulse">
              <div className="h-4 bg-gray-200 rounded mb-4"></div>
              <div className="h-4 bg-gray-200 rounded mb-2"></div>
              <div className="h-4 bg-gray-200 rounded w-3/4"></div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="card text-center py-12">
          <p className="text-red-600 text-lg mb-4">{error}</p>
          <button onClick={fetchMatches} className="btn btn-primary inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">
            <RefreshCw className="w-4 h-4" />重试
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-gray-500 text-lg">{t('matches.placeholder')}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map(group => (
            <div key={group.bucket} className="space-y-4">
              {/* Status bucket header */}
              <div className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-semibold border ${bucketMeta[group.bucket].className}`}>
                {bucketMeta[group.bucket].label}
              </div>

              {group.days.map(dayGroup => (
                <div key={dayGroup.day} className="space-y-4">
                  {/* Beijing date header */}
                  <div className="flex items-center space-x-2 sticky top-0 z-10 bg-white py-1">
                    <Calendar className="h-4 w-4 text-gray-400" />
                    <span className="text-sm font-semibold text-gray-700">{dayGroup.day}</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {dayGroup.matches.map((match, index) => {
                      const verifiedStatus = verifyStatus(match);
                      return (
                        <motion.div
                          key={match.id ?? `match-${group.bucket}-${dayGroup.day}-${index}`}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.3, delay: index * 0.05 }}
                          className="bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow duration-300 overflow-hidden"
                        >
                          <div className="p-4">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center space-x-2 min-w-0">
                                {match.league?.logo && (
                                  <img src={match.league.logo} alt="" className="h-4 w-4 rounded-full shrink-0" />
                                )}
                                <span className="text-sm font-medium text-gray-700 truncate" title={match.league?.name_zh || match.league?.name || ''}>
                                  {match.league ? (match.league.name_zh || match.league.name) : t('home.leaguesSection')}
                                </span>
                              </div>
                              <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full ${statusClass(verifiedStatus)}`}>
                                {statusLabel(verifiedStatus)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center space-x-2 flex-1 min-w-0">
                                {match.home_team?.logo && (
                                  <img src={match.home_team.logo} alt="" className="h-8 w-8 rounded-full object-cover shrink-0" />
                                )}
                                <span className="font-medium text-gray-900 truncate" title={match.home_team?.name || ''}>
                                  {teamName(match.home_team)}
                                </span>
                              </div>
                              <div className="text-center mx-4 px-3 shrink-0">
                                <span className="text-lg font-bold text-gray-900">
                                  {match.home_goals !== null && match.away_goals !== null
                                    ? `${match.home_goals} : ${match.away_goals}`
                                    : 'VS'}
                                </span>
                              </div>
                              <div className="flex items-center space-x-2 flex-1 justify-end min-w-0">
                                <span className="font-medium text-gray-900 truncate" title={match.away_team?.name || ''}>
                                  {teamName(match.away_team)}
                                </span>
                                {match.away_team?.logo && (
                                  <img src={match.away_team.logo} alt="" className="h-8 w-8 rounded-full object-cover shrink-0" />
                                )}
                              </div>
                            </div>

                            <div className="flex items-center justify-between text-sm text-gray-500 border-t border-gray-100 pt-2">
                              <div className="flex items-center space-x-1">
                                <Calendar className="h-3 w-3" />
                                <span>{match.date ? formatDate(match.date) : '日期待定'}</span>
                              </div>
                              <div className="flex items-center space-x-1">
                                <MapPin className="h-3 w-3" />
                                <span>{t('home.leaguesSection')}</span>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Matches;
