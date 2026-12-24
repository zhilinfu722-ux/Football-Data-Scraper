import React, { useState, useEffect, useRef } from 'react';
import { User, Settings, LogOut, Heart, Calendar, Link2, RefreshCw } from 'lucide-react';
import { useAuth, supabase } from '../contexts/AuthContext';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { formatToBeijingDate } from '../utils/date';

interface SavedPrediction {
  id: number;
  prediction: {
    id: number;
    match: {
      home_team: { name: string; name_zh?: string };
      away_team: { name: string; name_zh?: string };
      date: string;
      league: { name: string; name_zh?: string };
    };
    predicted_winner: string;
    confidence: number;
  };
  created_at: string;
}

const Profile: React.FC = () => {
  const { user, signOut } = useAuth();
  const [savedPredictions, setSavedPredictions] = useState<SavedPrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const { t } = useTranslation();
  const fetchRef = useRef(false);

  useEffect(() => {
    if (user && !fetchRef.current) {
      fetchRef.current = true;
      fetchSavedPredictions();
    }
  }, [user]);

  const fetchSavedPredictions = async () => {
    setFetchError(false);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';
      if (!token) { setLoading(false); return; }
      const response = await fetch(`${import.meta.env.VITE_REACT_APP_API_URL || import.meta.env.REACT_APP_API_URL}/auth/saved-predictions`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) setSavedPredictions(data.data || []);
      else { setFetchError(true); setLoading(false); }
    } catch {
      setFetchError(true);
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    try { await signOut(); toast.success(t('profile.signedOutSuccess')); }
    catch { toast.error(t('profile.signOutFailed')); }
  };

  if (!user) {
    return (
      <div className="text-center py-12">
        <User className="h-16 w-16 text-gray-400 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-gray-900 mb-2">{t('profile.pleaseSignIn')}</h3>
        <p className="text-gray-500">{t('profile.needSignIn')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Profile Header */}
      <div className="bg-white rounded-lg shadow-md p-6">
        <div className="flex items-center space-x-4">
          <div className="h-16 w-16 bg-blue-600 rounded-full flex items-center justify-center shrink-0">
            <User className="h-8 w-8 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-gray-900 truncate" title={user.email || ''}>{user.email}</h1>
            <p className="text-gray-600 text-sm">{t('profile.memberSince', { date: new Date(user.created_at || Date.now()).toLocaleDateString() })}</p>
          </div>
          <button onClick={handleSignOut} className="flex items-center space-x-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors focus:outline-none focus:ring-2 focus:ring-red-400 shrink-0">
            <LogOut className="h-4 w-4" /><span>{t('profile.signOut')}</span>
          </button>
        </div>
      </div>

      {/* Saved Predictions */}
      <div className="bg-white rounded-lg shadow-md p-6">
        <div className="flex items-center space-x-2 mb-6">
          <Heart className="h-6 w-6 text-red-500" />
          <h2 className="text-xl font-semibold text-gray-900">{t('profile.savedPredictions')}</h2>
        </div>

        {loading ? (
          <div className="flex justify-center items-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          </div>
        ) : fetchError ? (
          <div className="text-center py-8">
            <p className="text-red-500 text-lg mb-4">加载失败，请重试</p>
            <button onClick={fetchSavedPredictions} className="inline-flex items-center px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-400">
              <RefreshCw className="w-4 h-4 mr-2" />重试
            </button>
          </div>
        ) : savedPredictions.length === 0 ? (
          <div className="text-center py-8">
            <Heart className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">{t('profile.noSavedPredictions')}</h3>
            <p className="text-gray-500 mb-4">{t('profile.startSaving')}</p>
            <Link to="/predictions" className="inline-flex items-center px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-400">
              <Link2 className="w-4 h-4 mr-2" />去浏览今日预测
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {savedPredictions.map((sp) => (
              <div key={sp.id} className="border border-gray-200 rounded-lg p-4 hover:bg-gray-50 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-2 mb-2">
                      <Calendar className="h-4 w-4 text-gray-400" />
                      <span className="text-sm text-gray-500">
                        {sp.prediction?.match?.date ? formatToBeijingDate(sp.prediction.match.date) : '日期待定'}
                      </span>
                    </div>
                    <h3 className="font-semibold text-gray-900 truncate">
                      {sp.prediction?.match?.home_team?.name_zh || sp.prediction?.match?.home_team?.name || '未知'}{' vs '}
                      {sp.prediction?.match?.away_team?.name_zh || sp.prediction?.match?.away_team?.name || '未知'}
                    </h3>
                    <p className="text-sm text-gray-600 truncate">
                      {sp.prediction?.match?.league ? (sp.prediction.match.league.name_zh || sp.prediction.match.league.name) : ''}
                    </p>
                    <div className="flex items-center space-x-4 mt-2">
                      <span className="text-sm font-medium text-blue-600">{t('profile.predictionLabel', { winner: sp.prediction?.predicted_winner || '' })}</span>
                      <span className="text-sm text-gray-500">{t('profile.confidenceLabel', { confidence: sp.prediction?.confidence || 0 })}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Settings */}
      <div className="bg-white rounded-lg shadow-md p-6">
        <div className="flex items-center space-x-2 mb-6">
          <Settings className="h-6 w-6 text-gray-600" />
          <h2 className="text-xl font-semibold text-gray-900">{t('profile.settings')}</h2>
        </div>
        <div className="space-y-4">
          {[{ label: t('profile.emailNotifications') }, { label: t('profile.darkMode') }].map((item, i) => (
            <div key={i} className="flex items-center justify-between py-2">
              <span className="text-gray-700">{item.label}</span>
              <button className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-400">{t('profile.comingSoon')}</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Profile;
