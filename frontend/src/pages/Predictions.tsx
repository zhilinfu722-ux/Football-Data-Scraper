import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { 
  Filter, 
  Calendar, 
  Star, 
  TrendingUp,
  ArrowUpDown,
  Search
} from 'lucide-react';
import { usePredictions } from '../contexts/PredictionsContext';
import PredictionCard from '../components/PredictionCard';
import { useTranslation } from 'react-i18next';

const Predictions: React.FC = () => {
  const { 
    predictions, 
    loading, 
    error, 
    fetchPredictions, 
    fetchTodayPredictions, 
    fetchTomorrowPredictions,
    fetchHighConfidencePredictions,
    fetchUpcomingPredictions,
    savePrediction 
  } = usePredictions();
  const { t } = useTranslation();

  const [filters, setFilters] = useState({
    league: '',
    minConfidence: '',
    maxConfidence: '',
    dateFrom: '',
    dateTo: ''
  });

  const [sortBy, setSortBy] = useState('confidence');
  const [view, setView] = useState<'today' | 'tomorrow' | 'upcoming' | 'all' | 'high-confidence'>('upcoming');

  useEffect(() => {
    switch (view) {
      case 'today':
        fetchTodayPredictions();
        break;
      case 'tomorrow':
        fetchTomorrowPredictions();
        break;
      case 'upcoming':
        fetchUpcomingPredictions();
        break;
      case 'high-confidence':
        fetchHighConfidencePredictions();
        break;
      case 'all':
        fetchPredictions(filters);
        break;
    }
  }, [view, filters, fetchTodayPredictions, fetchTomorrowPredictions, fetchUpcomingPredictions, fetchHighConfidencePredictions, fetchPredictions]);

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const handleSavePrediction = async (predictionId: number) => {
    try {
      await savePrediction(predictionId);
    } catch (error) {
      console.error('Failed to save prediction:', error);
    }
  };

  const sortedPredictions = [...predictions].sort((a, b) => {
    switch (sortBy) {
      case 'confidence':
        return (b.confidence_score || 0) - (a.confidence_score || 0);
      case 'date':
        return new Date((a.match?.date) || 0).getTime() - new Date((b.match?.date) || 0).getTime();
      case 'home-win':
        return (b.home_win_probability || 0) - (a.home_win_probability || 0);
      case 'away-win':
        return (b.away_win_probability || 0) - (a.away_win_probability || 0);
      default:
        return 0;
    }
  });

  const viewOptions = [
    { key: 'upcoming', label: t('predictions.tabs.today'), icon: Calendar },
    { key: 'today', label: t('predictions.tabs.today'), icon: Calendar },
    { key: 'tomorrow', label: t('predictions.tabs.tomorrow'), icon: Calendar },
    { key: 'high-confidence', label: t('predictions.tabs.highConfidence'), icon: Star },
    { key: 'all', label: t('predictions.tabs.all'), icon: TrendingUp }
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">
          {t('predictions.title')}
        </h1>
        <p className="text-xl text-gray-600 max-w-2xl mx-auto">
          {t('predictions.subtitle')}
        </p>
      </div>

      {/* View Tabs */}
      <div className="flex flex-wrap justify-center gap-2">
        {viewOptions.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.key}
              onClick={() => setView(option.key as any)}
              className={`flex items-center space-x-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                view === option.key
                  ? 'bg-primary-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      {view === 'all' && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="card"
        >
          <div className="flex items-center space-x-2 mb-4">
            <Filter className="w-5 h-5 text-gray-600" />
            <h3 className="text-lg font-semibold text-gray-900">{t('predictions.filters.title')}</h3>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('predictions.filters.league')}
              </label>
              <select
                value={filters.league}
                onChange={(e) => handleFilterChange('league', e.target.value)}
                className="input"
              >
                <option value="">{t('predictions.filters.allLeagues')}</option>
                <option value="39">{t('predictions.leagueOptions.premier')}</option>
                <option value="140">{t('predictions.leagueOptions.laLiga')}</option>
                <option value="135">{t('predictions.leagueOptions.serieA')}</option>
                <option value="78">{t('predictions.leagueOptions.bundesliga')}</option>
                <option value="61">{t('predictions.leagueOptions.ligue1')}</option>
                <option value="2">{t('predictions.leagueOptions.championsLeague')}</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('predictions.filters.minConfidence')}
              </label>
              <input
                type="number"
                min="0"
                max="1"
                step="0.1"
                value={filters.minConfidence}
                onChange={(e) => handleFilterChange('minConfidence', e.target.value)}
                className="input"
                placeholder="0.0"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('predictions.filters.maxConfidence')}
              </label>
              <input
                type="number"
                min="0"
                max="1"
                step="0.1"
                value={filters.maxConfidence}
                onChange={(e) => handleFilterChange('maxConfidence', e.target.value)}
                className="input"
                placeholder="1.0"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('predictions.filters.fromDate')}
              </label>
              <input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => handleFilterChange('dateFrom', e.target.value)}
                className="input"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('predictions.filters.toDate')}
              </label>
              <input
                type="date"
                value={filters.dateTo}
                onChange={(e) => handleFilterChange('dateTo', e.target.value)}
                className="input"
              />
            </div>
          </div>
        </motion.div>
      )}

      {/* Sort Options */}
      <div className="flex justify-between items-center">
        <div className="flex items-center space-x-4">
          <span className="text-sm font-medium text-gray-700">{t('predictions.sort.label')}</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="input w-auto"
          >
            <option value="confidence">{t('predictions.sort.confidence')}</option>
            <option value="date">{t('predictions.sort.date')}</option>
            <option value="home-win">{t('predictions.sort.homeWinProbability')}</option>
            <option value="away-win">{t('predictions.sort.awayWinProbability')}</option>
          </select>
        </div>

        <div className="text-sm text-gray-600">
          {loading ? t('predictions.loading') : t('predictions.count', { count: sortedPredictions.length })}
        </div>
      </div>

      {/* Predictions Grid */}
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
      ) : sortedPredictions.length > 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {sortedPredictions.map((prediction, index) => (
            <motion.div
              key={prediction.id ?? prediction.match_id ?? `${prediction.match?.home_team?.name}-${prediction.match?.away_team?.name}-${prediction.match?.date}-${index}`}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.1 }}
            >
              <PredictionCard 
                prediction={prediction} 
                onSave={handleSavePrediction}
              />
            </motion.div>
          ))}
        </motion.div>
      ) : (
        <div className="card text-center py-12">
          <p className="text-gray-500 text-lg">{t('predictions.empty')}</p>
        </div>
      )}

      {/* Load More Button */}
      {view === 'all' && sortedPredictions.length > 0 && (
        <div className="text-center">
          <button className="btn btn-primary">
            {t('predictions.loadMore')}
          </button>
        </div>
      )}
    </div>
  );
};

export default Predictions;
