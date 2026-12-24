import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  TrendingUp, Target, Clock, Shield, BarChart3, Globe,
  ArrowRight, Calendar, Star, RefreshCw, ChevronDown
} from 'lucide-react';
import axios from 'axios';
import { usePredictions } from '../contexts/PredictionsContext';
import PredictionCard from '../components/PredictionCard';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useTranslation } from 'react-i18next';
import { config } from '../config';

// Supported league ids (Champions League, Premier League, La Liga, Serie A,
// Bundesliga, Ligue 1) ordered by tier/popularity heat.
const SUPPORTED_LEAGUE_IDS = [95, 65, 86, 44, 31, 27];

// Official crest URLs from football-data.org (DB has no crest images stored).
const LEAGUE_CREST: Record<number, string> = {
  65: 'https://crests.football-data.org/PL.png',
  86: 'https://crests.football-data.org/PD.png',
  44: 'https://crests.football-data.org/SA.png',
  31: 'https://crests.football-data.org/BL1.png',
  27: 'https://crests.football-data.org/FL1.png',
  95: 'https://crests.football-data.org/CL.png',
};

const Home: React.FC = () => {
  const { predictions, loading, error, fetchTodayPredictions } = usePredictions();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [leagueExpanded, setLeagueExpanded] = useState(false);
  const [dbLeagues, setDbLeagues] = useState<any[]>([]);

  useEffect(() => {
    setSectionError(null);
    fetchTodayPredictions().catch(() => setSectionError('预测加载失败，请重试'));
  }, [fetchTodayPredictions, retryCount]);

  // Fetch real leagues (with crests + Chinese/English names) for the
  // "supported leagues" section; fall back to the static i18n list.
  useEffect(() => {
    axios.get(`${config.apiUrl}/leagues`)
      .then((res) => {
        if (res.data.success) {
          const supported = (res.data.data || []).filter(
            (l: any) => SUPPORTED_LEAGUE_IDS.includes(l.id)
          );
          if (supported.length > 0) {
            // Order by tier/popularity heat, not by name.
            supported.sort(
              (a: any, b: any) =>
                SUPPORTED_LEAGUE_IDS.indexOf(a.id) - SUPPORTED_LEAGUE_IDS.indexOf(b.id)
            );
            setDbLeagues(supported);
          }
        }
      })
      .catch(() => { /* keep static fallback */ });
  }, []);


  const upcoming = predictions.filter((p: any) => p && p.match && !p.is_fallback && p.match.home_team && p.match.away_team);
  const fallback = predictions.filter((p: any) => p && p.match && p.is_fallback && p.match.home_team && p.match.away_team);

  // Beijing-time (UTC+8) date key, so "today" is computed in Beijing time
  // rather than the server/browser UTC date. Uses UTC accessors on the
  // +8h-shifted instant so the result is independent of the browser timezone.
  const beijingDayKey = (iso: string | undefined): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const b = new Date(d.getTime() + 8 * 3600 * 1000);
    return `${b.getUTCFullYear()}-${b.getUTCMonth() + 1}-${b.getUTCDate()}`;
  };
  const nowBeijing = new Date(Date.now() + 8 * 3600 * 1000);
  const todayBeijingKey = `${nowBeijing.getUTCFullYear()}-${nowBeijing.getUTCMonth() + 1}-${nowBeijing.getUTCDate()}`;
  // "今日比赛" counts only matches kicking off TODAY in Beijing time,
  // not the whole 7-day window the /predictions/today endpoint returns.
  const todayCount = predictions.filter(
    (p: any) => p?.match?.date && beijingDayKey(p.match.date) === todayBeijingKey
  ).length;

  const features = [
    { icon: <TrendingUp className="w-8 h-8" />, title: t('home.features')[0].title, description: t('home.features')[0].description },
    { icon: <Target className="w-8 h-8" />, title: t('home.features')[1].title, description: t('home.features')[1].description },
    { icon: <Clock className="w-8 h-8" />, title: t('home.features')[2].title, description: t('home.features')[2].description },
    { icon: <Shield className="w-8 h-8" />, title: t('home.features')[3].title, description: t('home.features')[3].description },
    { icon: <BarChart3 className="w-8 h-8" />, title: t('home.features')[4].title, description: t('home.features')[4].description },
    { icon: <Globe className="w-8 h-8" />, title: t('home.features')[5].title, description: t('home.features')[5].description },
  ];

  const leagues = [
    { name: t('home.leagues')[0]?.name || '英超', country: t('home.leagues')[0]?.country || '🏴', color: 'bg-blue-500' },
    { name: t('home.leagues')[1]?.name || '西甲', country: t('home.leagues')[1]?.country || '🇪🇸', color: 'bg-red-500' },
    { name: t('home.leagues')[2]?.name || '意甲', country: t('home.leagues')[2]?.country || '🇮🇹', color: 'bg-green-500' },
    { name: t('home.leagues')[3]?.name || '德甲', country: t('home.leagues')[3]?.country || '🇩🇪', color: 'bg-yellow-500' },
    { name: t('home.leagues')[4]?.name || '法甲', country: t('home.leagues')[4]?.country || '🇫🇷', color: 'bg-purple-500' },
    { name: t('home.leagues')[5]?.name || '欧冠', country: t('home.leagues')[5]?.country || '🌍', color: 'bg-indigo-500' },
  ];

  const handleRetry = () => {
    setSectionError(null);
    setRetryCount(c => c + 1);
  };

  return (
    <ErrorBoundary>
    <div className="space-y-16">
      {/* Hero */}
      <section className="text-center py-20 bg-gradient-to-br from-primary-600 to-primary-800 text-white rounded-3xl">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }}>
          <h1 className="text-5xl md:text-6xl font-bold mb-6 text-shadow">{t('home.heroTitle')}</h1>
          <p className="text-xl md:text-2xl mb-8 text-primary-100 max-w-3xl mx-auto">{t('home.heroSubtitle')}</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link to="/predictions" className="btn bg-white text-primary-600 hover:bg-gray-100 px-8 py-3 text-lg font-semibold whitespace-nowrap inline-flex items-center gap-1">
              {t('home.viewPredictions')}<ArrowRight className="w-5 h-5" />
            </Link>
            <Link to="/matches" className="btn border-2 border-white text-white hover:bg-white hover:text-primary-600 px-8 py-3 text-lg font-semibold whitespace-nowrap inline-flex items-center">
              {t('home.liveMatches')}
            </Link>
          </div>
        </motion.div>
      </section>

      {/* Quick Stats */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }}
          onClick={() => navigate('/matches')}
          className="card text-center cursor-pointer hover:shadow-lg transition-shadow duration-300 focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">
          <Calendar className="w-12 h-12 text-primary-600 mx-auto mb-4" />
          <h3 className="text-2xl font-bold text-gray-900 mb-2">{t('home.stats.todayMatches')}</h3>
          <p className="text-3xl font-bold text-primary-600">{loading ? '加载中...' : todayCount}</p>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
          onClick={() => navigate('/predictions?tab=high-confidence')}
          className="card text-center cursor-pointer hover:shadow-lg transition-shadow duration-300 focus:outline-none focus:ring-2 focus:ring-warning-400 rounded">
          <Star className="w-12 h-12 text-warning-600 mx-auto mb-4" />
          <h3 className="text-2xl font-bold text-gray-900 mb-2">{t('home.stats.highConfidence')}</h3>
          <p className="text-3xl font-bold text-warning-600">
            {loading ? '加载中...' : predictions.filter((p: any) => (p.confidence_score || 0) >= 0.6).length}
          </p>
          <p className="text-xs text-gray-400 mt-1" title="置信度基于历史样本量，非胜率">基于历史样本量</p>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.3 }}
          onClick={() => navigate('/leagues')}
          className="card text-center cursor-pointer hover:shadow-lg transition-shadow duration-300 focus:outline-none focus:ring-2 focus:ring-success-400 rounded">
          <Globe className="w-12 h-12 text-success-600 mx-auto mb-4" />
          <h3 className="text-2xl font-bold text-gray-900 mb-2">{t('home.stats.leaguesCovered')}</h3>
          <p className="text-3xl font-bold text-success-600">101</p>
        </motion.div>
      </section>

      {/* Predictions - split upcoming vs fallback */}
      <section>
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-3xl font-bold text-gray-900">赛前预测</h2>
          <Link to="/predictions" className="btn btn-primary flex items-center focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">
            {t('home.viewAll')}<ArrowRight className="ml-2 w-4 h-4" />
          </Link>
        </div>

        {sectionError ? (
          <div className="card text-center py-12">
            <p className="text-red-600 text-lg mb-4">{sectionError}</p>
            <button onClick={handleRetry} className="btn btn-primary inline-flex items-center focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">
            <RefreshCw className="w-4 h-4 mr-2" />重试
          </button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card animate-pulse">
                <div className="h-4 bg-gray-200 rounded mb-4"></div>
                <div className="h-4 bg-gray-200 rounded mb-2"></div>
                <div className="h-4 bg-gray-200 rounded w-3/4"></div>
              </div>
            ))}
          </div>
        ) : upcoming.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {upcoming.slice(0, 6).map((p) => (
              <PredictionCard key={p.match_id ?? p.id} prediction={p} />
            ))}
          </div>
        ) : fallback.length > 0 ? (
          <div className="space-y-6">
            <div className="card bg-amber-50 border border-amber-200 p-4 text-sm text-amber-700">
              当前无未来赛程，展示最近已完赛回退数据
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {fallback.slice(0, 6).map((p) => (
                <PredictionCard key={p.match_id ?? p.id} prediction={p} />
              ))}
            </div>
          </div>
        ) : (
          <div className="card text-center py-12">
            <p className="text-gray-500 text-lg">{t('home.noPredictions')}</p>
            <Link to="/predictions" className="btn btn-primary mt-4 inline-block focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">
              {t('home.viewAll')}<ArrowRight className="ml-2 w-4 h-4" />
            </Link>
          </div>
        )}
      </section>

      {/* Features */}
      <section>
        <h2 className="text-3xl font-bold text-gray-900 text-center mb-12">{t('home.featuresTitle')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => (
            <motion.div key={index} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: index * 0.1 }}
              className="card text-center hover:shadow-lg transition-shadow duration-300">
              <div className="text-primary-600 mb-4 flex justify-center">{feature.icon}</div>
              <h3 className="text-xl font-semibold text-gray-900 mb-3">{feature.title}</h3>
              <p className="text-gray-600">{feature.description}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Supported Leagues */}
      <section>
        <div className="flex justify-between items-center mb-12">
          <h2 className="text-3xl font-bold text-gray-900 text-center w-full">{t('home.leaguesSection')}</h2>
          <button onClick={() => setLeagueExpanded(!leagueExpanded)} className="text-sm text-gray-500 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-400 rounded px-2 py-1">
            {leagueExpanded ? '收起' : '展开全部'}
            <ChevronDown className={`w-4 h-4 ml-1 transition-transform ${leagueExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {(leagueExpanded ? dbLeagues : dbLeagues.slice(0, 6)).length > 0
            ? (leagueExpanded ? dbLeagues : dbLeagues.slice(0, 6)).map((league, index) => (
                <motion.div key={league.id ?? index} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, delay: index * 0.1 }}
                  onClick={() => navigate('/leagues')}
                  className="card flex items-center space-x-4 hover:shadow-lg transition-shadow duration-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-gray-400 rounded">
                  {LEAGUE_CREST[league.id] || league.logo
                    ? <img src={LEAGUE_CREST[league.id] || league.logo} alt={league.name_zh || league.name} className="w-12 h-12 rounded-full object-cover shrink-0" />
                    : (
                      <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold shrink-0">
                        {((league.name || league.name_zh || '?').trim() || '?').charAt(0).toUpperCase()}
                      </div>
                    )}
                  <div className="min-w-0">
                    <h3 className="font-semibold text-gray-900 truncate" title={league.name_zh || league.name}>
                      {league.name_zh || league.name}
                    </h3>
                    <p className="text-gray-500 text-sm truncate">{league.name}</p>
                  </div>
                </motion.div>
              ))
            : (leagueExpanded ? leagues : leagues.slice(0, 6)).map((league, index) => (
                <motion.div key={index} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, delay: index * 0.1 }}
                  onClick={() => navigate('/leagues')}
                  className="card flex items-center space-x-4 hover:shadow-lg transition-shadow duration-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-gray-400 rounded">
                  <div className="w-12 h-12 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold shrink-0">
                    {((league.name || league.name_zh || '?').trim() || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-gray-900 truncate" title={league.name_zh || league.name}>
                      {league.name}
                    </h3>
                    <p className="text-gray-600 text-sm">{league.country}</p>
                  </div>
                </motion.div>
              ))}
        </div>
      </section>

      {/* CTA */}
      <section className="text-center py-16 bg-gradient-to-r from-primary-50 to-primary-100 rounded-3xl">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }}>
          <h2 className="text-4xl font-bold text-gray-900 mb-6">{t('home.ctaTitle')}</h2>
          <p className="text-xl text-gray-600 mb-8 max-w-2xl mx-auto">{t('home.ctaSubtitle')}</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link to="/register" className="btn btn-primary px-8 py-3 text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">{t('home.getStartedFree')}</Link>
            <Link to="/predictions" className="btn btn-secondary px-8 py-3 text-lg font-semibold focus:outline-none focus:ring-2 focus:ring-primary-400 rounded">{t('home.browsePredictions')}</Link>
          </div>
        </motion.div>
      </section>

      {/* Disclaimer */}
      <section className="text-center py-8 px-4">
        <p className="text-sm text-gray-400">预测仅供参考，不构成任何投注建议</p>
      </section>
    </div>
    </ErrorBoundary>
  );
};

export default Home;
