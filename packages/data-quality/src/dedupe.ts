import { jaroWinkler, UnionFind } from "./match.js";
import { normalizeCountry, normalizeDomain, normalizeName } from "./normalize.js";

export interface Company {
  id: string;
  name: string;
  domain?: string;
  country?: string;
  employees?: number;
  industry?: string;
  owner?: string;
  updatedAt: string;
}

export interface MatchEdge {
  a: string;
  b: string;
  rule: "same_domain" | "fuzzy_name";
  score: number;
}

export const NAME_THRESHOLD = 0.93;

export function fromRaw(r: Record<string, string>): Company {
  const emp = Number(r.employees);
  return {
    id: r.id ?? "",
    name: (r.name ?? "").trim(),
    domain: normalizeDomain(r.website ?? ""),
    country: normalizeCountry(r.country ?? ""),
    employees: r.employees && !Number.isNaN(emp) ? emp : undefined,
    industry: r.industry?.trim() || undefined,
    owner: r.owner?.trim() || undefined,
    updatedAt: r.updated_at ?? "",
  };
}

/**
 * Two match rules, both explainable:
 *  1. same normalised domain  -> match (score 1)
 *  2. no conflicting domains and Jaro-Winkler(normalised names) >= threshold -> match
 * Blocking on the first 3 chars of the normalised name keeps this near-linear on real volumes.
 */
export function findMatches(rows: Company[]): MatchEdge[] {
  const edges: MatchEdge[] = [];
  const blocks = new Map<string, Company[]>();
  const byDomain = new Map<string, Company[]>();
  for (const r of rows) {
    const key = normalizeName(r.name).slice(0, 3);
    blocks.set(key, [...(blocks.get(key) ?? []), r]);
    if (r.domain) byDomain.set(r.domain, [...(byDomain.get(r.domain) ?? []), r]);
  }
  for (const group of byDomain.values())
    for (let i = 1; i < group.length; i++) edges.push({ a: group[0]!.id, b: group[i]!.id, rule: "same_domain", score: 1 });

  for (const group of blocks.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const x = group[i]!;
        const y = group[j]!;
        if (x.domain && y.domain) continue; // domains decide when both exist
        const s = jaroWinkler(normalizeName(x.name), normalizeName(y.name));
        if (s >= NAME_THRESHOLD) edges.push({ a: x.id, b: y.id, rule: "fuzzy_name", score: Number(s.toFixed(3)) });
      }
    }
  }
  return edges;
}

/** Survivorship: most recently updated record wins; empty fields are filled from the others (newest first). */
export function mergeCluster(cluster: Company[]): Company {
  const sorted = [...cluster].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const survivor = { ...sorted[0]! };
  for (const other of sorted.slice(1)) {
    for (const k of ["domain", "country", "employees", "industry", "owner"] as const) {
      if (survivor[k] === undefined && other[k] !== undefined) (survivor as Record<string, unknown>)[k] = other[k];
    }
  }
  return survivor;
}

export function dedupe(rows: Company[]) {
  const edges = findMatches(rows);
  const uf = new UnionFind();
  for (const e of edges) uf.union(e.a, e.b);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const clusters = uf.groups(rows.map((r) => r.id)).map((ids) => ids.map((id) => byId.get(id)!));
  const merged = clusters.map(mergeCluster);
  const merges = clusters.filter((c) => c.length > 1).map((c) => ({ survivor: mergeCluster(c).id, merged: c.map((x) => x.id) }));
  return { merged, merges, edges };
}
