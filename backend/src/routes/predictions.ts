import express, { Request, Response } from 'express';
import { supabase } from '../index';
import { PredictionFilters, ApiResponse, PaginatedResponse } from '../types';

const router = express.Router();

// --- In-memory cache for predictions endpoints (TTL 10 min) ---
const CACHE_TTL = 10 * 60 * 1000;
const cacheStore: Map<string, { data: any[]; timestamp: number }> = new Map();

function getCached(key: string): { data: any[]; timestamp: number } | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL) {
    cacheStore.delete(key);
    return null;
  }
  return entry;
}

function setCached(key: string, data: any[]): void {
  cacheStore.set(key, { data, timestamp: Date.now() });
}

function clearCache(): void {
  cacheStore.clear();
}
// Keep only the latest prediction per match (DB may contain duplicate rows, e.g. id=0 fallback rows)
function dedupeByMatch(preds: any[] | null | undefined): any[] {
  if (!preds) return [];
  const latest = new Map<number, any>();
  for (const p of preds) {
    const key = p?.match_id ?? p?.id;
    if (key === undefined || key === null) continue;
    const existing = latest.get(key);
    if (!existing || String(p?.prediction_date || '') > String(existing.prediction_date || '')) {
      latest.set(key, p);
    }
  }
  return Array.from(latest.values());
}


// Test endpoint to check database connection
router.get('/test', async (req: Request, res: Response) => {
  try {
    console.log('Testing database connection...');
    
    // Simple test query
    const { data, error } = await supabase
      .from('predictions')
      .select('id')
      .limit(1);

    if (error) {
      console.error('Database test error:', error);
      return res.status(500).json({
        success: false,
        error: `Database connection failed: ${error.message}`
      });
    }

    console.log('Database connection successful');
    res.json({
      success: true,
      message: 'Database connection successful',
      data: data || []
    });

  } catch (error) {
    console.error('Test endpoint error:', error);
    res.status(500).json({
      success: false,
      error: `Test failed: ${error instanceof Error ? error.message : 'Unknown error'}`
    });
  }
});

// Get all predictions with filters
router.get('/', async (req: Request, res: Response) => {
  try {
    const {
      league,
      dateFrom,
      dateTo,
      minConfidence,
      maxConfidence,
      team,
      page = 1,
      limit = 20
    } = req.query as PredictionFilters & { page?: string; limit?: string };

    let query = supabase
      .from('predictions')
      .select(`
        *,
        match:matches(
          *,
          home_team:teams!home_team_id(*),
          away_team:teams!away_team_id(*),
          league:leagues(*)
        )
      `)
      .order('prediction_date', { ascending: false });

    // Apply filters
    if (league) {
      query = query.eq('match.league_id', league);
    }

    if (dateFrom) {
      query = query.gte('match.date', dateFrom);
    }

    if (dateTo) {
      query = query.lte('match.date', dateTo);
    }

    if (minConfidence) {
      query = query.gte('confidence_score', minConfidence);
    }

    if (maxConfidence) {
      query = query.lte('confidence_score', maxConfidence);
    }

    if (team) {
      query = query.or(`match.home_team_id.eq.${team},match.away_team_id.eq.${team}`);
    }

    // Get total count for pagination
    const { count } = await query;

    // Apply pagination
    const pageNum = parseInt(page as string) || 1;
    const limitNum = parseInt(limit as string) || 20;
    const offset = (pageNum - 1) * limitNum;

    query = query.range(offset, offset + limitNum - 1);

    const { data, error } = await query;

    if (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch predictions'
      } as ApiResponse<null>);
    }

    const total = count || 0;
    const totalPages = Math.ceil(total / limitNum);

    const deduped = dedupeByMatch(data);
    const response: PaginatedResponse<any> = {
      data: deduped,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages
      }
    };

    res.json({
      success: true,
      data: response
    } as ApiResponse<PaginatedResponse<any>>);

  } catch (error) {
    console.error('Error fetching predictions:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse<null>);
  }
});

// Get prediction by match ID
router.get('/match/:matchId', async (req: Request, res: Response) => {
  try {
    const { matchId } = req.params;

    const { data, error } = await supabase
      .from('predictions')
      .select(`
        *,
        match:matches(
          *,
          home_team:teams!home_team_id(*),
          away_team:teams!away_team_id(*),
          league:leagues(*)
        )
      `)
      .eq('match_id', matchId)
      .single();

    if (error) {
      return res.status(404).json({
        success: false,
        error: 'Prediction not found'
      } as ApiResponse<null>);
    }

    // DB-stored predictions don't persist best_score (only cold-start rows do).
    // Compute it on the fly from the match's Elo history so the detail page
    // can always show the predicted score.
    let enriched = data;
    if (data && !data.best_score && data.match) {
      try {
        const { data: allHistory } = await supabase
          .from('matches')
          .select('home_team_id, away_team_id, home_goals, away_goals, date')
          .eq('status', 'FINISHED')
          .order('date', { ascending: true })
          .limit(200);
        const teamElos = computeTeamElos(allHistory || []);
        const homeTeamId = data.match.home_team?.id || data.match.home_team_id || 0;
        const awayTeamId = data.match.away_team?.id || data.match.away_team_id || 0;
        const homeHistory = (allHistory || []).filter(
          (m: any) => m.home_team_id === homeTeamId || m.away_team_id === homeTeamId
        );
        const awayHistory = (allHistory || []).filter(
          (m: any) => m.home_team_id === awayTeamId || m.away_team_id === awayTeamId
        );
        const computed = generateColdStartPrediction(
          { ...data.match, homeHistory, awayHistory },
          teamElos
        );
        if (computed?.best_score) {
          enriched = { ...data, best_score: computed.best_score };
        }
      } catch (e) {
        console.error('[match/:id] best_score compute failed:', e);
      }
    }

    res.json({
      success: true,
      data: enriched
    } as ApiResponse<any>);

  } catch (error) {
    console.error('Error fetching prediction:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse<null>);
  }
});

// Get high confidence predictions
router.get('/high-confidence', async (req: Request, res: Response) => {
  try {
    const { limit = 10 } = req.query;

    const { data, error } = await supabase
      .from('predictions')
      .select(`
        *,
        match:matches(
          *,
          home_team:teams!home_team_id(*),
          away_team:teams!away_team_id(*),
          league:leagues(*)
        )
      `)
      .gte('confidence_score', 0.7)
      .order('confidence_score', { ascending: false })
      .limit(parseInt(limit as string) || 10);

    if (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to fetch high confidence predictions'
      } as ApiResponse<null>);
    }

    res.json({
      success: true,
      data: dedupeByMatch(data)
    } as ApiResponse<any[]>);

  } catch (error) {
    console.error('Error fetching high confidence predictions:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse<null>);
  }
});

// Get predictions for today
router.get('/today', async (req: Request, res: Response) => {
  try {
    const cacheKey = 'predictions:today';
    const cached = getCached(cacheKey);
    if (cached) {
      console.log('Cache hit: /predictions/today');
      return res.json({ success: true, data: cached.data } as ApiResponse<any[]>);
    }

    console.log('Cache miss: /predictions/today, querying DB...');

    // Beijing time UTC+8. Build today's start as a UTC instant so it is
    // independent of the server's local timezone (new Date(y,m,d) would
    // use server-local tz, which is wrong for a Beijing-calendar boundary).
    const now = new Date();
    const beijingOffset = 8 * 60 * 60 * 1000;
    const beijingNow = new Date(now.getTime() + beijingOffset);
    const todayStart = new Date(Date.UTC(
      beijingNow.getUTCFullYear(), beijingNow.getUTCMonth(), beijingNow.getUTCDate()
    ));
    const next7End = new Date(todayStart.getTime() + 7 * 86400000);

    // Query SCHEDULED matches in next 7 days (same as /upcoming)
    let matchesData: any[] = [];
    let { data: scheduledMatches, error: schedError } = await supabase
      .from('matches')
      .select(`
        *,
        home_team:teams!home_team_id(*),
        away_team:teams!away_team_id(*),
        league:leagues(*)
      `)
      .gte('date', todayStart.toISOString())
      .lt('date', next7End.toISOString())
      .order('date', { ascending: true })
      .limit(50);

    if (schedError) console.error('[today] Scheduled error:', schedError.message);
    matchesData = (scheduledMatches || []).filter(m => m.home_team && m.away_team);

    let isFallback = false;

    // Fallback: if no scheduled matches, get recent FINISHED matches
    if (matchesData.length === 0) {
      isFallback = true;
      console.log('[today] No scheduled matches. Fetching recent FINISHED...');
      const { data: recentMatches } = await supabase
        .from('matches')
        .select('id, date, status, league_id, home_team_id, away_team_id, home_goals, away_goals, league:leagues(*)')
        .eq('status', 'FINISHED')
        .order('date', { ascending: false })
        .limit(10);

      const { data: allTeams } = await supabase.from('teams').select('id, name, name_zh');
      const teamMap = new Map<number, any>();
      (allTeams || []).forEach((t: any) => teamMap.set(t.id, t));

      // Fetch ALL finished matches ONCE for Elo
      const { data: allHistory } = await supabase
        .from('matches')
        .select('home_team_id, away_team_id, home_goals, away_goals, date')
        .eq('status', 'FINISHED')
        .order('date', { ascending: true })
        .limit(200);

      matchesData = (recentMatches || []).filter(m => {
        if (!m.home_team_id || !m.away_team_id) return false;
        const home = teamMap.get(m.home_team_id);
        const away = teamMap.get(m.away_team_id);
        return home && away;
      }).map(m => ({
        ...m,
        home_team: teamMap.get(m.home_team_id),
        away_team: teamMap.get(m.away_team_id)
      }));
    }

    // Generate cold-start predictions
    const predictions: any[] = [];

    // Fetch ALL finished matches ONCE for Elo (if not already fetched)
    let allHistory: any[] = [];
    if (isFallback) {
      // Already fetched above
      const { data: hist } = await supabase
        .from('matches')
        .select('home_team_id, away_team_id, home_goals, away_goals, date')
        .eq('status', 'FINISHED')
        .order('date', { ascending: true })
        .limit(200);
      allHistory = hist || [];
    } else {
      const { data: hist } = await supabase
        .from('matches')
        .select('home_team_id, away_team_id, home_goals, away_goals, date')
        .eq('status', 'FINISHED')
        .order('date', { ascending: true })
        .limit(200);
      allHistory = hist || [];
    }

    // Global divergent Elo per team (uses opponent's running Elo)
    const teamElos = computeTeamElos(allHistory);

    for (const match of matchesData || []) {
      if (!match.home_team?.name || !match.away_team?.name) continue;

      const homeTeamId = match.home_team.id || match.home_team_id;
      const awayTeamId = match.away_team.id || match.away_team_id;

      let homeHistory: any[] = [];
      let awayHistory: any[] = [];
      if (allHistory) {
        for (const h of allHistory) {
          if (h.home_team_id === homeTeamId || h.away_team_id === homeTeamId)
            homeHistory.push(h);
          if (h.home_team_id === awayTeamId || h.away_team_id === awayTeamId)
            awayHistory.push(h);
        }
      }

      const coldPred = generateColdStartPrediction({
        ...match,
        homeHistory,
        awayHistory
      }, teamElos);

      if (coldPred) {
        predictions.push({
          id: 0,
          match_id: match.id,
          ...coldPred,
          prediction_date: new Date().toISOString(),
          match: match,
          is_fallback: isFallback
        });
      }
    }

    setCached(cacheKey, predictions);
    console.log(`[today] ${predictions.length} predictions generated (fallback: ${isFallback})`);

    res.json({ success: true, data: predictions } as ApiResponse<any[]>);

  } catch (error) {
    console.error('Error fetching today predictions:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse<null>);
  }
});

// Get predictions for tomorrow
router.get('/tomorrow', async (req: Request, res: Response) => {
  const cacheKey = 'predictions:tomorrow';

  // Check cache first
  const cached = getCached(cacheKey);
  if (cached) {
    console.log('Cache hit: /predictions/tomorrow');
    return res.json({ success: true, data: cached.data } as ApiResponse<any[]>);
  }

  // Request lock: prevent concurrent duplicate queries
  if (cacheStore.get(cacheKey + ':lock')) {
    console.log('Lock active for /predictions/tomorrow, returning cached/empty');
    return res.json({ success: true, data: [] } as ApiResponse<any[]>);
  }
  cacheStore.set(cacheKey + ':lock', { data: [], timestamp: Date.now() });

  try {
    console.log('Cache miss: /predictions/tomorrow, querying DB...');

    // Beijing time UTC+8 (UTC-based construction, tz-independent)
    const now = new Date();
    const beijingOffset = 8 * 60 * 60 * 1000;
    const beijingNow = new Date(now.getTime() + beijingOffset);
    const bYear = beijingNow.getUTCFullYear();
    const bMonth = beijingNow.getUTCMonth();
    const bDay = beijingNow.getUTCDate();
    const tomorrow = new Date(Date.UTC(bYear, bMonth, bDay + 1));
    const startOfDay = tomorrow.toISOString();
    const endOfDay = new Date(Date.UTC(bYear, bMonth, bDay + 2)).toISOString();

    const { data, error } = await supabase
      .from('predictions')
      .select(`
        *,
        match:matches(
          *,
          home_team:teams!home_team_id(*),
          away_team:teams!away_team_id(*),
          league:leagues(*)
        )
      `)
      .gte('match.date', startOfDay)
      .lt('match.date', endOfDay);

    if (error) {
      console.error('[500 Error] Source: Supabase | Endpoint: /predictions/tomorrow | Error:', error.code, '-', error.message);
      setCached(cacheKey, []);
      return res.status(500).json({
        success: false,
        error: '数据暂时不可用，请稍后重试'
      } as ApiResponse<null>);
    }

    const result = dedupeByMatch(data);
    setCached(cacheKey, result);
    console.log('Cached /predictions/tomorrow:', result.length, 'records');

    res.json({ success: true, data: result } as ApiResponse<any[]>);

  } catch (error: any) {
    console.error('[500 Error] Source: predictions/tomorrow | Error:', error?.message || error);
    setCached(cacheKey, []);
    res.status(500).json({
      success: false,
      error: '数据暂时不可用，请稍后重试'
    } as ApiResponse<null>);
  } finally {
    cacheStore.delete(cacheKey + ':lock');
  }
});

// Get prediction statistics
router.get('/stats', async (req: Request, res: Response) => {
  try {
    // Get total predictions
    const { count: totalPredictions } = await supabase
      .from('predictions')
      .select('*', { count: 'exact', head: true });

    // Get high confidence predictions
    const { count: highConfidencePredictions } = await supabase
      .from('predictions')
      .select('*', { count: 'exact', head: true })
      .gte('confidence_score', 0.7);

    // Get predictions for today
    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).toISOString();

    const { count: todayPredictions } = await supabase
      .from('predictions')
      .select('*', { count: 'exact', head: true })
      .gte('match.date', startOfDay)
      .lt('match.date', endOfDay);

    const stats = {
      totalPredictions: totalPredictions || 0,
      highConfidencePredictions: highConfidencePredictions || 0,
      todayPredictions: todayPredictions || 0,
      averageConfidence: 0.65 // This would need to be calculated from actual data
    };

    res.json({
      success: true,
      data: stats
    } as ApiResponse<any>);

  } catch (error) {
    console.error('Error fetching prediction stats:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse<null>);
  }
});

// --- Cold-start prediction: basic Elo + Poisson prior when match_statistics is empty ---

interface TeamElo {
  name: string;
  elo: number;
}

function calculateEloFromHistory(teamId: number, matches: any[]): number {
  if (!matches || matches.length === 0 || !teamId) return 1500;

  let elo = 1500;
  const k = 20;

  for (const m of matches) {
    const isHome = m.home_team_id === teamId;
    const isAway = m.away_team_id === teamId;
    if (!isHome && !isAway) continue;

    const homeGoals = m.home_goals || 0;
    const awayGoals = m.away_goals || 0;
    const actual = isHome ? (homeGoals > awayGoals ? 1 : homeGoals < awayGoals ? 0 : 0.5) : (awayGoals > homeGoals ? 1 : awayGoals < homeGoals ? 0 : 0.5);

    const opponentElo = 1500;
    const expected = 1 / (1 + Math.pow(10, (opponentElo - elo) / 400));
    elo = elo + k * (actual - expected);
  }

  return Math.round(elo);
}

// Compute a global Elo per team from finished history (chronological, using the
// opponent's running Elo instead of a hard-coded 1500). This makes Elo values
// actually diverge between teams instead of all collapsing to ~1500.
function computeTeamElos(history: any[]): Map<number, number> {
  const elos = new Map<number, number>();
  const ensure = (id: number) => {
    if (!elos.has(id)) elos.set(id, 1500);
    return elos.get(id)!;
  };
  for (const m of history || []) {
    const homeId = m.home_team_id;
    const awayId = m.away_team_id;
    if (!homeId || !awayId) continue;
    const homeElo = ensure(homeId);
    const awayElo = ensure(awayId);
    const hg = m.home_goals || 0;
    const ag = m.away_goals || 0;
    const actualHome = hg > ag ? 1 : hg < ag ? 0 : 0.5;
    const k = 20;
    const expHome = 1 / (1 + Math.pow(10, (awayElo - homeElo) / 400));
    const expAway = 1 - expHome;
    elos.set(homeId, homeElo + k * (actualHome - expHome));
    elos.set(awayId, awayElo + k * ((1 - actualHome) - expAway));
  }
  return elos;
}

function poissonProbability(lambda: number, k: number): number {
  return Math.pow(lambda, k) * Math.exp(-lambda) / factorial(k);
}

function factorial(n: number): number {
  if (n <= 1) return 1;
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

function generateColdStartPrediction(match: any, teamElos?: Map<number, number>): any | null {
  // Use team_id for Elo matching (history stores team_id)
  const homeTeamId = match.home_team?.id || match.home_team_id || 0;
  const awayTeamId = match.away_team?.id || match.away_team_id || 0;
  // Display name: prefer Chinese, fall back to English
  const homeNameZh = match.home_team?.name_zh || match.home_team?.name || '';
  const awayNameZh = match.away_team?.name_zh || match.away_team?.name || '';
  if (!homeTeamId || !awayTeamId) return null;

  // Get team history
  const homeHistory = match.homeHistory || [];
  const awayHistory = match.awayHistory || [];

  // Prefer global Elo map (divergent); fall back to per-team calculation
  let homeElo: number, awayElo: number;
  if (teamElos && teamElos.has(homeTeamId) && teamElos.has(awayTeamId)) {
    homeElo = teamElos.get(homeTeamId)!;
    awayElo = teamElos.get(awayTeamId)!;
  } else {
    homeElo = calculateEloFromHistory(homeTeamId, homeHistory);
    awayElo = calculateEloFromHistory(awayTeamId, awayHistory);
  }

  // Expected goals based on Elo difference (capped to prevent extreme probabilities)
  const eloDiff = Math.max(-80, Math.min(80, homeElo - awayElo));
  const homeExpectedGoals = Math.max(0.5, Math.min(2.8, 1.4 + eloDiff / 200));
  const awayExpectedGoals = Math.max(0.5, Math.min(2.8, 1.4 - eloDiff / 200));

  // Poisson: calculate win/draw/loss probabilities
  let homeWin = 0, draw = 0, awayWin = 0;
  for (let h = 0; h <= 5; h++) {
    for (let a = 0; a <= 5; a++) {
      const pH = poissonProbability(homeExpectedGoals, h);
      const pA = poissonProbability(awayExpectedGoals, a);
      const p = pH * pA;
      if (h > a) homeWin += p;
      else if (h === a) draw += p;
      else awayWin += p;
    }
  }
  const total = homeWin + draw + awayWin;
  homeWin /= total; draw /= total; awayWin /= total;

  // Find most likely score (raw Poisson mode)
  let bestScore = '1-1';
  let bestProb = 0;
  for (let h = 0; h <= 4; h++) {
    for (let a = 0; a <= 4; a++) {
      const p = poissonProbability(homeExpectedGoals, h) * poissonProbability(awayExpectedGoals, a);
      if (p > bestProb) { bestProb = p; bestScore = `${h}-${a}`; }
    }
  }

  // Only force a decisive score when there is a CLEAR winner. A match is
  // decisive only if the winner beats the runner-up (the other of
  // home/draw/away) by a meaningful margin — NOT merely beats the draw.
  // Man Utd vs Nottingham (hw .37 / aw .38 / d .25) is a coin-flip between
  // home and away, so it must keep the raw mode (1-1), not be forced to 0-1.
  const isHomeWin = homeWin > draw && homeWin > awayWin;
  const isAwayWin = awayWin > draw && awayWin > homeWin;
  const sortedProbs = [homeWin, draw, awayWin].sort((x, y) => y - x);
  const runnerUpMargin = sortedProbs[0] - sortedProbs[1]; // winner beats 2nd choice
  if ((isHomeWin || isAwayWin) && runnerUpMargin > 0.08) {
    // Find best score where winner actually wins (not draw or loss)
    let consistentScore = isHomeWin ? '2-1' : '1-2';
    let consistentProb = 0;
    for (let h = 0; h <= 4; h++) {
      for (let a = 0; a <= 4; a++) {
        if (isHomeWin && h <= a) continue;
        if (isAwayWin && a <= h) continue;
        const p = poissonProbability(homeExpectedGoals, h) * poissonProbability(awayExpectedGoals, a);
        if (p > consistentProb) { consistentProb = p; consistentScore = `${h}-${a}`; }
      }
    }
    bestScore = consistentScore;
  }

  // Confidence: reflect how DECISIVE the prediction is (how peaked the
  // distribution is) plus data availability. A coin-flip stays low even with
  // lots of history; a clear favourite gets credit. Avoids the old bimodal
  // (0.3 vs 0.6) collapse.
  const historyCount = Math.min(homeHistory.length, awayHistory.length);
  const maxProb = Math.max(homeWin, draw, awayWin); // ~0.34 coin flip .. ~0.55 clear fav
  const decisiveness = Math.max(0, Math.min(1, (maxProb - 0.34) / 0.21)); // 0..1
  const dataVolume = Math.min(0.1, historyCount * 0.01);
  const confidence = Math.max(0.3, Math.min(0.6, 0.3 + decisiveness * 0.2 + dataVolume));

  return {
    home_win_probability: parseFloat(homeWin.toFixed(4)),
    draw_probability: parseFloat(draw.toFixed(4)),
    away_win_probability: parseFloat(awayWin.toFixed(4)),
    predicted_winner: homeWin > awayWin ? (homeWin > draw ? homeNameZh : '平局') : (awayWin > draw ? awayNameZh : '平局'),
    confidence_score: parseFloat(confidence.toFixed(2)),
    prediction_note: historyCount < 5 ? '低置信度/数据不足' : '基于历史赛果+Elo',
    best_score: bestScore
  };
}

// Get upcoming matches (next 14 days by default; widened from 7 so that
// during winter breaks the page still surfaces multiple leagues instead of
// only the one league still playing that week, e.g. Premier League.)
router.get('/upcoming', async (req: Request, res: Response) => {
  const hoursParam = req.query.hours as string | undefined;
  const hours = hoursParam ? parseInt(hoursParam, 10) : 14 * 24; // default 14 days, or 48 if specified
  const cacheKey = `predictions:upcoming:${hours}`;
  const cached = getCached(cacheKey);
  if (cached) {
    console.log(`Cache hit: /predictions/upcoming?hours=${hours}`);
    return res.json({ success: true, data: cached.data } as ApiResponse<any[]>);
  }

  try {
    // When hours=48, strictly query SCHEDULED matches in [now, now+48h], no fallback
    const is48h = hoursParam === '48';

    const now = new Date();
    const endStr = new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();

    console.log(`[upcoming] range: ${now.toISOString()} to ${endStr} (hours=${hours})`);

    let isFallback = false;

    // Query SCHEDULED matches in time window
    let matchesData: any[] = [];
    let { data: matches, error } = await supabase
      .from('matches')
      .select(`
        *,
        home_team:teams!home_team_id(*),
        away_team:teams!away_team_id(*),
        league:leagues(*)
      `)
      .gte('date', now.toISOString())
      .lt('date', endStr)
      .eq('status', 'SCHEDULED')
      .order('date', { ascending: true })
      .limit(200);

    if (error) {
      console.error('[upcoming] Supabase error:', error.code, error.message);
    }

    matchesData = (matches || []).filter(m => m.home_team && m.away_team);

    // Only fallback to FINISHED when NOT hours=48 mode
    if (matchesData.length === 0 && !is48h) {
      isFallback = true;
      console.log('[upcoming] No scheduled matches. Fetching recent FINISHED matches for cold-start predictions...');
      const { data: recentMatches, error: recentError } = await supabase
        .from('matches')
        .select('id, date, status, league_id, home_team_id, away_team_id, home_goals, away_goals, league:leagues(*)')
        .eq('status', 'FINISHED')
        .order('date', { ascending: false })
        .limit(10);

      if (recentError) {
        console.error('[upcoming] Recent matches error:', recentError.message);
      }

      const { data: allTeams, error: teamError } = await supabase
        .from('teams')
        .select('id, name, name_zh');
      if (teamError) console.error('[upcoming] Teams error:', teamError.message);

      const teamMap = new Map<number, any>();
      (allTeams || []).forEach((t: any) => teamMap.set(t.id, t));
      console.log(`[upcoming] Team map size: ${teamMap.size}`);

      // Attach team objects to matches
      matchesData = (recentMatches || []).map((m: any) => ({
          ...m,
          home_team: m.home_team_id ? teamMap.get(m.home_team_id) : null,
          away_team: m.away_team_id ? teamMap.get(m.away_team_id) : null
        }));
      console.log(`[upcoming] Found ${matchesData.length} recent FINISHED matches, ${matchesData.filter(m => m.home_team && m.away_team).length} with teams`);
    }

    // When is48h=true and no SCHEDULED matches found, return empty (no fallback)
    if (is48h && matchesData.length === 0) {
      console.log('[upcoming] hours=48: no SCHEDULED matches in 48h window, returning empty');
      setCached(cacheKey, []);
      return res.json({ success: true, data: [] } as ApiResponse<any[]>);
    }

    // Generate cold-start predictions for each match
    const predictions: any[] = [];

    // Fetch ALL finished matches ONCE for Elo calculation (outside loop)
    const { data: allHistory } = await supabase
      .from('matches')
      .select('home_team_id, away_team_id, home_goals, away_goals, date')
      .eq('status', 'FINISHED')
      .order('date', { ascending: true })
      .limit(200);

    // Global divergent Elo per team
    const teamElos = computeTeamElos(allHistory);

    for (const match of matchesData || []) {
      // Skip matches with missing home team
      if (!match.home_team || !match.home_team.name) {
        console.log(`[upcoming] Skipping match ${match.id}: home team missing`);
        continue;
      }
      if (!match.away_team || !match.away_team.name) {
        console.log(`[upcoming] Skipping match ${match.id}: away team missing`);
        continue;
      }

      // Skip existing prediction check for demo_schedule matches (always cold-start)
      const isDemo = match.source === 'demo_schedule';
      if (!isDemo) {
        const existingPred = await supabase
          .from('predictions')
          .select('*')
          .eq('match_id', match.id)
          .single();

        if (existingPred.data) {
          predictions.push({
            ...existingPred.data,
            match: match,
            is_fallback: isFallback
          });
          continue;
        }
      }

      // Cold-start: use team_id directly for Elo matching
        const homeTeamId = match.home_team.id;
        const awayTeamId = match.away_team.id;

        let homeHistory: any[] = [];
        let awayHistory: any[] = [];

        if (allHistory) {
          for (const m of allHistory) {
            if (m.home_team_id === homeTeamId || m.away_team_id === homeTeamId)
              homeHistory.push(m);
            if (m.home_team_id === awayTeamId || m.away_team_id === awayTeamId)
              awayHistory.push(m);
          }
        }

        console.log(`[upcoming] Match ${match.id}: ${match.home_team.name}(id=${homeTeamId},h=${homeHistory.length}) vs ${match.away_team.name}(id=${awayTeamId},h=${awayHistory.length})`);

        const coldPred = generateColdStartPrediction({
          ...match,
          homeHistory,
          awayHistory
        }, teamElos);
        if (coldPred) {
          predictions.push({
            id: 0,
            match_id: match.id,
            ...coldPred,
            prediction_date: new Date().toISOString(),
            match: match,
            is_fallback: isFallback
          });
        }
    }

    setCached(cacheKey, predictions);
    console.log(`[upcoming] ${predictions.length} predictions generated (cold-start: ${predictions.filter(p => p.id === 0).length})`);

    res.json({ success: true, data: predictions } as ApiResponse<any[]>);
  } catch (error: any) {
    console.error('[upcoming] Error:', error.message);
    setCached(cacheKey, []);
    res.status(500).json({ success: false, error: '数据暂时不可用' } as ApiResponse<null>);
  }
});

export default router; 