-- Warehouse version of the same checks (DuckDB / Snowflake / BigQuery dialects are close).
-- 1. Exact duplicates on normalised domain
WITH normalised AS (
  SELECT
    id,
    name,
    lower(regexp_replace(regexp_replace(website, '^https?://(www\.)?', ''), '[/?#].*$', '')) AS domain,
    updated_at
  FROM companies_raw
)
SELECT domain, count(*) AS records, list(id ORDER BY updated_at DESC) AS ids
FROM normalised
WHERE domain <> ''
GROUP BY domain
HAVING count(*) > 1
ORDER BY records DESC;

-- 2. Fill rate per field (the number to report before / after a cleanup)
SELECT
  count(*)                                         AS total,
  round(100.0 * count(nullif(website, '')) / count(*), 1)   AS website_pct,
  round(100.0 * count(employees) / count(*), 1)              AS employees_pct,
  round(100.0 * count(nullif(industry, '')) / count(*), 1)  AS industry_pct,
  round(100.0 * count(nullif(owner, '')) / count(*), 1)     AS owner_pct
FROM companies_raw;

-- 3. Fuzzy name candidates without a shared domain (DuckDB jaro_winkler_similarity)
SELECT a.id AS id_a, b.id AS id_b, a.name, b.name AS name_b,
       jaro_winkler_similarity(lower(a.name), lower(b.name)) AS score
FROM companies_raw a
JOIN companies_raw b ON a.id < b.id AND left(lower(a.name), 3) = left(lower(b.name), 3)
WHERE jaro_winkler_similarity(lower(a.name), lower(b.name)) >= 0.9
ORDER BY score DESC;
