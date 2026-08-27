import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchAllRaceEntries, fetchProgressive, fetchProgressiveAll, fetchRace, fetchRaceStatic, fetchTrack, rankingTypeFor } from "./utmb-client.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const NORWEGIANS_2026 = JSON.parse(readFileSync(join(ROOT, "data/norwegians-2026.json"), "utf8"));

const cache = new Map();

async function cached(key, ttlMs, loader) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;

  try {
    const value = await loader();
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (error) {
    if (hit) return hit.value;
    throw error;
  }
}

function displayName(fullname = "") {
  const trimmed = fullname.trim();
  const parts = trimmed.split(/\s+/);
  const last = parts.filter((part) => part === part.toUpperCase() && part.length > 1);
  const first = parts.find((part) => part !== part.toUpperCase());
  if (last.length && first) return `${first} ${last.join(" ")}`;
  return trimmed || fullname;
}

function lastName(fullname = "") {
  const trimmed = fullname.trim();
  const parts = trimmed.split(/\s+/);
  const last = parts.filter((part) => part === part.toUpperCase() && part.length > 1);
  return last.length ? last.join(" ") : parts.at(-1) || trimmed;
}

export function parseCountryCodes(code) {
  return [...new Set(String(code || "").toUpperCase().match(/[A-Z]{2}/g) || [])];
}

function photoUrl(photo) {
  if (!photo) return null;
  return `https://res.cloudinary.com/utmb-world/image/upload/c_fill,g_face,w_96,h_96,q_auto,f_auto/${photo}`;
}

function checkpointName(point) {
  const shortName = point.shortName || "";
  const name = point.name || "";
  const raw = `${shortName} ${name}`.trim();
  if (!raw) return null;
  if (/d[ée]part/i.test(raw)) return "Start";
  if (/arriv[ée]e/i.test(raw)) return "Mål";
  if (/vallorcine/i.test(raw)) return "Vallorcine";
  if (/champex/i.test(raw)) return "Champex";
  if (/col\s*de\s*balme|colbalme/i.test(raw)) return "Col de Balme";
  if (/la joux/i.test(raw)) return "La Joux";
  return shortName || name;
}

export function visibleCheckpoints(points = [], { maxLabels = 14, minGap = 150 } = {}) {
  const visible = [];
  for (const point of points) {
    const name = checkpointName(point);
    if (!point.isPublic || !name) continue;

    const previous = visible.at(-1);
    if (previous && Math.abs(point.distance - previous.distance) < minGap) continue;

    visible.push({
      id: point.pointId,
      name: point.name,
      shortName: name,
      distance: point.distance,
      altitude: point.altitude,
      cutoff: point.cutoff,
      lat: point.latitude ?? null,
      lng: point.longitude ?? null,
    });
  }

  if (visible.length <= maxLabels) return visible;
  const inner = visible.slice(1, -1);
  const step = inner.length / (maxLabels - 2);
  const picked = [visible[0]];
  for (let i = 0; i < maxLabels - 2; i += 1) {
    picked.push(inner[Math.min(inner.length - 1, Math.round(i * step))]);
  }
  picked.push(visible.at(-1));
  const seen = new Set();
  return picked.filter((point) => {
    if (seen.has(point.id)) return false;
    seen.add(point.id);
    return true;
  });
}

function pointsById(points = []) {
  return new Map(points.map((point) => [point.pointId, point]));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function runnerDistanceM(runner, lookup, now = Date.now()) {
  const prediction = runner?.prediction;
  if (!prediction || prediction.lastPointId == null) return null;

  const last = lookup.get(prediction.lastPointId);
  const lastDist = last?.distance ?? 0;

  if (runner.isFinisher || runner.status === "f") {
    return lastDist;
  }

  const next = prediction.nextPointId != null ? lookup.get(prediction.nextPointId) : null;
  if (next && prediction.lastPassing && prediction.nextPointPrediction) {
    const start = Date.parse(prediction.lastPassing);
    const end = Date.parse(prediction.nextPointPrediction);
    if (Number.isFinite(start) && end > start) {
      const fraction = clamp((now - start) / (end - start), 0, 1);
      return lastDist + fraction * (next.distance - lastDist);
    }
  }

  return lastDist;
}

function lastCheckpointLabel(runner, lookup) {
  const id = runner?.prediction?.lastPointId;
  if (id == null) return null;
  const point = lookup.get(id);
  return point ? checkpointName(point) : null;
}

function parseTrackPoints(trackJson, fallbackPoints = []) {
  const points = [];
  for (const seg of trackJson?.segments || []) {
    for (const row of seg.segment || []) {
      const coord = row?.[2];
      if (!Array.isArray(coord) || coord.length < 2) continue;
      const lng = Number(coord[0]);
      const lat = Number(coord[1]);
      const dist = Number(row[0]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(dist)) continue;
      points.push({ dist, lat, lng });
    }
  }
  if (points.length) return points;
  return fallbackPoints
    .filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude))
    .map((point) => ({ dist: point.distance ?? 0, lat: point.latitude, lng: point.longitude }));
}

function downsampleTrack(points, maxPoints) {
  if (points.length <= maxPoints) return points;
  const last = points.length - 1;
  const out = [];
  for (let i = 0; i < maxPoints; i += 1) {
    const next = points[Math.round((i / (maxPoints - 1)) * last)];
    const prev = out.at(-1);
    if (prev && prev.dist === next.dist && prev.lat === next.lat && prev.lng === next.lng) continue;
    out.push(next);
  }
  const end = points[last];
  const tail = out.at(-1);
  if (!tail || tail.dist !== end.dist || tail.lat !== end.lat) out.push(end);
  return out;
}

export function pointAtDistance(track, distanceM) {
  if (!track?.length) return null;
  if (distanceM == null) return { lat: track[0].lat, lng: track[0].lng, dist: track[0].dist };
  const last = track.length - 1;
  if (distanceM <= track[0].dist) return track[0];
  if (distanceM >= track[last].dist) return track[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid].dist <= distanceM) lo = mid;
    else hi = mid;
  }
  const a = track[lo];
  const b = track[hi];
  const t = (distanceM - a.dist) / Math.max(1, b.dist - a.dist);
  return {
    dist: distanceM,
    lat: a.lat + t * (b.lat - a.lat),
    lng: a.lng + t * (b.lng - a.lng),
  };
}

function withGeo(runner, track) {
  if (!runner) return null;
  const point = pointAtDistance(track, runner.distanceM);
  return { ...runner, lat: point?.lat ?? null, lng: point?.lng ?? null };
}

function trackBounds(points) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const point of points) {
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
    minLng = Math.min(minLng, point.lng);
    maxLng = Math.max(maxLng, point.lng);
  }
  if (!Number.isFinite(minLat)) return null;
  const latPad = (maxLat - minLat) * 0.08 || 0.01;
  const lngPad = (maxLng - minLng) * 0.08 || 0.01;
  return {
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
    minLng: minLng - lngPad,
    maxLng: maxLng + lngPad,
  };
}

function num(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function officialRaceTime(value) {
  if (value == null || value === "") return null;
  const text = String(value).trim();
  if (!text || /^0+:0+(:0+)?$/.test(text)) return null;
  return text;
}

function mapRunner(runner, lookup, extras = {}) {
  const info = runner.info || extras.info || {};
  const fullname = info.fullname || extras.fullname;
  const countryCodes = parseCountryCodes(info.countryCode || extras.countryCode);
  const teamMembers = info.teamMembers || extras.teamMembers || [];
  return {
    bib: runner.bib ?? extras.bib,
    name: teamMembers.length ? String(fullname || "").trim() : displayName(fullname),
    lastName: teamMembers.length ? String(fullname || "").trim() : lastName(fullname),
    fullname,
    country: countryCodes[0] || null,
    countries: countryCodes,
    sex: info.sex || extras.sex || null,
    index: info.index ?? extras.index ?? null,
    club: info.club || extras.club || null,
    photo: photoUrl(info.photo),
    rank: num(runner.ranking?.scratch),
    sexRank: num(runner.ranking?.sex),
    raceTime: officialRaceTime(runner.raceTime),
    gap: runner.diffToFirst || null,
    status: runner.status || extras.status || null,
    isFinisher: Boolean(runner.isFinisher),
    distanceM: runnerDistanceM(runner, lookup),
    lastCheckpoint: lastCheckpointLabel(runner, lookup),
    teamMembers: teamMembers.map((member) => ({
      name: displayName(member.fullname),
      lastName: lastName(member.fullname),
      sex: member.sex || null,
    })),
  };
}

function clockState(status, startDate, effectiveStartDate, leader) {
  if (status === "FINISHED") {
    return { mode: "final", startAt: effectiveStartDate || startDate, officialTime: leader?.raceTime || null };
  }
  if (status === "NOT_LAUNCHED") {
    return { mode: "countdown", startAt: startDate || effectiveStartDate, officialTime: null };
  }
  return { mode: "elapsed", startAt: effectiveStartDate || startDate, officialTime: null };
}

function leaderboardTitle(status, leader) {
  if (status === "FINISHED") return "Resultat";
  if (status === "NOT_LAUNCHED") return "Favoritter";
  return leader?.lastCheckpoint || "Start";
}

const NORDIC_CODES = ["NO", "SE", "FI", "DK", "IS"];

function isNordicEntry(runner) {
  const codes = runner.countries?.length ? runner.countries : parseCountryCodes(runner.country);
  return codes.some((code) => NORDIC_CODES.includes(code));
}

function byPlace(a, b) {
  const rankA = a.rank ?? 9999;
  const rankB = b.rank ?? 9999;
  if (rankA !== rankB) return rankA - rankB;
  const sexA = a.sexRank ?? 9999;
  const sexB = b.sexRank ?? 9999;
  if (sexA !== sexB) return sexA - sexB;
  return (b.index || 0) - (a.index || 0);
}

function placeByBib(rows = []) {
  const map = new Map();
  for (let index = 0; index < rows.length; index += 1) {
    const bib = rows[index]?.bib;
    if (bib == null || map.has(bib)) continue;
    map.set(bib, index + 1);
  }
  return map;
}

function withSexPlace(runner, menPlaces, womenPlaces) {
  if (!runner) return runner;
  const table = runner.sex === "F" || runner.sex === "X" ? womenPlaces : menPlaces;
  if (table.has(runner.bib)) {
    const sexRank = table.get(runner.bib);
    return sexRank === runner.sexRank ? runner : { ...runner, sexRank };
  }
  if (runner.sexRank === 1 && table.size > 1) return { ...runner, sexRank: null };
  return runner;
}

export async function buildOverlayState({ year = 2026, raceId = "occ" } = {}) {
  const race = await cached(`race:${year}:${raceId}`, 10_000, () => fetchRace(year, raceId));
  const raceStatic = await cached(`static:${year}:${raceId}`, 5 * 60_000, () => fetchRaceStatic(year, raceId));
  const type = rankingTypeFor(race.status, raceStatic.info?.startDate);
  const lookup = pointsById(raceStatic.points);
  const totalM = raceStatic.profile?.distance || 0;
  const longRace = totalM > 150_000;

  let rawTrack = null;
  if (raceStatic.info?.track) {
    try {
      rawTrack = await cached(`track:${year}:${raceId}`, 5 * 60_000, () => fetchTrack(raceStatic.info.track));
    } catch {
      rawTrack = null;
    }
  }
  const trackPoints = downsampleTrack(parseTrackPoints(rawTrack, raceStatic.points), longRace ? 900 : 500);
  const bounds = trackBounds(trackPoints);
  const geo = (runner) => withGeo(runner, trackPoints);

  const nordicFetches = NORDIC_CODES.map((countryCode) =>
    cached(`prog:${year}:${raceId}:${type}:${countryCode}`, 10_000, () =>
      fetchProgressive(year, raceId, { type, countryCode, limit: 50 }),
    ),
  );

  const [overall, menRows, womenRows, norwegiansProgressive, catalog, ...nordicByCountry] = await Promise.all([
    cached(`prog:${year}:${raceId}:${type}:all`, 10_000, () =>
      fetchProgressive(year, raceId, { type, limit: 15 }),
    ),
    cached(`progAll:${year}:${raceId}:${type}:H`, 15_000, () =>
      fetchProgressiveAll(year, raceId, { type, sex: "H" }),
    ),
    cached(`progAll:${year}:${raceId}:${type}:F`, 15_000, () =>
      fetchProgressiveAll(year, raceId, { type, sex: "F" }),
    ),
    type === "FINAL_RANKING"
      ? cached(`prog:${year}:${raceId}:PROGRESSIVE_RANKING:NO`, 10_000, () =>
          fetchProgressive(year, raceId, { type: "PROGRESSIVE_RANKING", countryCode: "NO", limit: 50 }),
        )
      : Promise.resolve({ runners: [] }),
    cached(`search:${year}:${raceId}`, 60_000, () => fetchAllRaceEntries(year, raceId)),
    ...nordicFetches,
  ]);

  const menPlaces = placeByBib(menRows);
  const womenPlaces = placeByBib(womenRows);
  const pin = (runner) => withSexPlace(runner, menPlaces, womenPlaces);

  const catalogMapped = catalog.map((runner, index) => pin(mapRunner(runner, lookup, { order: index + 1 })));
  const teamRace = raceId === "ptl" || catalogMapped.some((runner) => runner.teamMembers?.length > 0);
  const scratchSource = (overall.runners || []).length ? overall.runners : catalog;
  const scratch = scratchSource.map((runner, index) => pin(mapRunner(runner, lookup, { order: index + 1 })));
  const menBoard = menRows.length
    ? menRows.slice(0, 10).map((runner, index) => pin(mapRunner(runner, lookup, { order: index + 1 })))
    : teamRace
      ? catalogMapped
      : catalogMapped.filter((runner) => runner.sex === "H");
  const womenBoard = womenRows.length
    ? womenRows.slice(0, 10).map((runner, index) => pin(mapRunner(runner, lookup, { order: index + 1 })))
    : catalogMapped.filter((runner) => (teamRace ? runner.sex === "F" || runner.sex === "X" : runner.sex === "F"));
  const fallbackLeader = (race.homeScratch || [])[0];
  const fallbackWomen = (race.homeFemale || [])[0];
  const leader = pin(scratch[0] || menBoard[0] || (fallbackLeader ? mapRunner(fallbackLeader, lookup) : null));
  const womenLeader = pin(womenBoard[0] || (fallbackWomen ? mapRunner(fallbackWomen, lookup) : null));

  const norwegiansLive = nordicByCountry[NORDIC_CODES.indexOf("NO")] || { runners: [] };
  const liveByBib = new Map(
    [...(norwegiansProgressive.runners || []), ...(norwegiansLive.runners || [])].map((runner) => [
      runner.bib,
      runner,
    ]),
  );
  for (const runner of catalog) {
    if (runner.bib == null || liveByBib.has(runner.bib)) continue;
    const codes = parseCountryCodes(runner.info?.countryCode);
    if (!codes.includes("NO")) continue;
    liveByBib.set(runner.bib, runner);
  }
  const known = year === 2026 && raceId === "occ" ? NORWEGIANS_2026 : [];
  const norwegianBibs = new Set([
    ...known.map((runner) => runner.bib),
    ...liveByBib.keys(),
  ]);

  const norwegians = [...norwegianBibs]
    .map((bib) => {
      const live = liveByBib.get(bib);
      const seed = known.find((runner) => runner.bib === bib);
      if (live) return pin(mapRunner(live, lookup, seed || {}));
      if (seed) {
        return pin({
          bib: seed.bib,
          name: displayName(seed.fullname),
          lastName: lastName(seed.fullname),
          fullname: seed.fullname,
          country: "NO",
          countries: ["NO"],
          sex: seed.sex,
          index: seed.index ?? null,
          club: seed.club || null,
          photo: null,
          rank: null,
          sexRank: null,
          raceTime: null,
          gap: null,
          status: "nl",
          isFinisher: false,
          distanceM: race.status === "NOT_LAUNCHED" ? 0 : null,
          lastCheckpoint: race.status === "NOT_LAUNCHED" ? "Start" : null,
          teamMembers: [],
        });
      }
      return null;
    })
    .filter(Boolean)
    .sort(byPlace);

  const nordicsAll = [];
  const nordicSeen = new Set();
  for (const result of nordicByCountry) {
    for (const runner of result.runners || []) {
      const mapped = pin(mapRunner(runner, lookup));
      if (!mapped.bib || nordicSeen.has(mapped.bib)) continue;
      nordicSeen.add(mapped.bib);
      nordicsAll.push(mapped);
    }
  }
  for (const runner of catalogMapped) {
    if (!isNordicEntry(runner) || nordicSeen.has(runner.bib)) continue;
    nordicSeen.add(runner.bib);
    nordicsAll.push(runner);
  }
  for (const runner of norwegians) {
    if (nordicSeen.has(runner.bib)) continue;
    nordicSeen.add(runner.bib);
    nordicsAll.push(runner);
  }
  nordicsAll.sort(byPlace);

  const checkpoints = visibleCheckpoints(raceStatic.points, {
    maxLabels: longRace ? 12 : 16,
    minGap: longRace ? 2500 : 150,
  });
  const leaderKm = leader?.distanceM != null ? leader.distanceM / 1000 : 0;
  const womenKm = womenLeader?.distanceM != null ? womenLeader.distanceM / 1000 : 0;
  const nordicsGeo = nordicsAll.map(geo);

  return {
    year,
    raceId,
    status: race.status,
    updatedAt: new Date().toISOString(),
    race: {
      name: raceStatic.info?.name || race.raceName,
      color: raceStatic.info?.color || "#f59e10",
      distanceKm: (raceStatic.info?.distance || totalM / 1000),
      elevationGain: raceStatic.info?.elevationGain || null,
      startPlace: raceStatic.info?.startPlace || null,
      finishPlace: checkpoints.at(-1)?.shortName || null,
      startDate: raceStatic.info?.startDate || null,
      effectiveStartDate: race.effectiveStartDate || null,
      teamRace,
    },
    clock: clockState(race.status, raceStatic.info?.startDate, race.effectiveStartDate, leader),
    distance: {
      totalKm: totalM / 1000,
      leaderKm,
      remainingKm: Math.max(0, totalM / 1000 - leaderKm),
      leaderName: leader?.name || null,
      leaderTime: leader?.raceTime || null,
      leaderFinished: Boolean(leader?.isFinisher),
      womenKm,
      womenRemainingKm: Math.max(0, totalM / 1000 - womenKm),
      womenName: womenLeader?.name || null,
      womenTime: womenLeader?.raceTime || null,
      womenFinished: Boolean(womenLeader?.isFinisher),
    },
    profile: {
      samples: raceStatic.profile?.profile || [],
      minElev: raceStatic.profile?.minElevation ?? 0,
      maxElev: raceStatic.profile?.maxElevation ?? 0,
      distance: totalM,
    },
    map: {
      bounds,
      track: trackPoints,
    },
    checkpoints,
    leader: geo(leader),
    womenLeader: geo(womenLeader),
    norwegians: norwegians.map(geo),
    nordics: {
      women: nordicsGeo
        .filter((runner) => runner.sex === "F")
        .sort((a, b) => (a.sexRank ?? a.rank ?? 9999) - (b.sexRank ?? b.rank ?? 9999)),
      men: nordicsGeo.filter((runner) => runner.sex === "H"),
      all: nordicsGeo,
    },
    leaderboard: menBoard.slice(0, 10).map(geo),
    women: womenBoard.slice(0, 10).map(geo),
    leaderboardTitle: leaderboardTitle(race.status, leader),
  };
}
