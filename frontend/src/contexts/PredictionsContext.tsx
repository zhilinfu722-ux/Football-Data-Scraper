import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { config } from '../config';
import { useTranslation } from 'react-i18next';
import { supabase } from './AuthContext';

interface Prediction {
  id: number;
  match_id: number;
  home_win_probability: number;
  draw_probability: number;
  away_win_probability: number;
  both_teams_score_probability: number;
  over_2_5_goals_probability: number;
  under_2_5_goals_probability: number;
  home_win_or_draw_probability: number;
  away_win_or_draw_probability: number;
  home_handicap_1_5_probability: number;
  away_handicap_1_5_probability: number;
  confidence_score: number;
  prediction_date: string;
  match: {
    id: number;
    date: string;
    home_team: {
      id: number;
      name: string;
      name_zh?: string;
      logo: string;
    };
    away_team: {
      id: number;
      name: string;
      name_zh?: string;
      logo: string;
    };
    league: {
      id: number;
      name: string;
      name_zh?: string;
      logo: string;
    };
  };
}

interface PredictionsContextType {
  predictions: Prediction[];
  loading: boolean;
  error: string | null;
  fetchPredictions: (filters?: any) => Promise<void>;
  fetchTodayPredictions: () => Promise<void>;
  fetchTomorrowPredictions: () => Promise<void>;
  fetchUpcomingPredictions: () => Promise<void>;
  fetchHighConfidencePredictions: () => Promise<void>;
  savePrediction: (predictionId: number) => Promise<void>;
  savedPredictions: Prediction[];
}

const CACHE_TTL = 5 * 60 * 1000;

// Helper: get auth token from Supabase session
async function getAuthToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || null;
}

interface CacheEntry {
  data: Prediction[];
  timestamp: number;
}

const PredictionsContext = createContext<PredictionsContextType | undefined>(undefined);

export const PredictionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [savedPredictions, setSavedPredictions] = useState<Prediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();

  const todayRef = useRef<CacheEntry | null>(null);
  const tomorrowRef = useRef<CacheEntry | null>(null);
  const highConfRef = useRef<CacheEntry | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());

  const isCacheValid = (entry: CacheEntry | null): boolean => {
    if (!entry) return false;
    return Date.now() - entry.timestamp < CACHE_TTL;
  };

  const fetchPredictions = async (filters?: any) => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (filters) {
        Object.entries(filters).forEach(([key, value]) => {
          if (value) params.append(key, value.toString());
        });
      }

      const response = await axios.get(`${config.apiUrl}/predictions?${params}`);

      if (response.data.success) {
        setPredictions(response.data.data.data || []);
      } else {
        throw new Error(response.data.error || t('predictionsContext.fetchFailed'));
      }
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || t('predictionsContext.fetchFailed');
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const fetchTodayPredictions = async () => {
    if (isCacheValid(todayRef.current)) {
      setPredictions(todayRef.current.data);
      return;
    }

    if (inFlightRef.current.has('today')) return;
    inFlightRef.current.add('today');

    setLoading(true);
    setError(null);

    try {
      const response = await axios.get(`${config.apiUrl}/predictions/today`);

      if (response.data.success) {
        const data = response.data.data || [];
        setPredictions(data);
        todayRef.current = { data, timestamp: Date.now() };
      } else {
        throw new Error(response.data.error || t('predictionsContext.fetchTodayFailed'));
      }
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || t('predictionsContext.fetchTodayFailed');
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      inFlightRef.current.delete('today');
      setLoading(false);
    }
  };

  const fetchTomorrowPredictions = async () => {
    if (isCacheValid(tomorrowRef.current)) {
      setPredictions(tomorrowRef.current.data);
      return;
    }

    if (inFlightRef.current.has('tomorrow')) return;
    inFlightRef.current.add('tomorrow');

    setLoading(true);
    setError(null);

    try {
      const response = await axios.get(`${config.apiUrl}/predictions/tomorrow`);

      if (response.data.success) {
        const data = response.data.data || [];
        setPredictions(data);
        tomorrowRef.current = { data, timestamp: Date.now() };
      } else {
        throw new Error(response.data.error || t('predictionsContext.fetchTomorrowFailed'));
      }
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || t('predictionsContext.fetchTomorrowFailed');
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      inFlightRef.current.delete('tomorrow');
      setLoading(false);
    }
  };

  const fetchUpcomingPredictions = async () => {
    if (isCacheValid(todayRef.current)) {
      setPredictions(todayRef.current.data);
      return;
    }

    if (inFlightRef.current.has('upcoming')) return;
    inFlightRef.current.add('upcoming');

    setLoading(true);
    setError(null);

    try {
      const response = await axios.get(`${config.apiUrl}/predictions/upcoming`);

      if (response.data.success) {
        const data = response.data.data || [];
        setPredictions(data);
        todayRef.current = { data, timestamp: Date.now() };
      } else {
        throw new Error(response.data.error || t('predictionsContext.fetchTodayFailed'));
      }
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || t('predictionsContext.fetchTodayFailed');
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      inFlightRef.current.delete('upcoming');
      setLoading(false);
    }
  };

  const fetchHighConfidencePredictions = async () => {
    if (isCacheValid(highConfRef.current)) {
      setPredictions(highConfRef.current.data);
      return;
    }

    if (inFlightRef.current.has('high-conf')) return;
    inFlightRef.current.add('high-conf');

    setLoading(true);
    setError(null);

    try {
      const response = await axios.get(`${config.apiUrl}/predictions/high-confidence`);

      if (response.data.success) {
        const data = response.data.data || [];
        setPredictions(data);
        highConfRef.current = { data, timestamp: Date.now() };
      } else {
        throw new Error(response.data.error || t('predictionsContext.fetchHighConfidenceFailed'));
      }
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || t('predictionsContext.fetchHighConfidenceFailed');
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      inFlightRef.current.delete('high-conf');
      setLoading(false);
    }
  };

  const savePrediction = async (predictionId: number) => {
    const token = await getAuthToken();
    if (!token) {
      toast.error('请先登录后再收藏');
      const redirect = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/login?redirect=${redirect}`;
      return;
    }

    try {
      const response = await axios.post(`${config.apiUrl}/auth/save-prediction`, {
        predictionId
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        toast.success(t('predictionsContext.saveSuccess'));
        await fetchSavedPredictions();
      } else {
        throw new Error(response.data.error || t('predictionsContext.saveFailed'));
      }
    } catch (err: any) {
      if (err.response?.status === 401) {
        // Expose 401 status; let the page decide (e.g. show login prompt)
        toast.error('登录已过期，请重新登录');
      } else {
        const errorMessage = err.response?.data?.error || err.message || t('predictionsContext.saveFailed');
        toast.error(errorMessage);
      }
    }
  };

  const fetchSavedPredictions = async () => {
    const token = await getAuthToken();
    if (!token) {
      setSavedPredictions([]);
      return;
    }

    try {
      const response = await axios.get(`${config.apiUrl}/auth/saved-predictions`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setSavedPredictions(response.data.data || []);
      }
    } catch (err: any) {
      if (err.response?.status !== 401) {
        console.error('Failed to fetch saved predictions:', err);
      }
    }
  };

  useEffect(() => {
    fetchTodayPredictions();
  }, []);

  const value = {
    predictions,
    loading,
    error,
    fetchPredictions,
    fetchTodayPredictions,
    fetchTomorrowPredictions,
    fetchUpcomingPredictions,
    fetchHighConfidencePredictions,
    savePrediction,
    savedPredictions
  };

  return (
    <PredictionsContext.Provider value={value}>
      {children}
    </PredictionsContext.Provider>
  );
};

export const usePredictions = () => {
  const context = useContext(PredictionsContext);
  if (context === undefined) {
    throw new Error('usePredictions must be used within a PredictionsProvider');
  }
  return context;
};
