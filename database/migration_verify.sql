-- ============================================================
-- Migration Verification & Data Statistics
-- Run after schema.sql migration
-- ============================================================

-- 1. Table list
\echo '=== Table List ==='
SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;

-- 2. data_sources seed data
\echo '=== data_sources Records ==='
SELECT id, name, base_url, created_at FROM data_sources ORDER BY id;

-- 3. leagues table structure (post-migration)
\echo '=== leagues Columns ==='
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'leagues' ORDER BY ordinal_position;

-- 4. teams table structure (post-migration)
\echo '=== teams Columns ==='
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'teams' ORDER BY ordinal_position;

-- 5. matches table structure (post-migration)
\echo '=== matches Columns ==='
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'matches' ORDER BY ordinal_position;

-- 6. Row count statistics
\echo '=== Row Counts ==='
SELECT 'leagues' AS table_name, COUNT(*) AS rows FROM leagues
UNION ALL SELECT 'teams', COUNT(*) FROM teams
UNION ALL SELECT 'matches', COUNT(*) FROM matches
UNION ALL SELECT 'match_statistics', COUNT(*) FROM match_statistics
UNION ALL SELECT 'predictions', COUNT(*) FROM predictions
UNION ALL SELECT 'user_predictions', COUNT(*) FROM user_predictions
UNION ALL SELECT 'venues', COUNT(*) FROM venues
UNION ALL SELECT 'data_sources', COUNT(*) FROM data_sources
ORDER BY table_name;

-- 7. Source distribution
\echo '=== Source Distribution ==='
SELECT 'leagues' AS table_name, source, COUNT(*) AS count
FROM leagues GROUP BY source
UNION ALL
SELECT 'teams', source, COUNT(*) FROM teams GROUP BY source
UNION ALL
SELECT 'matches', source, COUNT(*) FROM matches GROUP BY source
ORDER BY table_name, source;

-- 8. name_zh coverage
\echo '=== Chinese Name Coverage ==='
SELECT
    'leagues' AS table_name,
    COUNT(*) AS total,
    COUNT(name_zh) AS has_chinese,
    ROUND(COUNT(name_zh)::numeric / NULLIF(COUNT(*), 0) * 100, 1) AS pct
FROM leagues
UNION ALL
SELECT 'teams',
    COUNT(*),
    COUNT(name_zh),
    ROUND(COUNT(name_zh)::numeric / NULLIF(COUNT(*), 0) * 100, 1)
FROM teams;

-- 9. Unique constraint verification
\echo '=== Unique Constraints ==='
SELECT conname, conrelid::regclass AS table_name, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE contype = 'u' AND conrelid::regclass::text IN ('leagues', 'teams', 'matches')
ORDER BY conrelid::regclass::text;
