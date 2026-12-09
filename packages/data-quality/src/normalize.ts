const SUFFIXES = /\b(inc|incorporated|llc|ltd|limited|gmbh|k\.k|corp|corporation|co|plc|sa|ag|bv|ab)\b\.?/g;
const COUNTRY: Record<string, string> = {
  us: "US", usa: "US", "u.s.": "US", "united states": "US",
  uk: "GB", gb: "GB", "united kingdom": "GB",
  de: "DE", germany: "DE", jp: "JP", japan: "JP", ca: "CA", canada: "CA", se: "SE", fr: "FR",
};

export function normalizeDomain(raw: string): string | undefined {
  const d = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");
  return d.includes(".") ? d : undefined;
}

export function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/,/g, " ")
    .replace(SUFFIXES, " ")
    .replace(/[.&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeCountry(raw: string): string | undefined {
  const k = raw.trim().toLowerCase();
  return k ? (COUNTRY[k] ?? raw.trim().toUpperCase()) : undefined;
}
