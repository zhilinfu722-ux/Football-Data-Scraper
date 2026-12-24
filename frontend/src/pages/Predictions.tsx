import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { 
  Calendar, 
  Star
} from 'lucide-react';
import { usePredictions } from '../contexts/PredictionsContext';
import PredictionCard from '../components/PredictionCard';
import { useTranslation } from 'react-i18next';

const Predictions: React.FC = () => {
  const { 
    predictions, 
    loading, 
    error, 
    fetchTodayPredictions, 
    fetchTomorrowPredictions,
    fetchHighConfidencePredictions,
    fetchUpcomingPredictions,
    savePrediction 
  } = usePredictions();
  const { t } = useTranslation();

  const [sortBy, setSortBy] = useState('confidence');
  const [view, setView] = useState<'today' | 'tomorrow' | 'upcoming' | 'high-confidence'>('today');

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
    }
  }, [view, fetchTodayPredictions, fetchTomorrowPredictions, fetchUpcomingPredictions, fetchHighConfidencePredictions]);

  const handleSavePrediction = async (predictionId: number) => {
    try {
      await savePrediction(predictionId);
    } catch (error) {
      console.error('Failed to save prediction:', error);
    }
  };

  const sortedPredictions = [...predictions].sort((a, b) => {
    // High-confidence view always sorts by confidence desc first, then date.
    const primaryA = view === 'high-confidence' ? (a.confidence_score || 0) : 0;
    const primaryB = view === 'high-confidence' ? (b.confidence_score || 0) : 0;
    let cmp = 0;
    if (view === 'high-confidence') {
      cmp = primaryB - primaryA;
    } else {
      switch (sortBy) {
        case 'confidence':
          cmp = (b.confidence_score || 0) - (a.confidence_score || 0);
          break;
        case 'date':
          cmp = new Date((a.match?.date) || 0).getTime() - new Date((b.match?.date) || 0).getTime();
          break;
        case 'home-win':
          cmp = (b.home_win_probability || 0) - (a.home_win_probability || 0);
          break;
        case 'away-win':
          cmp = (b.away_win_probability || 0) - (a.away_win_probability || 0);
          break;
      }
    }
    // Secondary: date ascending so same-day matches stay grouped
    if (cmp === 0) {
      cmp = new Date((a.match?.date) || 0).getTime() - new Date((b.match?.date) || 0).getTime();
    }
    return cmp;
  });

  // Group by Beijing date (UTC+8) so each section header matches match dates.
  const beijingDayLabel = (iso: string | undefined): string => {
    if (!iso) return '日期待定';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '日期待定';
    const b = new Date(d.getTime() + 8 * 3600 * 1000);
    return `${b.getUTCMonth() + 1}月${b.getUTCDate()}日`;
  };
  const groupedPredictions = sortedPredictions.reduce<Record<string, any[]>>((acc, p) => {
    const day = beijingDayLabel(p?.match?.date);
    (acc[day] = acc[day] || []).push(p);
    return acc;
  }, {});
  const groupedOrder = Object.keys(groupedPredictions);

  const viewOptions = [
    { key: 'today', label: t('predictions.tabs.today'), icon: Calendar },
    { key: 'tomorrow', label: t('predictions.tabs.tomorrow'), icon: Calendar },
    { key: 'upcoming', label: t('predictions.tabs.upcoming'), icon: Calendar },
    { key: 'high-confidence', label: t('predictions.tabs.highConfidence'), icon: Star },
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
          {loading ? t('predictions.loading') : t('predictions.count', { count: sortedPredictions.filter((p: any) => p && p.match && p.match.home_team && p.match.away_team).length })}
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
      ) : sortedPredictions.filter((p: any) => p && p.match && p.match.home_team && p.match.away_team).length > 0 ? (
        <div className="space-y-8">
          {groupedOrder.map((day) => (
            <div key={day} className="space-y-4">
              <div className="flex items-center space-x-2 sticky top-16 z-10 bg-white py-1">
                <Calendar className="h-4 w-4 text-gray-400" />
                <span className="text-sm font-semibold text-gray-700">{day}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {groupedPredictions[day]
                  .filter((p: any) => p && p.match && p.match.home_team && p.match.away_team)
                  .map((prediction, index) => (
                  <motion.div
                    key={`match-${prediction.match_id ?? prediction.id}-${day}-${index}`}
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
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card text-center py-12">
          <p className="text-gray-500 text-lg">{t('predictions.empty')}</p>
        </div>
      )}
    </div>
  );
};

export default Predictions;
