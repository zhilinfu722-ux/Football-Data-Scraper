#!/usr/bin/env node
/**
 * Qiuxiaoce Chinese Name Mapping Module
 *
 * Uses QiuXiaoCeClient.searchTeams() and searchLeagues() (free, no apiKey)
 * to fetch Chinese aliases for teams and leagues, then updates name_zh
 * in the teams and leagues tables by matching English names.
 *
 * Rules:
 * - Does NOT use qiuxiaoce IDs as primary keys (incompatible with project origin_id)
 * - Only takes the Chinese name field (name_zh / name_zh_primary)
 * - Unmatched records are logged, not force-filled with wrong names
 * - Encapsulated as an independent function for GitHub Actions low-frequency calls
 */

import { QiuXiaoCeClient } from 'qiuxiaoce';

// --- Config ---

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SOURCE = 'qiuxiaoce';

// Batch size for querying existing records
const BATCH_SIZE = 100;

// --- Supabase helpers ---

async function supabaseQuery(table, query) {
  const url = `${SUPABASE_URL}/rest/v1/${table}`;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) params.append(key, String(value));
  }
  const res = await fetch(`${url}?${params}`, {
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Accept': 'application/json'
    }
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

async function supabaseUpdate(table, id, updates) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}`, {
    method: 'PATCH',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error(`Supabase update ${res.status}: ${await res.text()}`);
}

async function supabaseUpsert(table, record) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: 'POST',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates'
    },
    body: JSON.stringify([record])
  });
  if (!res.ok) throw new Error(`Supabase upsert ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

// --- Qiuxiaoce client ---

function createClient() {
  return new QiuXiaoCeClient();
}

// --- Core mapping logic ---

/**
 * Fetch Chinese name from qiuxiaoce by English name.
 * Returns { name_zh, name_zh_primary, aliases } or null if not found.
 */
async function searchTeamZh(client, englishName) {
  try {
    const results = await client.searchTeams(englishName);
    if (!Array.isArray(results) || results.length === 0) return null;

    // Exact match on name_en, case-insensitive
    const match = results.find(r =>
      r.name_en && r.name_en.toLowerCase() === englishName.toLowerCase()
    );
    if (!match) return null;

    return {
      name_zh: match.name_zh || null,
      name_zh_primary: match.name_zh_primary || null,
      aliases: match.aliases || []
    };
  } catch {
    return null;
  }
}

async function searchLeagueZh(client, englishName) {
  try {
    const results = await client.searchLeagues(englishName);
    if (!Array.isArray(results) || results.length === 0) return null;

    const match = results.find(r =>
      r.name_en && r.name_en.toLowerCase() === englishName.toLowerCase()
    );
    if (!match) return null;

    return {
      name_zh: match.name_zh || null
    };
  } catch {
    return null;
  }
}

// --- Team mapping ---

async function mapTeams(client) {
  console.log('\n=== Mapping team Chinese names (qiuxiaoce) ===');

  // Fetch all teams that don't have name_zh yet
  const teams = await supabaseQuery('teams', {
    name_zh: 'is.null',
    select: 'id,name',
    limit: BATCH_SIZE
  });

  if (teams.length === 0) {
    console.log('No teams without name_zh. All done.');
    return { mapped: 0, unmatched: 0, total: 0 };
  }

  console.log(`Found ${teams.length} teams without name_zh`);

  let mapped = 0;
  let unmatched = 0;
  const unmatchedList = [];

  for (const team of teams) {
    const zh = await searchTeamZh(client, team.name);

    if (zh && (zh.name_zh || zh.name_zh_primary)) {
      // Prefer name_zh (short form), fall back to name_zh_primary (full form)
      const chineseName = zh.name_zh || zh.name_zh_primary;

      // Only update if we got a real Chinese name
      if (chineseName && chineseName.length > 0) {
        await supabaseUpdate('teams', team.id, { name_zh: chineseName });
        console.log(`  ✓ ${team.name} => ${chineseName}`);
        mapped++;
        continue;
      }
    }

    // Unmatched — log, don't force
    console.log(`  ✗ ${team.name} => (no Chinese name found)`);
    unmatchedList.push({ id: team.id, name: team.name });
    unmatched++;
  }

  // Write unmatched log
  if (unmatchedList.length > 0) {
    const logPath = new URL('./qiuxiaoce-unmatched-teams.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const fs = await import('fs/promises');
    await fs.writeFile(logPath, JSON.stringify(unmatchedList, null, 2), 'utf-8');
    console.log(`\nUnmatched teams logged to: ${logPath}`);
  }

  console.log(`\nTeams: ${mapped} mapped, ${unmatched} unmatched (out of ${teams.length})`);
  return { mapped, unmatched, total: teams.length };
}

// --- League mapping ---

async function mapLeagues(client) {
  console.log('\n=== Mapping league Chinese names (qiuxiaoce) ===');

  const leagues = await supabaseQuery('leagues', {
    name_zh: 'is.null',
    select: 'id,name',
    limit: BATCH_SIZE
  });

  if (leagues.length === 0) {
    console.log('No leagues without name_zh. All done.');
    return { mapped: 0, unmatched: 0, total: 0 };
  }

  console.log(`Found ${leagues.length} leagues without name_zh`);

  let mapped = 0;
  let unmatched = 0;
  const unmatchedList = [];

  for (const league of leagues) {
    const zh = await searchLeagueZh(client, league.name);

    if (zh && zh.name_zh) {
      await supabaseUpdate('leagues', league.id, { name_zh: zh.name_zh });
      console.log(`  ✓ ${league.name} => ${zh.name_zh}`);
      mapped++;
      continue;
    }

    console.log(`  ✗ ${league.name} => (no Chinese name found)`);
    unmatchedList.push({ id: league.id, name: league.name });
    unmatched++;
  }

  if (unmatchedList.length > 0) {
    const logPath = new URL('./qiuxiaoce-unmatched-leagues.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const fs = await import('fs/promises');
    await fs.writeFile(logPath, JSON.stringify(unmatchedList, null, 2), 'utf-8');
    console.log(`\nUnmatched leagues logged to: ${logPath}`);
  }

  console.log(`\nLeagues: ${mapped} mapped, ${unmatched} unmatched (out of ${leagues.length})`);
  return { mapped, unmatched, total: leagues.length };
}

// --- Main entry point (for GitHub Actions) ---

export async function runQiuxiaoceMapping() {
  console.log('Starting qiuxiaoce Chinese name mapping...');

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('Missing SUPABASE_URL or SUPABASE_ANON_KEY');
    process.exit(1);
  }

  const client = createClient();

  const teamResult = await mapTeams(client);
  const leagueResult = await mapLeagues(client);

  console.log('\n=== Summary ===');
  console.log(`Teams:   ${teamResult.mapped} mapped, ${teamResult.unmatched} unmatched`);
  console.log(`Leagues: ${leagueResult.mapped} mapped, ${leagueResult.unmatched} unmatched`);
  console.log('Qiuxiaoce mapping completed.');

  return { teams: teamResult, leagues: leagueResult };
}

// --- CLI entry ---

if (process.argv[1] && process.argv[1].endsWith('qiuxiaoce-mapping.js')) {
  runQiuxiaoceMapping().catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
}
