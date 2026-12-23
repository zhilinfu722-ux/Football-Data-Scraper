#!/usr/bin/env node
/**
 * football-data.org Adapter
 * REST API: https://api.football-data.org/v4
 * Auth: X-Auth-Token: ${FOOTBALL_DATA_API_KEY}
 * Rate limit: 10 requests/minute (built-in throttle)
 *
 * Usage:
 *   node football-data.js collect              # collect past 90d + future 14d matches
 *   node football-data.js collect PL,SA        # collect specific competitions
 *   node football-data.js standings PL         # fetch standings
 */

const BASE_URL = process.env.FOOTBALL_DATA_BASE_URL || 'https://api.football-data.org/v4';
const API_KEY = process.env.FOOTBALL_DATA_API_KEY || '';
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SOURCE = 'football-data.org';

const FREE_TIER_CODES = ['PL', 'PD', 'BL1', 'SA', 'FL1', 'DED', 'PPL', 'ELC', 'BSA', 'CL', 'WC', 'EC'];

const CODE_TO_LEAGUE_ID = {
  PL: 65,    // 英格兰超级联赛 (leagues.id=65, origin_id=premier)
  PD: 86,    // 西班牙甲级联赛 (leagues.id=86, origin_id=spain1)
  BL1: 31,   // 德国甲级联赛 (leagues.id=31, origin_id=germany1)
  SA: 44,    // 意大利甲级联赛 (leagues.id=44, origin_id=italy1)
  FL1: 27,   // 法国甲级联赛 (leagues.id=27, origin_id=france1)
  BSA: 9,    // 巴西甲级联赛 (leagues.id=9, origin_id=brazil1)
  CL: 95,    // 欧洲冠军联赛 (leagues.id=95, origin_id=ucl)
  // 106/103/113 not in free tier
};

// Status mapping: football-data.org -> DB CHECK constraint
const STATUS_MAP = {
  SCHEDULED: 'SCHEDULED',
  TIMED: 'SCHEDULED',
  IN_PLAY: 'LIVE',
  PAUSED: 'LIVE',
  FINISHED: 'FINISHED',
  POSTPONED: 'POSTPONED',
  SUSPENDED: 'POSTPONED',
  CANCELLED: 'CANCELLED',
};

// --- Rate limiter: 10 requests per minute ---
let requestTimestamps = [];

async function throttle() {
  const now = Date.now();
  requestTimestamps = requestTimestamps.filter(ts => now - ts < 60000);
  if (requestTimestamps.length >= 10) {
    const waitMs = 60000 - (now - requestTimestamps[0]);
    console.log(`Rate limit: 10/10. Waiting ${Math.ceil(waitMs / 1000)}s...`);
    await new Promise(r => setTimeout(r, waitMs));
    return throttle();
  }
  requestTimestamps.push(Date.now());
}

async function apiGet(endpoint) {
  await throttle();
  const url = `${BASE_URL}${endpoint}`;
  console.log(`GET ${url}`);
  const res = await fetch(url, { headers: { 'X-Auth-Token': API_KEY, 'Accept': 'application/json' } });
  if (res.status === 429) {
    console.error(`[429] ${endpoint} - retrying after 60s`);
    await new Promise(r => setTimeout(r, 60000));
    return apiGet(endpoint);
  }
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  return res.json();
}

// --- Supabase helpers ---

async function supabaseQuery(table, params) {
  const url = `${SUPABASE_URL}/rest/v1/${table}`;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) sp.append(k, String(v));
  }
  const res = await fetch(`${url}?${sp}`, {
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Accept': 'application/json' }
  });
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

async function supabaseUpsert(table, records) {
  // Batch upsert for efficiency
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: 'POST',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates'
    },
    body: JSON.stringify(records)
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Supabase upsert ${res.status}: ${body}`);
  }
  return res.status;
}

// --- Collect matches ---

async function collectMatches(competitionCodes) {
  const codes = competitionCodes || FREE_TIER_CODES;
  const allMatches = [];

  // Date range: past 90 days to future 14 days (UTC)
  const now = new Date();
  const fromDate = new Date(now.getTime() - 90 * 86400000).toISOString().slice(0, 10);
  const toDate = new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10);

  console.log(`Date range: ${fromDate} to ${toDate} (UTC)`);
  console.log(`Competitions: ${codes.join(', ')}`);

  for (const code of codes) {
    try {
      // API limits to 10-day windows; chunk into 10-day segments
      const start = new Date(fromDate);
      const end = new Date(toDate);
      let totalFetched = 0;

      while (start <= end) {
        const chunkEnd = new Date(Math.min(start.getTime() + 10 * 86400000, end.getTime()));
        const chunkFrom = start.toISOString().slice(0, 10);
        const chunkTo = chunkEnd.toISOString().slice(0, 10);

        const data = await apiGet(`/matches?competitions=${code}&dateFrom=${chunkFrom}&dateTo=${chunkTo}&limit=100`);
        const matches = data?.matches || [];
        totalFetched += matches.length;

        for (const m of matches) {
          const leagueId = CODE_TO_LEAGUE_ID[code] || 0;
          const dbStatus = STATUS_MAP[m.status] || 'SCHEDULED';

          // Skip matches with missing team names
          if (!m.homeTeam?.name || !m.awayTeam?.name) continue;

          allMatches.push({
            date: m.utcDate,
            homeTeamName: m.homeTeam?.name || '',
            awayTeamName: m.awayTeam?.name || '',
            leagueId,
            homeGoals: m.score?.fullTime?.home ?? null,
            awayGoals: m.score?.fullTime?.away ?? null,
            status: dbStatus,
            source: SOURCE,
            originId: String(m.id),
            competitionCode: code
          });
        }

        start.setTime(chunkEnd.getTime() + 86400000);
      }
      console.log(`  ${code}: ${totalFetched} matches`);
    } catch (e) {
      console.error(`  ${code}: ERROR - ${e.message}`);
    }
  }

  return allMatches;
}

async function writeMatches(matches) {
  console.log(`\nWriting ${matches.length} matches to Supabase...`);

  // Build name->id map
  const existingTeams = await supabaseQuery('teams', { select: 'id,name' });
  const nameToId = new Map();
  for (const t of existingTeams) nameToId.set(t.name.toLowerCase(), t.id);

  // Check existing matches to skip duplicates
  const existingMatches = await supabaseQuery('matches', { source: `eq.${SOURCE}`, select: 'origin_id' });
  const existingIds = new Set(existingMatches.map(m => m.origin_id));

  let inserted = 0, skipped = 0, failed = 0;
  const batch = [];

  for (const match of matches) {
    if (existingIds.has(match.originId)) { skipped++; continue; }

    const homeTeamId = nameToId.get(match.homeTeamName.toLowerCase()) || null;
    const awayTeamId = nameToId.get(match.awayTeamName.toLowerCase()) || null;

    batch.push({
      date: match.date,
      league_id: match.leagueId || null,
      home_team_id: homeTeamId,
      away_team_id: awayTeamId,
      home_goals: match.homeGoals,
      away_goals: match.awayGoals,
      status: match.status,
      source: SOURCE,
      origin_id: match.originId
    });

    // Batch upsert every 50 records
    if (batch.length >= 50) {
      const status = await supabaseUpsert('matches', batch);
      inserted += batch.length;
      console.log(`  Inserted ${inserted} matches (batch ${batch.length})`);
      batch.length = 0;
    }
  }

  // Remaining
  if (batch.length > 0) {
    const status = await supabaseUpsert('matches', batch);
    inserted += batch.length;
  }

  console.log(`Matches: ${inserted} inserted, ${skipped} skipped`);
  return { inserted, skipped };
}

// --- Main ---

async function main() {
  if (!API_KEY) { console.error('Missing FOOTBALL_DATA_API_KEY'); process.exit(1); }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) { console.error('Missing Supabase env'); process.exit(1); }

  const command = process.argv[2] || 'collect';
  const arg = process.argv[3];

  if (command === 'collect') {
    const codes = arg ? arg.split(',') : FREE_TIER_CODES;
    const matches = await collectMatches(codes);

    console.log(`\n=== Total matches fetched: ${matches.length} ===`);
    if (matches[0]) console.log('First match:', JSON.stringify(matches[0], null, 2));

    // Print status distribution
    const statusCounts = {};
    for (const m of matches) statusCounts[m.status] = (statusCounts[m.status] || 0) + 1;
    console.log('Status distribution:', JSON.stringify(statusCounts));

    const result = await writeMatches(matches);
    console.log(`\n=== Result: ${result.inserted} inserted, ${result.skipped} skipped ===`);
  } else if (command === 'standings') {
    if (!arg) { console.error('Usage: football-data.js standings <code>'); process.exit(1); }
    const data = await apiGet(`/competitions/${arg}/standings/`);
    console.log(`Standings: ${data?.standings?.length || 0} groups`);
    if (data?.standings?.[0]?.table?.[0]) {
      console.log('First:', JSON.stringify(data.standings[0].table[0], null, 2));
    }
  }
}

main().catch(err => { console.error('Error:', err.message); process.exit(1); });
