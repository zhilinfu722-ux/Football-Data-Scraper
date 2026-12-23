import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  TrendingUp, 
  Target, 
  Clock, 
  Shield, 
  BarChart3, 
  Globe,
  ArrowRight,
  Calendar,
  Star
} from 'lucide-react';
import { usePredictions } from '../contexts/PredictionsContext';
import PredictionCard from '../components/PredictionCard';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useTranslation } from 'react-i18next';

const Home: React.FC = () => {
  const { predictions, loading, fetchTodayPredictions } = usePredictions();
  const { t } = useTranslation();

  React.useEffect(() => {
    fetchTodayPredictions();
  }, [fetchTodayPredictions]);

  const features = [
    {
      icon: <TrendingUp className="w-8 h-8" />,
      title: t('home.features')[0].title,
      description: t('home.features')[0].description
    },
    {
      icon: <Target className="w-8 h-8" />,
      title: t('home.features')[1].title,
      description: t('home.features')[1].description
    },
    {
      icon: <Clock className="w-8 h-8" />,
      title: t('home.features')[2].title,
      description: t('home.features')[2].description
    },
    {
      icon: <Shield className="w-8 h-8" />,
      title: t('home.features')[3].title,
      description: t('home.features')[3].description
    },
    {
      icon: <BarChart3 className="w-8 h-8" />,
      title: t('home.features')[4].title,
      description: t('home.features')[4].description
    },
    {
      icon: <Globe className="w-8 h-8" />,
      title: t('home.features')[5].title,
      description: t('home.features')[5].description
    }
  ];

  const leagues = [
    { name: t('home.leagues')[0].name, country: t('home.leagues')[0].country, color: 'bg-blue-500' },
    { name: t('home.leagues')[1].name, country: t('home.leagues')[1].country, color: 'bg-red-500' },
    { name: t('home.leagues')[2].name, country: t('home.leagues')[2].country, color: 'bg-green-500' },
    { name: t('home.leagues')[3].name, country: t('home.leagues')[3].country, color: 'bg-yellow-500' },
    { name: t('home.leagues')[4].name, country: t('home.leagues')[4].country, color: 'bg-purple-500' },
    { name: t('home.leagues')[5].name, country: t('home.leagues')[5].country, color: 'bg-indigo-500' }
  ];

  return (
    <ErrorBoundary>
    <div className="space-y-16">
      {/* Hero Section */}
      <section className="text-center py-20 bg-gradient-to-br from-primary-600 to-primary-800 text-white rounded-3xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
        >
          <h1 className="text-5xl md:text-6xl font-bold mb-6 text-shadow">
            {t('home.heroTitle')}
          </h1>
          <p className="text-xl md:text-2xl mb-8 text-primary-100 max-w-3xl mx-auto">
            {t('home.heroSubtitle')}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              to="/predictions"
              className="btn bg-white text-primary-600 hover:bg-gray-100 px-8 py-3 text-lg font-semibold"
            >
              {t('home.viewPredictions')}
              <ArrowRight className="ml-2 w-5 h-5" />
            </Link>
            <Link
              to="/matches"
              className="btn border-2 border-white text-white hover:bg-white hover:text-primary-600 px-8 py-3 text-lg font-semibold"
            >
              {t('home.liveMatches')}
            </Link>
          </div>
        </motion.div>
      </section>

      {/* Quick Stats - clickable cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          onClick={() => window.location.href = '/matches'}
          className="card text-center cursor-pointer hover:shadow-lg transition-shadow duration-300"
        >
          <Calendar className="w-12 h-12 text-primary-600 mx-auto mb-4" />
          <h3 className="text-2xl font-bold text-gray-900 mb-2">{t('home.stats.todayMatches')}</h3>
          <p className="text-3xl font-bold text-primary-600">
            {loading ? '...' : predictions.length}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          onClick={() => window.location.href = '/predictions?tab=high-confidence'}
          className="card text-center cursor-pointer hover:shadow-lg transition-shadow duration-300"
        >
          <Star className="w-12 h-12 text-warning-600 mx-auto mb-4" />
          <h3 className="text-2xl font-bold text-gray-900 mb-2">{t('home.stats.highConfidence')}</h3>
          <p className="text-3xl font-bold text-warning-600">
            {loading ? '...' : predictions.filter(p => (p.confidence_score || 0) >= 0.6).length}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          onClick={() => window.location.href = '/leagues'}
          className="card text-center cursor-pointer hover:shadow-lg transition-shadow duration-300"
        >
          <Globe className="w-12 h-12 text-success-600 mx-auto mb-4" />
          <h3 className="text-2xl font-bold text-gray-900 mb-2">{t('home.stats.leaguesCovered')}</h3>
          <p className="text-3xl font-bold text-success-600">101</p>
        </motion.div>
      </section>

      {/* Predictions Preview */}
      <section>
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-3xl font-bold text-gray-900">
            {predictions.length > 0 && predictions.some((p: any) => p.is_fallback)
              ? '近期回测 / 演示预测'
              : t('home.predictionsSection')}
          </h2>
          <Link
            to="/predictions"
            className="btn btn-primary flex items-center"
          >
            {t('home.viewAll')}
            <ArrowRight className="ml-2 w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card animate-pulse">
                <div className="h-4 bg-gray-200 rounded mb-4"></div>
                <div className="h-4 bg-gray-200 rounded mb-2"></div>
                <div className="h-4 bg-gray-200 rounded w-3/4"></div>
              </div>
            ))}
          </div>
        ) : predictions.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {predictions.slice(0, 6).map((prediction, index) => (
              <PredictionCard key={`match-${prediction.match_id}-index-${index}`} prediction={prediction} />
            ))}
          </div>
        ) : (
          <div className="card text-center py-12">
            <p className="text-gray-500 text-lg">{t('home.noPredictions')}</p>
          </div>
        )}
      </section>

      {/* Features */}
      <section>
        <h2 className="text-3xl font-bold text-gray-900 text-center mb-12">
          {t('home.featuresTitle')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: index * 0.1 }}
              className="card text-center hover:shadow-lg transition-shadow duration-300"
            >
              <div className="text-primary-600 mb-4 flex justify-center">
                {feature.icon}
              </div>
              <h3 className="text-xl font-semibold text-gray-900 mb-3">
                {feature.title}
              </h3>
              <p className="text-gray-600">
                {feature.description}
              </p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Supported Leagues */}
      <section>
        <h2 className="text-3xl font-bold text-gray-900 text-center mb-12">
          {t('home.leaguesSection')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {leagues.map((league, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: index * 0.1 }}
              onClick={() => window.location.href = '/leagues'}
              className="card flex items-center space-x-4 hover:shadow-lg transition-shadow duration-300 cursor-pointer"
            >
              <div className={`w-12 h-12 rounded-full ${league.color} flex items-center justify-center text-white font-bold`}>
                {(league.name || '?').charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">{league.name || '未知联赛'}</h3>
                <p className="text-gray-600">{league.country}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* CTA Section */}
      <section className="text-center py-16 bg-gradient-to-r from-primary-50 to-primary-100 rounded-3xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
        >
          <h2 className="text-4xl font-bold text-gray-900 mb-6">
            {t('home.ctaTitle')}
          </h2>
          <p className="text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
            {t('home.ctaSubtitle')}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              to="/register"
              className="btn btn-primary px-8 py-3 text-lg font-semibold"
            >
              {t('home.getStartedFree')}
            </Link>
            <Link
              to="/predictions"
              className="btn btn-secondary px-8 py-3 text-lg font-semibold"
            >
              {t('home.browsePredictions')}
            </Link>
          </div>
        </motion.div>
      </section>
    </div>
    </ErrorBoundary>
  );
};

export default Home;
