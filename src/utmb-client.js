const API_BASE = "https://utmblive-api.utmb.world";

export function tenantFor(year) {
  return `utmb_${year}`;
}

async function utmbFetch(path, year) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      Accept: "application/json",
      Origin: "https://live.utmb.world",
      "User-Agent": "occ-live-stream/1.0 (OBS commentary overlay)",
      "X-Tenant": tenantFor(year),
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`UTMB ${response.status} ${path}: ${body.slice(0, 160)}`);
  }

  return response.json();
}

export function rankingTypeFor(status) {
  if (status === "FINISHED") return "FINAL_RANKING";
  if (status === "NOT_LAUNCHED") return "FAVORITE";
  return "PROGRESSIVE_RANKING";
}

export function fetchRace(year, raceId) {
  return utmbFetch(`/races/${raceId}`, year);
}

export function fetchRaceStatic(year, raceId) {
  return utmbFetch(`/races/${raceId}/static`, year);
}

export async function fetchTrack(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "occ-live-stream/1.0 (OBS commentary overlay)",
    },
  });
  if (!response.ok) {
    throw new Error(`Track ${response.status}: ${url}`);
  }
  return response.json();
}

export function fetchRunnerSearch(year, raceId, { search = "", limit = 50, page = 0 } = {}) {
  const params = new URLSearchParams({
    search,
    raceId,
    limit: String(limit),
    page: String(page),
  });
  return utmbFetch(`/runners/search?${params}`, year);
}

export async function fetchAllRaceEntries(year, raceId) {
  const first = await fetchRunnerSearch(year, raceId, { limit: 50, page: 0 });
  const rows = [...(first.runners || [])];
  const total = first.totalRunners || rows.length;
  const pages = Math.min(8, Math.ceil(total / 50));
  for (let page = 1; page < pages; page += 1) {
    const next = await fetchRunnerSearch(year, raceId, { limit: 50, page });
    rows.push(...(next.runners || []));
    if ((next.runners || []).length < 50) break;
  }
  const unique = new Map();
  for (const runner of rows) {
    if (runner.bib == null || unique.has(runner.bib)) continue;
    unique.set(runner.bib, runner);
  }
  return [...unique.values()];
}

export function fetchProgressive(year, raceId, { type, countryCode, sex, limit = 15, page = 0 } = {}) {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (countryCode) params.set("countryCode", countryCode);
  if (sex) params.set("sex", sex);
  params.set("limit", String(limit));
  params.set("page", String(page));
  return utmbFetch(`/races/${raceId}/progressive?${params}`, year);
}
