import React, { useState, useEffect } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Calendar, Trophy, Target, Star } from 'lucide-react';
import axios from 'axios';
import { config } from '../config';
import { formatToBeijingTime } from '../utils/date';

// Largest remainder method: guarantee home + draw + away === 100%
function normalizeProbabilities(probs: { home: number; draw: number; away: number }) {
  const raw = [probs.home, probs.draw, probs.away].map(v =>
    Number.isFinite(v) && v > 0 ? v : 0
  );
  const sum = raw[0] + raw[1] + raw[2];
  if (sum <= 0) return { home: 34, draw: 33, away: 33 };
  const scaled = raw.map((v) => {
    const pct = (v / sum) * 100;
    return { floor: Math.floor(pct), remainder: pct - Math.floor(pct) };
  });
  let remaining = 100 - scaled.reduce((acc, item) => acc + item.floor, 0);
  const byRemainder = [...scaled].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < remaining; i++) byRemainder[i % 3].floor += 1;
  return { home: scaled[0].floor, draw: scaled[1].floor, away: scaled[2].floor };
}

const PredictionDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const [prediction, setPrediction] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchPrediction();
  }, [id]);

  const fetchPrediction = async () => {
    setLoading(true);
    setError(null);
    try {
      // 1) Try the stored prediction (DB) for this match.
      try {
        const res = await axios.get(`${config.apiUrl}/predictions/match/${id}`);
        if (res.data.success && res.data.data) {
          setPrediction(res.data.data);
          return;
        }
      } catch { /* fall through to cold-start lookup */ }

      // 2) Fallback: cold-start predictions are generated in-memory (id=0,
      //    not persisted), so find this match inside the upcoming/today list.
      const res = await axios.get(`${config.apiUrl}/predictions/upcoming`);
      if (res.data.success) {
        const found = (res.data.data || []).find(
          (p: any) => String(p.match_id) === String(id) || String(p.match?.id) === String(id)
        );
        if (found) {
          setPrediction(found);
          return;
        }
      }
      const todayRes = await axios.get(`${config.apiUrl}/predictions/today`);
      if (todayRes.data.success) {
          const found = (todayRes.data.data || []).find(
            (p: any) => String(p.match_id) === String(id) || String(p.match?.id) === String(id)
          );
          if (found) {
            setPrediction(found);
            return;
          }
        }
      setError('预测详情不存在');
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  const teamName = (team: any) => team ? (team.name_zh || team.name || '未知') : '未知';

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (error || !prediction) {
    return (
      <div className="card text-center py-12">
        <p className="text-red-600 text-lg mb-4">{error || '预测不存在'}</p>
        <Link to={(location.state as any)?.from || '/predictions'} className="btn btn-primary inline-flex items-center">
          <ArrowLeft className="w-4 h-4 mr-2" />
          返回预测
        </Link>
      </div>
    );
  }

  const match = prediction.match || {};
  const probs = normalizeProbabilities({
    home: prediction.home_win_probability || 0,
    draw: prediction.draw_probability || 0,
    away: prediction.away_win_probability || 0,
  });
  const outcome =
    probs.home >= probs.draw && probs.home >= probs.away
      ? { tag: '主队胜', winner: teamName(match.home_team) }
      : probs.away >= probs.home && probs.away >= probs.draw
      ? { tag: '客队胜', winner: teamName(match.away_team) }
      : { tag: '平局', winner: '平局' };
  const confidence = Math.max(0, Math.min(100, Math.round((prediction.confidence_score || 0) * 100)));
  const bestScore = prediction.best_score || '';
  const backTo = (location.state as any)?.from || '/predictions';

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <Link to={backTo} className="inline-flex items-center text-sm text-gray-600 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-400 rounded px-2 py-1">
        <ArrowLeft className="w-4 h-4 mr-1" />
        {(location.state as any)?.fromLabel || '返回预测'}
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="card"
      >
        {/* League + date */}
        <div className="flex items-center space-x-2 mb-6 pb-4 border-b border-gray-100">
          {match.league?.logo && (
            <img src={match.league.logo} alt="" className="h-6 w-6 rounded-full" />
          )}
          <span className="text-sm font-medium text-gray-700">
            {match.league ? (match.league.name_zh || match.league.name) : '未知联赛'}
          </span>
          <span className="ml-auto inline-flex items-center text-xs text-gray-500">
            <Calendar className="h-3 w-3 mr-1" />
            {match.date ? formatToBeijingTime(match.date) : '日期待定'}
          </span>
        </div>

        {/* Teams */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex-1 text-center">
            {match.home_team?.logo && (
              <img src={match.home_team.logo} alt="" className="h-16 w-16 mx-auto rounded-full object-cover mb-2" />
            )}
            <p className="font-semibold text-gray-900">{teamName(match.home_team)}</p>
          </div>
          <div className="px-6">
            <p className="text-2xl font-bold text-gray-400">VS</p>
          </div>
          <div className="flex-1 text-center">
            {match.away_team?.logo && (
              <img src={match.away_team.logo} alt="" className="h-16 w-16 mx-auto rounded-full object-cover mb-2" />
            )}
            <p className="font-semibold text-gray-900">{teamName(match.away_team)}</p>
          </div>
        </div>

        {/* Predicted outcome */}
        <div className="rounded-lg bg-primary-50 p-4 mb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="h-5 w-5 text-primary-600" />
              <span className="text-sm font-medium text-gray-700">AI 预测结果</span>
            </div>
            <span className="text-xs px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 font-medium">
              {outcome.tag}
            </span>
          </div>
          <p className="text-lg font-semibold text-gray-900 mt-2">{outcome.winner}</p>
        </div>

        {/* Confidence */}
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm text-gray-600">置信度评分</span>
          <span className={`text-sm font-semibold ${confidence >= 60 ? 'text-green-600' : confidence >= 45 ? 'text-yellow-600' : 'text-red-600'}`}>
          {confidence}%
        </span>
        </div>
        <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden mb-4">
          <div
            className="h-full bg-primary-600 rounded-full transition-all"
            style={{ width: `${confidence}%` }}
          />
        </div>

        {/* Probability bar */}
        <div className="mb-4">
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100">
            <div style={{ width: `${probs.home}%` }} className="bg-blue-600" title={`主队胜 ${probs.home}%`} />
            <div style={{ width: `${probs.draw}%` }} className="bg-slate-400" title={`平局 ${probs.draw}%`} />
            <div style={{ width: `${probs.away}%` }} className="bg-emerald-600" title={`客队胜 ${probs.away}%`} />
          </div>
          <div className="flex justify-between text-xs text-gray-600 mt-1 tabular-nums">
            <span>主胜 {probs.home}%</span>
            <span>平 {probs.draw}%</span>
            <span>客胜 {probs.away}%</span>
          </div>
        </div>

        {/* Best score */}
        {bestScore && (
          <div className="flex items-center justify-between rounded-lg border border-gray-100 p-3 mb-4">
            <div className="flex items-center gap-2">
              <Star className="h-4 w-4 text-gray-400" />
              <span className="text-sm text-gray-600">参考比分</span>
            </div>
            <span className="text-lg font-bold text-gray-900 tabular-nums">{bestScore}</span>
          </div>
        )}

        {/* Note */}
        {prediction.prediction_note && (
          <div className="mt-4 pt-4 border-t border-gray-100 text-xs text-gray-400">
            <p>{prediction.prediction_note}</p>
            <p className="mt-1">基于历史Elo与泊松模型，仅供参考，不构成投注建议</p>
          </div>
        )}
      </motion.div>
    </div>
  );
};

export default PredictionDetail;
