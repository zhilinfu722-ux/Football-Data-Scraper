import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Heart, Calendar, Target, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { formatToBeijingTime } from '../utils/date';
import { useAuth, supabase } from '../contexts/AuthContext';

// --- Utilities ---

const ZERO_WIDTH_REGEX = /[\u200b-\u200d\ufeff]/g;

function sanitizeText(input?: string | null): string {
  if (!input) return '';
  return input.replace(ZERO_WIDTH_REGEX, '').replace(/\s+/g, ' ').trim();
}

/** Largest remainder method: guarantee home + draw + away === 100% */
function normalizeProbabilities(probs: { home: number; draw: number; away: number }) {
  const raw = [probs.home, probs.draw, probs.away].map(v =>
    Number.isFinite(v) && v > 0 ? v : 0
  );
  const sum = raw[0] + raw[1] + raw[2];
  if (sum <= 0) return { home: 34, draw: 33, away: 33 };

  const scaled = raw.map((v, idx) => {
    const pct = (v / sum) * 100;
    return { idx, floor: Math.floor(pct), remainder: pct - Math.floor(pct) };
  });

  let remaining = 100 - scaled.reduce((acc, item) => acc + item.floor, 0);
  const byRemainder = [...scaled].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < remaining; i++) byRemainder[i % 3].floor += 1;

  const result = [0, 0, 0];
  for (const item of scaled) result[item.idx] = item.floor;
  return { home: result[0], draw: result[1], away: result[2] };
}

function getOutcomeLabel(
  probs: { home: number; draw: number; away: number },
  homeName: string,
  awayName: string
): { tag: string; winner: string } {
  if (probs.home >= probs.draw && probs.home >= probs.away) return { tag: '主队胜', winner: homeName };
  if (probs.away >= probs.home && probs.away >= probs.draw) return { tag: '客队胜', winner: awayName };
  return { tag: '平局', winner: '平局' };
}

// --- Component ---

interface PredictionCardProps {
  prediction: any;
}

const PredictionCard: React.FC<PredictionCardProps> = ({ prediction }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const [saved, setSaved] = useState(false);

  // Extract fields with sanitize
  const leagueName = sanitizeText(prediction.match?.league?.name_zh || prediction.match?.league?.name) || '未知联赛';
  const homeName = sanitizeText(prediction.match?.home_team?.name_zh || prediction.match?.home_team?.name) || '未知主队';
  const awayName = sanitizeText(prediction.match?.away_team?.name_zh || prediction.match?.away_team?.name) || '未知客队';
  const kickoffText = prediction.match?.date ? formatToBeijingTime(prediction.match.date) : '';
  const predictedScore = sanitizeText(prediction.best_score || '');

  // League mismatch detection (only when team league_id is explicitly available)
  const matchLeagueId = prediction.match?.league_id || prediction.match?.league?.id;
  const homeLeagueId = prediction.match?.home_team?.league_id;
  const awayLeagueId = prediction.match?.away_team?.league_id;
  const hasLeagueMismatch = matchLeagueId && homeLeagueId && awayLeagueId &&
    (homeLeagueId !== matchLeagueId || awayLeagueId !== matchLeagueId);

  // Normalize probabilities
  const probs = normalizeProbabilities({
    home: prediction.home_win_probability || 0,
    draw: prediction.draw_probability || 0,
    away: prediction.away_win_probability || 0,
  });
  const outcome = getOutcomeLabel(probs, homeName, awayName);
  const confidence = Math.max(0, Math.min(100, Math.round((prediction.confidence_score || 0) * 100)));
  const isDemo = prediction.match?.source === 'demo_schedule';
  const isFallback = prediction.is_fallback;

  // Confidence color
  const confColor = confidence >= 80 ? 'text-green-600 bg-green-50 ring-green-200'
    : confidence >= 60 ? 'text-yellow-600 bg-yellow-50 ring-yellow-200'
    : 'text-red-600 bg-red-50 ring-red-200';

  // Save handler
  const handleSave = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      toast.error('请先登录后再收藏');
      const redirect = encodeURIComponent(window.location.pathname + window.location.search);
      window.location.href = `/login?redirect=${redirect}`;
      return;
    }
    if (saved) return;
    setSaved(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';
      const res = await fetch(`${import.meta.env.VITE_REACT_APP_API_URL || import.meta.env.REACT_APP_API_URL}/auth/save-prediction`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ predictionId: prediction.id || prediction.match_id })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) throw { status: 401, message: '登录已过期，请重新登录' };
        throw new Error(data?.error || 'save failed');
      }
      toast.success('已收藏');
    } catch (err: any) {
      setSaved(false);
      if (err?.status === 401) {
        // Expose 401; let the page decide (e.g. show login prompt)
        toast.error('登录已过期，请重新登录');
      } else {
        toast.error(err?.message || '收藏失败');
      }
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:shadow-md transition-shadow duration-300"
    >
      <div>
        {/* Header: league + status */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium text-slate-700" title={leagueName}>{leagueName}</span>
            {isFallback && (
              <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-gray-500 ring-1 ring-gray-200">已完赛回退</span>
            )}
            {!isFallback && prediction.match?.status === 'SCHEDULED' && (
              <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-blue-700 ring-1 ring-blue-200 font-medium">赛前预测</span>
            )}
            {isDemo && (
              <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-amber-700 ring-1 ring-amber-200">演示赛程</span>
            )}
            {hasLeagueMismatch && (
              <span className="shrink-0 rounded bg-red-50 px-1.5 py-0.5 text-red-700 ring-1 ring-red-200">联赛归属待核对</span>
            )}
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 text-slate-500">
            <Calendar className="h-3 w-3" />
            {kickoffText || '日期待定'}
          </span>
        </div>

        {/* Teams: strict min-w-0 + truncate */}
        <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="min-w-0 text-left">
            <p className="truncate text-sm font-semibold text-slate-900" title={prediction.match?.home_team?.name || homeName}>{homeName}</p>
            <p className="text-[11px] text-slate-400">主队</p>
          </div>
          <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">VS</span>
          <div className="min-w-0 text-right">
            <p className="truncate text-sm font-semibold text-slate-900" title={prediction.match?.away_team?.name || awayName}>{awayName}</p>
            <p className="text-[11px] text-slate-400">客队</p>
          </div>
        </div>

        {/* Probability bar (guaranteed sum 100%) */}
        <div className="mb-3 space-y-1.5">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div style={{ width: `${probs.home}%` }} className="bg-blue-600 transition-all" title={`主队胜 ${probs.home}%`} />
            <div style={{ width: `${probs.draw}%` }} className="bg-slate-400 transition-all" title={`平局 ${probs.draw}%`} />
            <div style={{ width: `${probs.away}%` }} className="bg-emerald-600 transition-all" title={`客队胜 ${probs.away}%`} />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
            <span>主 {probs.home}%</span>
            <span>平 {probs.draw}%</span>
            <span>客 {probs.away}%</span>
          </div>
        </div>
      </div>

      {/* Footer: prediction + anti-wrap buttons */}
      <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="min-w-0 flex-1 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-medium text-white">{outcome.tag}</span>
            <span className="truncate font-semibold text-slate-900" title={outcome.winner}>{outcome.winner}</span>
          </div>
          <p className="mt-1 text-slate-500 tabular-nums whitespace-nowrap" title={`置信度 ${confidence}% · 参考比分 ${predictedScore || 'N/A'} · 基于历史样本量`}>
            置信度{confidence}%{predictedScore ? ` · ${predictedScore}` : ''}
          </p>
          <p className="text-slate-400">基于历史Elo与泊松模型</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            to={`/predictions/${prediction.match?.id ?? prediction.match_id ?? 0}`}
            state={{ from: location.pathname + location.search, fromLabel: '返回预测列表' }}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            <span>查看预测详情</span>
            <span aria-hidden="true">→</span>
          </Link>
          <button
            onClick={handleSave}
            className={`inline-flex items-center justify-center rounded-lg p-1.5 transition focus:outline-none focus:ring-2 focus:ring-red-400 ${
              saved ? 'text-red-500' : 'text-slate-400 hover:text-red-500'
            }`}
            title={saved ? '已收藏' : t('predictionCard.savePrediction')}
            aria-label={saved ? '已收藏' : '收藏'}
          >
            <Heart className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default PredictionCard;
