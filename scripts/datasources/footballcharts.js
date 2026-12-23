#!/usr/bin/env node
/**
 * FootballCharts Adapter
 * REST API: https://api.football-charts.com/api/v1
 * Auth: Bearer ${FOOTBALLCHARTS_API_KEY}
 *
 * Usage:
 *   node scripts/datasources/footballcharts.js leagues          # fetch & print league list
 *   node scripts/datasources/footballcharts.js sync            # full sync after mapping confirmed
 *   node scripts/datasources/footballcharts.js fixtures <league_key>  # fetch fixtures for one league
 *   node scripts/datasources/footballcharts.js standings <league_key> # fetch standings for one league
 */

const BASE_URL = process.env.FOOTBALLCHARTS_BASE_URL || 'https://api.football-charts.com/api/v1';
const API_KEY = process.env.FOOTBALLCHARTS_API_KEY || '';
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SOURCE = 'footballcharts';

const MAPPING_FILE = new URL('./league-mapping.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

// --- HTTP helpers ---

async function apiGet(endpoint) {
  const url = `${BASE_URL}${endpoint}`;
  const headers = { 'Accept': 'application/json' };
  if (API_KEY) headers['Authorization'] = `Bearer ${API_KEY}`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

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

async function supabaseInsert(table, records) {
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
  if (!res.ok) throw new Error(`Supabase insert ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : [];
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

// --- Duplicate check: (source, origin_id) ---

async function existsBySourceOrigin(table, source, originId) {
  const rows = await supabaseQuery(table, { source: `eq.${source}`, origin_id: `eq.${originId}`, select: 'id' }, );
  return rows && rows.length > 0;
}

async function existsByName(table, name) {
  const rows = await supabaseQuery(table, { name: `eq.${name}`, select: 'id' });
  return rows && rows.length > 0 ? rows[0].id : null;
}

// --- League fetch ---

async function fetchLeagues() {
  console.log(`\nFetching leagues from ${BASE_URL}/leagues/ ...`);
  const data = await apiGet('/leagues/');
  const leagues = data.leagues || (Array.isArray(data) ? data : (data.data || []));
  if (!leagues || leagues.length === 0) {
    console.log('No leagues returned. Response:', JSON.stringify(data).slice(0, 200));
    return [];
  }
  return leagues;
}

async function printLeagues(leagues) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`FootballCharts League List (${leagues.length} leagues)`);
  console.log(`${'='.repeat(70)}`);
  console.log(`${'KEY'.padEnd(20)} ${'NAME'.padEnd(40)} ${'COUNTRY'}`);
  console.log(`${'-'.repeat(70)}`);
  for (const l of leagues) {
    const key = l.league || l.key || l.slug || l.id || 'unknown';
    const name = l.name || l.league_name || 'Unknown';
    const country = l.country || l.country_name || '';
    console.log(`${String(key).padEnd(20)} ${String(name).slice(0, 38).padEnd(40)} ${country}`);
  }
  console.log(`${'='.repeat(70)}`);
  console.log(`\nLeague keys (for mapping):`);
  for (const l of leagues) {
    const key = l.league || l.key || l.slug || l.id || 'unknown';
    const name = l.name || l.league_name || 'Unknown';
    console.log(`  "${key}" => "${name}"`);
  }
}

// --- Sync: write leagues to DB ---

async function syncLeagues(leagues, mapping) {
  console.log(`\nSyncing ${leagues.length} leagues to DB (source='${SOURCE}')...`);
  let inserted = 0;
  let skipped = 0;

  for (const l of leagues) {
    const key = l.league || l.key || l.slug || l.id || 'unknown';
    const name = l.name || l.league_name || 'Unknown';

    // Check mapping: only sync mapped leagues
    const mapped = mapping[key];
    if (!mapped) {
      console.log(`  SKIP (unmapped): ${key} => ${name}`);
      continue;
    }

    const exists = await existsBySourceOrigin('leagues', SOURCE, key);
    if (exists) {
      console.log(`  SKIP (exists): ${key} => ${name}`);
      skipped++;
      continue;
    }

    const record = {
      name: mapped.internal_name || name,
      name_zh: mapped.name_zh || null,
      country: l.country || l.country_name || 'Unknown',
      logo: l.logo || l.logo_url || null,
      flag: l.flag || l.country_flag || null,
      season: new Date().getFullYear(),
      round: l.phase || l.round || 'Regular Season',
      source: SOURCE,
      origin_id: key
    };

    await supabaseUpsert('leagues', record);
    console.log(`  INSERT: ${key} => ${record.name}`);
    inserted++;
  }

  console.log(`\nLeagues: ${inserted} inserted, ${skipped} skipped`);
  return inserted;
}

// --- Fixtures ---

async function fetchFixtures(leagueKey) {
  console.log(`\nFetching fixtures for league "${leagueKey}" ...`);
  const data = await apiGet(`/fixtures/?league=${leagueKey}`);
  if (!data) return [];
  return Array.isArray(data) ? data : (data.fixtures || data.data || []);
}

async function syncFixtures(leagueKey, fixtures, mapping) {
  console.log(`\nSyncing fixtures for "${leagueKey}" (${fixtures.length} fixtures)...`);
  let inserted = 0;
  let skipped = 0;
  let teamsCreated = 0;

  const leagueRow = await supabaseQuery('leagues', { source: `eq.${SOURCE}`, origin_id: `eq.${leagueKey}`, select: 'id' });
  if (!leagueRow || leagueRow.length === 0) {
    console.log(`  League "${leagueKey}" not found in DB. Run sync first.`);
    return;
  }
  const leagueId = leagueRow[0].id;

  for (const f of fixtures) {
    const originId = f.id || f.fixture_id || `${leagueKey}-${f.date}-${f.home}-${f.away}`;
    const exists = await existsBySourceOrigin('matches', SOURCE, originId);
    if (exists) { skipped++; continue; }

    const homeName = f.home_team || f.home || f.home_name;
    const awayName = f.away_team || f.away || f.away_name;

    // Get or create home team
    let homeTeamId = await getOrCreateTeam(homeName, f.home_team_id || f.home_id, f.home_team_logo || f.home_logo);
    let awayTeamId = await getOrCreateTeam(awayName, f.away_team_id || f.away_id, f.away_team_logo || f.away_logo);

    const statusMap = { 'NS': 'SCHEDULED', '1H': 'LIVE', '2H': 'LIVE', 'HT': 'LIVE', 'FT': 'FINISHED', 'AET': 'FINISHED', 'PEN': 'FINISHED', 'PST': 'POSTPONED', 'CANC': 'CANCELLED' };
    const status = statusMap[f.status] || 'SCHEDULED';

    const record = {
      date: f.date || f.datetime || new Date().toISOString(),
      league_id: leagueId,
      home_team_id: homeTeamId,
      away_team_id: awayTeamId,
      home_goals: f.home_goals ?? f.home_score ?? null,
      away_goals: f.away_goals ?? f.away_score ?? null,
      status,
      source: SOURCE,
      origin_id: originId
    };

    await supabaseUpsert('matches', record);
    inserted++;
  }

  console.log(`  Matches: ${inserted} inserted, ${skipped} skipped, ${teamsCreated} teams created`);
}

async function getOrCreateTeam(name, originId, logo) {
  const existingId = await existsByName('teams', name);
  if (existingId) return existingId;

  if (originId) {
    const exists = await existsBySourceOrigin('teams', SOURCE, String(originId));
    if (exists) return exists;
  }

  const record = {
    name,
    name_zh: null,
    source: SOURCE,
    origin_id: originId ? String(originId) : null,
    logo: logo || null
  };

  const result = await supabaseUpsert('teams', record);
  return result?.[0]?.id || null;
}

// --- Standings ---

async function fetchStandings(leagueKey) {
  console.log(`\nFetching standings for league "${leagueKey}" ...`);
  const data = await apiGet(`/standings/?league=${leagueKey}`);
  if (!data) return [];
  return Array.isArray(data) ? data : (data.standings || data.data || []);
}

async function syncStandings(leagueKey, standings, mapping) {
  console.log(`\nSyncing standings for "${leagueKey}" (${standings.length} teams)...`);
  let updated = 0;
  let created = 0;
  let skipped = 0;

  for (const s of standings) {
    const name = s.team_name || s.name || s.team || 'Unknown';
    const originId = s.team_id || s.team_key || s.id;
    const logo = s.team_logo || s.logo || null;

    // Get or create team
    let teamId = await getOrCreateTeam(name, originId, logo);

    if (!teamId) { skipped++; continue; }

    // Update team with standings info if needed
    const existing = await supabaseQuery('teams', { id: `eq.${teamId}`, select: 'id, name, name_zh' });
    if (existing && existing.length > 0) {
      teamId = existing[0].id;
    }

    updated++;
  }

  console.log(`  Standings: ${updated} teams processed, ${created} created, ${skipped} skipped`);
}

// --- Mapping load ---

async function loadMapping() {
  try {
    const fs = await import('fs/promises');
    const raw = await fs.readFile(MAPPING_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function saveMapping(mapping) {
  const fs = await import('fs/promises');
  await fs.writeFile(MAPPING_FILE, JSON.stringify(mapping, null, 2), 'utf-8');
  console.log(`\nMapping saved to ${MAPPING_FILE}`);
}

// --- Main ---

async function main() {
  const command = process.argv[2] || 'leagues';

  // Only require Supabase for sync operations
  if (command !== 'leagues') {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      console.error('Missing SUPABASE_URL or SUPABASE_ANON_KEY in environment');
      process.exit(1);
    }
  }

  switch (command) {
    case 'leagues': {
      const leagues = await fetchLeagues();
      await printLeagues(leagues);
      break;
    }

    case 'sync': {
      const leagues = await fetchLeagues();
      await printLeagues(leagues);
      const mapping = await loadMapping();
      if (Object.keys(mapping).length === 0) {
        console.log('\nNo mapping file found. Run "leagues" first, create league-mapping.json, then run "sync".');
        process.exit(0);
      }
      await syncLeagues(leagues, mapping);
      break;
    }

    case 'fixtures': {
      const leagueKey = process.argv[3];
      if (!leagueKey) { console.error('Usage: footballcharts.js fixtures <league_key>'); process.exit(1); }
      const mapping = await loadMapping();
      const fixtures = await fetchFixtures(leagueKey);
      await syncFixtures(leagueKey, fixtures, mapping);
      break;
    }

    case 'standings': {
      const leagueKey = process.argv[3];
      if (!leagueKey) { console.error('Usage: footballcharts.js standings <league_key>'); process.exit(1); }
      const mapping = await loadMapping();
      const standings = await fetchStandings(leagueKey);
      await syncStandings(leagueKey, standings, mapping);
      break;
    }

    default:
      console.log('Usage: footballcharts.js [leagues|sync|fixtures <key>|standings <key>]');
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
