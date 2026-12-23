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

    res.json({
      success: true,
      data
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

    // Beijing time UTC+8
    const now = new Date();
    const beijingOffset = 8 * 60 * 60 * 1000;
    const beijingNow = new Date(now.getTime() + beijingOffset);
    const startOfDay = new Date(beijingNow.getFullYear(), beijingNow.getMonth(), beijingNow.getDate()).toISOString();
    const endOfDay = new Date(beijingNow.getFullYear(), beijingNow.getMonth(), beijingNow.getDate() + 1).toISOString();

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
      console.error('Supabase error on /today:', error.code, '-', error.message);
      // Negative cache: store empty result to prevent repeated DB hits on permission errors
      setCached(cacheKey, []);
      return res.status(500).json({
        success: false,
        error: '数据暂时不可用，请稍后重试'
      } as ApiResponse<null>);
    }

    const result = dedupeByMatch(data);

    // Fallback: if no predictions for today, return recent FINISHED matches with cold-start predictions
    if (result.length === 0) {
      console.log('Cache miss: /predictions/today - no scheduled matches, falling back to recent FINISHED...');

      const { data: recentMatches } = await supabase
        .from('matches')
        .select('id, date, status, league_id, home_team_id, away_team_id, home_goals, away_goals, league:leagues(*)')
        .eq('status', 'FINISHED')
        .order('date', { ascending: false })
        .limit(10);

      const { data: allTeams } = await supabase.from('teams').select('id, name, name_zh');
      const teamMap = new Map<number, any>();
      (allTeams || []).forEach((t: any) => teamMap.set(t.id, t));

      const fallbackPreds: any[] = [];
      for (const match of (recentMatches || [])) {
        if (!match.home_team_id || !match.away_team_id) continue;
        const homeTeam = teamMap.get(match.home_team_id);
        const awayTeam = teamMap.get(match.away_team_id);
        if (!homeTeam || !awayTeam) continue;

        const homeNameEn = homeTeam.name;
        const awayNameEn = awayTeam.name;

        // Fetch history for Elo
        const { data: allHistory } = await supabase
          .from('matches')
          .select('home_team_id, away_team_id, home_goals, away_goals')
          .eq('status', 'FINISHED')
          .limit(50);

        let homeHistory: any[] = [];
        let awayHistory: any[] = [];
        if (allHistory) {
          for (const h of allHistory) {
            if (h.home_team_id === match.home_team_id || h.away_team_id === match.home_team_id)
              homeHistory.push(h);
            if (h.home_team_id === match.away_team_id || h.away_team_id === match.away_team_id)
              awayHistory.push(h);
          }
        }

        const coldPred = generateColdStartPrediction({
          ...match,
          home_team: homeTeam,
          away_team: awayTeam,
          homeHistory,
          awayHistory
        });

        if (coldPred) {
          fallbackPreds.push({
            id: 0,
            match_id: match.id,
            ...coldPred,
            prediction_date: new Date().toISOString(),
            match: { ...match, home_team: homeTeam, away_team: awayTeam },
            is_fallback: true
          });
        }
      }

      setCached(cacheKey, fallbackPreds);
      console.log('Fallback /predictions/today:', fallbackPreds.length, 'records');
      return res.json({ success: true, data: dedupeByMatch(fallbackPreds) } as ApiResponse<any[]>);
    }

    setCached(cacheKey, result);
    console.log('Cached /predictions/today:', result.length, 'records');

    res.json({ success: true, data: result } as ApiResponse<any[]>);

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

    // Beijing time UTC+8
    const now = new Date();
    const beijingOffset = 8 * 60 * 60 * 1000;
    const beijingNow = new Date(now.getTime() + beijingOffset);
    const tomorrow = new Date(beijingNow.getFullYear(), beijingNow.getMonth(), beijingNow.getDate() + 1);
    const startOfDay = tomorrow.toISOString();
    const endOfDay = new Date(beijingNow.getFullYear(), beijingNow.getMonth(), beijingNow.getDate() + 2).toISOString();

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

function calculateEloFromHistory(teamName: string, matches: any[]): number {
  if (!matches || matches.length === 0) return 1500; // default Elo

  let elo = 1500;
  const k = 20;

  for (const m of matches) {
    const homeName = m.home_team?.name || m.home_team_name || '';
    const awayName = m.away_team?.name || m.away_team_name || '';
    const isHome = homeName === teamName;
    const isAway = awayName === teamName;
    if (!isHome && !isAway) continue;

    const homeGoals = m.home_goals || 0;
    const awayGoals = m.away_goals || 0;
    const actual = isHome ? (homeGoals > awayGoals ? 1 : homeGoals < awayGoals ? 0 : 0.5) : (awayGoals > homeGoals ? 1 : awayGoals < homeGoals ? 0 : 0.5);

    // Opponent Elo: approximate with default 1500 if unknown
    const opponentElo = 1500;
    const expected = 1 / (1 + Math.pow(10, (opponentElo - elo) / 400));
    elo = elo + k * (actual - expected);
  }

  return Math.round(elo);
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

function generateColdStartPrediction(match: any): any | null {
  // Use English name for Elo matching (history stores English names)
  const homeNameEn = match.home_team?.name || match.home_team_name || '';
  const awayNameEn = match.away_team?.name || match.away_team_name || '';
  // Display name: prefer Chinese, fall back to English
  const homeNameZh = match.home_team?.name_zh || homeNameEn;
  const awayNameZh = match.away_team?.name_zh || awayNameEn;
  if (!homeNameEn || !awayNameEn) return null;

  // Get team history
  const homeHistory = match.homeHistory || [];
  const awayHistory = match.awayHistory || [];

  const homeElo = calculateEloFromHistory(homeNameEn, homeHistory);
  const awayElo = calculateEloFromHistory(awayNameEn, awayHistory);

  // Expected goals based on Elo difference
  const eloDiff = homeElo - awayElo;
  const homeExpectedGoals = Math.max(0.3, 1.4 + eloDiff / 200);
  const awayExpectedGoals = Math.max(0.3, 1.4 - eloDiff / 200);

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

  // Find most likely score
  let bestScore = '1-1';
  let bestProb = 0;
  for (let h = 0; h <= 4; h++) {
    for (let a = 0; a <= 4; a++) {
      const p = poissonProbability(homeExpectedGoals, h) * poissonProbability(awayExpectedGoals, a);
      if (p > bestProb) { bestProb = p; bestScore = `${h}-${a}`; }
    }
  }

  // Confidence: low when few historical matches
  const historyCount = Math.min(homeHistory.length, awayHistory.length);
  const confidence = Math.max(0.3, Math.min(0.6, 0.3 + historyCount * 0.05));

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

// Get upcoming matches (next 7 days, Beijing time UTC+8)
router.get('/upcoming', async (req: Request, res: Response) => {
  const cacheKey = 'predictions:upcoming';
  const cached = getCached(cacheKey);
  if (cached) {
    console.log('Cache hit: /predictions/upcoming');
    return res.json({ success: true, data: cached.data } as ApiResponse<any[]>);
  }

  try {
    // Beijing time: UTC+8
    const now = new Date();
    const beijingOffset = 8 * 60 * 60 * 1000;
    const beijingNow = new Date(now.getTime() + beijingOffset);
    const todayStart = new Date(beijingNow.getFullYear(), beijingNow.getMonth(), beijingNow.getDate());
    const next7End = new Date(todayStart.getTime() + 7 * 86400000);

    const startStr = todayStart.toISOString();
    const endStr = next7End.toISOString();

    console.log(`[upcoming] Beijing date range: ${startStr} to ${endStr}`);

    // Track if we fell back to FINISHED matches
    let isFallback = false;

    // Try scheduled matches first
    let matchesData: any[] = [];
    let { data: matches, error } = await supabase
      .from('matches')
      .select(`
        *,
        home_team:teams!home_team_id(*),
        away_team:teams!away_team_id(*),
        league:leagues(*)
      `)
      .gte('date', startStr)
      .lt('date', endStr)
      .order('date', { ascending: true })
      .limit(50);

    if (error) {
      console.error('[upcoming] Supabase error:', error.code, error.message);
    }

    matchesData = matches || [];

    // Fallback: if no scheduled matches, get recent FINISHED matches for cold-start predictions
    if (matchesData.length === 0) {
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

      // Fetch ALL teams (small dataset, simpler than .in())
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

    // Generate cold-start predictions for each match
    const predictions: any[] = [];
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

      // Try to find existing prediction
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
      } else {
        // Cold-start: use English name for Elo matching (consistent with history query)
        const homeName = match.home_team.name;
        const awayName = match.away_team.name;

        // Fetch all finished matches once for history (only once, outside loop would be better but keep simple)
        const { data: allHistory } = await supabase
          .from('matches')
          .select('home_team_id, away_team_id, home_goals, away_goals')
          .eq('status', 'FINISHED')
          .limit(50);

        const { data: allTeams } = await supabase.from('teams').select('id, name');
        const teamIdToName = new Map<number, string>();
        (allTeams || []).forEach((t: any) => teamIdToName.set(t.id, t.name));

        let homeHistory: any[] = [];
        let awayHistory: any[] = [];

        if (allHistory) {
          for (const m of allHistory) {
            const hName = teamIdToName.get(m.home_team_id) || '';
            const aName = teamIdToName.get(m.away_team_id) || '';
            if (hName === homeName || aName === homeName) homeHistory.push({ ...m, home_team_name: hName, away_team_name: aName });
            if (hName === awayName || aName === awayName) awayHistory.push({ ...m, home_team_name: hName, away_team_name: aName });
          }
        }

        console.log(`[upcoming] Match ${match.id}: ${homeName} (history=${homeHistory.length}) vs ${awayName} (history=${awayHistory.length})`);

        const coldPred = generateColdStartPrediction({
          ...match,
          homeHistory,
          awayHistory
        });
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