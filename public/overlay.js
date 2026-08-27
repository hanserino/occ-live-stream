const params = new URLSearchParams(location.search);
const year = params.get("year") || "2026";
const raceId = (params.get("race") || "occ").toLowerCase();
const moduleName = params.get("module") || "all";
const isPreview = location.pathname.startsWith("/preview") || params.get("preview") === "1";
const isNordics =
  params.get("scene") === "nordics" || location.pathname.replace(/\/$/, "").endsWith("/nordics");
const isMap =
  params.get("module") === "map" ||
  params.get("scene") === "map" ||
  location.pathname.replace(/\/$/, "").endsWith("/kart");
const isMedia =
  params.get("module") === "media" ||
  params.get("scene") === "media" ||
  location.pathname.replace(/\/$/, "").endsWith("/media");
const isWorstCase =
  params.get("scene") === "worst-case" ||
  params.get("scene") === "worstcase" ||
  /\/worst-?case$/.test(location.pathname.replace(/\/$/, ""));

document.body.dataset.module = isMedia && moduleName === "media" ? "all" : moduleName;
document.body.dataset.scene = isWorstCase
  ? "worst-case"
  : isNordics
    ? "nordics"
    : isMap
      ? "map"
      : isMedia
        ? "media"
        : "race";
if (isPreview) document.body.dataset.preview = "1";

const $ = (id) => document.getElementById(id);
if ($("watch-race")) $("watch-race").textContent = `${raceId.toUpperCase()} ${year}`;

const VIDEO_SRC = /\.(mp4|webm|ogg|mov)(\?|$)/i;

function mediaSrc() {
  const file = params.get("file");
  if (file) {
    const name = file.split(/[/\\]/).pop();
    if (name && !name.startsWith(".")) return `/media/${encodeURIComponent(name)}`;
  }
  const src = params.get("src");
  return src || null;
}

function mountMedia() {
  const src = mediaSrc();
  const well = document.querySelector(".media-well");
  const img = $("media-image");
  const video = $("media-video");
  if (!isMedia || !well || !src || !img || !video) return;
  well.classList.add("has-src");
  if (VIDEO_SRC.test(src)) {
    video.src = src;
    video.hidden = false;
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => {});
    });
    return;
  }
  img.src = src;
  img.hidden = false;
}

mountMedia();

let state = null;

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatClock(totalSeconds) {
  const abs = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  if (days > 0) return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function formatKm(km, digits = 1) {
  if (km == null || Number.isNaN(km)) return "–";
  return km.toFixed(digits);
}

function flagEmoji(code) {
  if (!code || code.length !== 2) return "";
  return String.fromCodePoint(...[...code.toUpperCase()].map((char) => 127397 + char.charCodeAt(0)));
}

function flagsFor(runner) {
  const codes = runner.countries?.length ? runner.countries : runner.country ? [runner.country] : [];
  return [...new Set(codes)].map(flagEmoji).filter(Boolean).join("");
}

function statusLabel(status) {
  if (status === "f") return "i mål";
  if (status === "a") return "DNF";
  if (status === "nl") return "ikke startet";
  return null;
}

function outPlace(status) {
  const code = String(status || "").trim().toLowerCase();
  if (code === "a" || code === "dnf") return "DNF";
  if (code === "nl" || code === "dns" || code === "ns") return "DNS";
  return null;
}

function clockFromFallback() {
  const startAt = raceId === "occ" ? "2026-08-27T06:15:00.000Z" : null;
  if (!startAt) return null;
  const start = Date.parse(startAt);
  if (!Number.isFinite(start)) return null;
  return { mode: Date.now() >= start ? "elapsed" : "countdown", startAt };
}

function activeClock() {
  if (state?.clock?.startAt) return state.clock;
  if (isWorstCase) return clockFromFallback();
  return null;
}

function tickClock() {
  const clockEl = $("clock");
  if (!clockEl) return;
  const clock = activeClock();
  if (!clock?.startAt) {
    clockEl.textContent = "00:00:00";
    return;
  }

  const start = Date.parse(clock.startAt);
  const now = Date.now();

  if (clock.mode === "countdown") {
    $("clock-label").textContent = "Start om";
    clockEl.textContent = formatClock((start - now) / 1000);
    $("clock-sub").textContent = new Date(start).toLocaleString("no-NO", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Paris",
    });
    return;
  }

  if (clock.mode === "final") {
    $("clock-label").textContent = "Vinnertid";
    clockEl.textContent = clock.officialTime || formatClock((now - start) / 1000);
    $("clock-sub").textContent = "Løpet er ferdig";
    return;
  }

  $("clock-label").textContent = "Løpstid";
  clockEl.textContent = formatClock((now - start) / 1000);
  $("clock-sub").textContent = "";
}

function checkpointLabel(label) {
  if (!label) return null;
  if (/d[ée]part/i.test(label)) return "Start";
  if (/arriv[ée]e/i.test(label)) return "Mål";
  return label;
}

function parseClockSeconds(value) {
  if (!value) return null;
  const parts = String(value).trim().split(":").map(Number);
  if (!parts.length || parts.some((part) => Number.isNaN(part))) return null;
  let total = 0;
  if (parts.length === 3) total = parts[0] * 3600 + parts[1] * 60 + parts[2];
  else if (parts.length === 2) total = parts[0] * 60 + parts[1];
  else total = parts[0];
  return total > 0 ? total : null;
}

function officialRaceTime(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (!text || parseClockSeconds(text) == null) return null;
  return text;
}

function formatGap(totalSeconds) {
  const abs = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  if (hours > 0) return `+${pad(hours)}t ${pad(minutes)}m ${pad(seconds)}s`;
  if (minutes > 0) return `+${pad(minutes)}m ${pad(seconds)}s`;
  return `+${seconds}s`;
}

function gapBehindLeader(runner, leader) {
  if (!runner || !leader) return null;
  const leaderTime = parseClockSeconds(leader.raceTime);
  const runnerTime = parseClockSeconds(runner.raceTime);
  if (leaderTime != null && runnerTime != null && runnerTime >= leaderTime) {
    return runnerTime - leaderTime;
  }
  const leaderGap = parseClockSeconds(leader.gap);
  const runnerGap = parseClockSeconds(runner.gap);
  if (runnerGap == null) return null;
  if (leaderGap != null) {
    if (runnerGap > leaderGap) return runnerGap - leaderGap;
    return null;
  }
  if (leader.bib != null && leader.bib === state?.leader?.bib) return runnerGap;
  return null;
}

function boardTime(runner, index, leader) {
  const time = officialRaceTime(runner.raceTime);
  if (index === 0) return time || checkpointLabel(runner.lastCheckpoint) || "–";
  const gap = gapBehindLeader({ ...runner, raceTime: time }, { ...leader, raceTime: officialRaceTime(leader?.raceTime) });
  if (gap != null) return gap === 0 ? time || checkpointLabel(runner.lastCheckpoint) || "–" : formatGap(gap);
  return checkpointLabel(runner.lastCheckpoint) || "–";
}

function boardRow(runner, index, { leader = null } = {}) {
  const classes = [
    index === 0 ? "is-leader" : "",
    runner.country === "NO" || runner.countries?.includes("NO") ? "is-no" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const place = index + 1;
  const flag = flagsFor(runner);
  return `<li class="${classes}">
    <span class="pos">${place}</span>
    <div class="who">
      <strong>${flag ? `${flag} ` : ""}${runner.name}</strong>
    </div>
    <span class="time">${boardTime(runner, index, leader)}</span>
  </li>`;
}

const BOARD_LIMIT = 10;
const NORDICS_BOARD_LIMIT = 8;

function watchRaceLabel() {
  const code = String(state?.raceId || raceId || "occ").toUpperCase();
  const yr = state?.year || year;
  return `${code} ${yr}`;
}

function watchPartyTitle() {
  return `${watchRaceLabel()} Watch party`;
}

function renderBoard() {
  $("board-title").textContent = state.leaderboardTitle;
  const teamRace = Boolean(state.race?.teamRace);
  $("board-women-label").textContent = teamRace ? "Mixed / kvinner" : "Kvinner";
  $("board-men-label").textContent = teamRace ? "Lag" : "Herrer";
  const men = isNordics ? state.nordics?.men || [] : state.leaderboard || [];
  const women = isNordics ? state.nordics?.women || [] : state.women || [];
  const limit = isNordics ? NORDICS_BOARD_LIMIT : BOARD_LIMIT;
  $("board").innerHTML = men
    .slice(0, limit)
    .map((runner, index) => boardRow(runner, index, { leader: men[0] }))
    .join("");
  $("board-women").innerHTML = women
    .slice(0, limit)
    .map((runner, index) => boardRow(runner, index, { leader: women[0] }))
    .join("");
}

function renderChips() {
  const runners = isNordics ? (state.nordics?.all || []).slice(0, 12) : state.norwegians || [];
  $("legend-focus").textContent = isNordics ? "Nordiske" : "Norske";
  $("norwegians").innerHTML = runners
    .map((runner) => {
      const sexPlace = runner.sex === "F" && runner.sexRank ? `K${runner.sexRank}` : "";
      const overall = runner.rank ? `#${runner.rank}` : "";
      const place = [sexPlace, overall].filter(Boolean).join(" · ");
      const where = checkpointLabel(runner.lastCheckpoint) || statusLabel(runner.status) || "start";
      const km = runner.distanceM != null ? `${formatKm(runner.distanceM / 1000)} km` : "";
      const time = runner.raceTime || "";
      const flag = isNordics ? flagsFor(runner) : "";
      return `<li class="${runner.isFinisher ? "done" : ""}">
        ${place ? `<span class="chip-rank">${place}</span>` : ""}
        <strong>${flag ? `${flag} ` : ""}${runner.name}</strong>
        <span>${[time, km, where].filter(Boolean).join(" · ")}</span>
      </li>`;
    })
    .join("");
}

let tickerKey = "";

function tickerFieldLeader(runner, role) {
  if (role === "women" || runner?.sex === "F" || runner?.sex === "X") {
    return state.womenLeader || state.women?.[0] || state.leader;
  }
  return state.leader;
}

function tickerPlace(runner) {
  return outPlace(runner?.status) || runner?.sexRank || "–";
}

function tickerMeta(runner, fieldLeader, role) {
  const bits = [];
  const out = outPlace(runner.status);
  if (role === "leader") bits.push("Herrer");
  else if (role === "women") bits.push("Kvinner");
  else if (!out) {
    const gap = gapBehindLeader(runner, fieldLeader);
    if (gap != null && gap > 0) bits.push(formatGap(gap));
  }
  if (!out && runner.distanceM != null) bits.push(`${formatKm(runner.distanceM / 1000)} km`);
  const where = checkpointLabel(runner.lastCheckpoint);
  if (out) {
    if (where && where !== "Start") bits.push(where);
  } else if (where) bits.push(where);
  else if (!runner.sexRank && !runner.rank) bits.push("Start");
  return bits.join(" · ");
}

function tickerCard(runner, { role = "runner" } = {}) {
  const classes = [
    "ticker-card",
    role === "leader" || role === "women" ? "is-leader" : "",
    runner.country === "NO" || runner.countries?.includes("NO") ? "is-no" : "",
    outPlace(runner.status) ? "is-out" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const place = tickerPlace(runner);
  const flag = flagsFor(runner);
  return `<article class="${classes}">
    <span class="pos">${place}</span>
    <div class="who">
      <strong>${flag ? `${flag} ` : ""}${runner.name}</strong>
      <span>${tickerMeta(runner, tickerFieldLeader(runner, role), role)}</span>
    </div>
  </article>`;
}

function tickerLabel(text) {
  return `<p class="ticker-label">${escapeXml(text)}</p>`;
}

function tickerPiece(item) {
  if (item.type === "label") return tickerLabel(item.text);
  return tickerCard(item.runner, item);
}

function tickerItems() {
  const items = [];
  if (isNordics) {
    const fieldLeader = state.leader;
    const nordics = [];
    for (const runner of state.nordics?.all || []) {
      if (fieldLeader && runner.bib != null && runner.bib === fieldLeader.bib) continue;
      nordics.push({ type: "card", runner, role: "runner" });
    }
    if (fieldLeader) {
      items.push({ type: "label", text: "Internasjonale ledere:" });
      items.push({ type: "card", runner: fieldLeader, role: "leader" });
    }
    if (nordics.length) {
      items.push({ type: "label", text: "Nordiske:" });
      items.push(...nordics);
    }
    return items;
  }

  const menLeader = state.leader;
  const womenLeader = state.womenLeader || state.women?.[0];
  const leaders = [];
  if (menLeader) leaders.push({ type: "card", runner: menLeader, role: "leader" });
  if (womenLeader && womenLeader.bib !== menLeader?.bib) {
    leaders.push({ type: "card", runner: womenLeader, role: "women" });
  }
  const skip = new Set([menLeader?.bib, womenLeader?.bib].filter((bib) => bib != null));
  const norwegians = [];
  for (const runner of state.norwegians || []) {
    if (skip.has(runner.bib)) continue;
    norwegians.push({ type: "card", runner, role: "runner" });
  }
  if (leaders.length) {
    items.push({ type: "label", text: "Internasjonale ledere:" });
    items.push(...leaders);
  }
  if (norwegians.length) {
    items.push({ type: "label", text: "Nordmenn:" });
    items.push(...norwegians);
  }
  return items;
}

function tickerIdentity(items) {
  return `${isNordics ? "n" : "r"}|${items
    .map((item) => (item.type === "label" ? `label:${item.text}` : `${item.role}:${item.runner.bib ?? ""}`))
    .join("|")}`;
}

function syncTickerCard(el, runner, role) {
  const classes = [
    "ticker-card",
    role === "leader" || role === "women" ? "is-leader" : "",
    runner.country === "NO" || runner.countries?.includes("NO") ? "is-no" : "",
    outPlace(runner.status) ? "is-out" : "",
  ]
    .filter(Boolean)
    .join(" ");
  el.className = classes;
  const pos = el.querySelector(".pos");
  const name = el.querySelector(".who strong");
  const meta = el.querySelector(".who span");
  const flag = flagsFor(runner);
  if (pos) pos.textContent = tickerPlace(runner);
  if (name) name.textContent = `${flag ? `${flag} ` : ""}${runner.name}`;
  if (meta) meta.textContent = tickerMeta(runner, tickerFieldLeader(runner, role), role);
}

function syncTickerTrack(track, items) {
  for (const set of track.querySelectorAll(".ticker-set")) {
    [...set.children].forEach((el, index) => {
      const item = items[index];
      if (!item) return;
      if (item.type === "label") {
        if (el.classList.contains("ticker-label")) el.textContent = item.text;
        return;
      }
      if (el.classList.contains("ticker-card")) syncTickerCard(el, item.runner, item.role);
    });
  }
}

function startTickerLoop(root, track, items) {
  const set = track.querySelector(".ticker-set");
  if (!set) return;
  if (set.scrollWidth <= root.clientWidth + 16) return;
  if (track.querySelectorAll(".ticker-set").length < 2) {
    track.appendChild(set.cloneNode(true));
  }
  const shift = set.getBoundingClientRect().width;
  if (!shift) return;
  track.style.setProperty("--ticker-shift", `-${shift}px`);
  track.style.setProperty("--ticker-s", `${Math.max(28, items.length * 3.6)}s`);
  root.classList.add("is-marquee");
}

function mountTicker(root, track, items) {
  const pieces = items.map((item) => tickerPiece(item)).join("");
  root.classList.remove("is-marquee");
  track.style.removeProperty("--ticker-shift");
  track.innerHTML = `<div class="ticker-set">${pieces}</div>`;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => startTickerLoop(root, track, items));
  });
}

function renderTicker() {
  const root = $("nordic-ticker");
  const track = $("nordic-ticker-track");
  if (!root || !track) return;
  if (isMedia || isWorstCase) {
    root.hidden = true;
    tickerKey = "";
    return;
  }

  const items = tickerItems();
  if (!items.length) {
    root.hidden = true;
    tickerKey = "";
    return;
  }

  const identity = tickerIdentity(items);
  if (identity === tickerKey && !root.hidden) {
    syncTickerTrack(track, items);
    return;
  }
  tickerKey = identity;
  root.hidden = false;
  mountTicker(root, track, items);
}

function polyline(samples, width, height, padLeft, padRight, padTop, padBottom) {
  if (!samples.length) return { d: "", mapX: () => 0, mapY: () => 0, minE: 0, maxE: 0 };
  const maxDist = samples.at(-1)[0] || 1;
  const elevs = samples.map(([, elev]) => elev);
  const minE = Math.min(...elevs);
  const maxE = Math.max(...elevs);
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const mapX = (dist) => padLeft + (dist / maxDist) * innerW;
  const mapY = (elev) => padTop + (1 - (elev - minE) / Math.max(1, maxE - minE)) * innerH;
  const d = samples
    .map(([dist, elev], index) => `${index === 0 ? "M" : "L"}${mapX(dist).toFixed(1)},${mapY(elev).toFixed(1)}`)
    .join(" ");
  return { d, mapX, mapY, maxDist, minE, maxE };
}

function elevationAt(samples, distance) {
  if (!samples.length) return 0;
  if (distance <= samples[0][0]) return samples[0][1];
  if (distance >= samples.at(-1)[0]) return samples.at(-1)[1];
  for (let i = 1; i < samples.length; i += 1) {
    const [d1, e1] = samples[i - 1];
    const [d2, e2] = samples[i];
    if (distance <= d2) {
      const t = (distance - d1) / Math.max(1, d2 - d1);
      return e1 + t * (e2 - e1);
    }
  }
  return samples.at(-1)[1];
}

function goldMedalSvg(x, y) {
  return `<g transform="translate(${x.toFixed(1)} ${(y).toFixed(1)})">
    <path d="M-3.2 -9.2 L0.3 -9.2 L1.6 -4.2 L-1.4 -4.2 Z" fill="#C9A227"/>
    <path d="M0.3 -9.2 L3.8 -9.2 L2.6 -4.2 L-0.4 -4.2 Z" fill="#9A7414"/>
    <circle r="7.2" fill="url(#gold-face)" stroke="#A67C12" stroke-width="1.1"/>
    <circle r="4.8" fill="none" stroke="#FFF4C2" stroke-width="0.85" opacity="0.9"/>
    <text y="3.4" text-anchor="middle" fill="#2A1C04" font-size="9" font-weight="800" font-family="Inter, sans-serif">1</text>
  </g>`;
}

function profileLastName(marker) {
  const raw = String(marker.lastName || marker.name || "").trim();
  if (marker.teamMembers?.length) {
    const short = raw.replace(/^(?:\d+\s*[,.]?\s*)+/, "").replace(/\s+\d+$/, "").trim();
    return short || raw;
  }
  return raw;
}

function profileLabelWidth(text, medal) {
  return Math.ceil(String(text).length * 6.5) + (medal ? 16 : 0) + 10;
}

function boxesOverlap(a, b, pad = 3) {
  return a.left < b.right + pad && a.right + pad > b.left && a.top < b.bottom + pad && a.bottom + pad > b.top;
}

function layoutProfileLabels(markers, mapX, mapY, profile, { width, padLeft, padRight }) {
  const points = markers
    .filter((marker) => marker.distanceM != null)
    .map((marker) => {
      const x = mapX(marker.distanceM);
      const y = mapY(elevationAt(profile.samples, marker.distanceM)) - 2;
      const text = profileLastName(marker);
      const medal = marker.kind === "leader" || marker.kind === "women";
      return { marker, x, y, text, medal, w: profileLabelWidth(text, medal), h: 14 };
    })
    .sort((a, b) => a.x - b.x || a.text.localeCompare(b.text, "no"));

  const clusters = [];
  for (const point of points) {
    const last = clusters.at(-1);
    if (last && Math.abs(point.x - last[0].x) < 30) last.push(point);
    else clusters.push([point]);
  }

  const boxes = [];
  const clampX = (lx, w) => Math.min(width - padRight - w / 2, Math.max(padLeft + w / 2, lx));

  for (const cluster of clusters) {
    const cx = cluster.reduce((sum, point) => sum + point.x, 0) / cluster.length;
    const cy = cluster.reduce((sum, point) => sum + point.y, 0) / cluster.length;
    const maxRows = Math.max(2, Math.min(cluster.length, Math.floor(Math.max(28, cy - 10) / 15)));
    const goRight = cx < (padLeft + width - padRight) / 2;

    cluster.forEach((point, index) => {
      const col = Math.floor(index / maxRows);
      const row = index % maxRows;
      const colShift = col * Math.max(point.w + 6, 82);
      point.dotX = cluster.length > 1 ? point.x + (index - (cluster.length - 1) / 2) * 4 : point.x;
      point.lx = clampX(cx + (goRight ? colShift : -colShift), point.w);
      point.ly = Math.max(13, cy - 16 - row * 15);

      for (let attempt = 0; attempt < 18; attempt += 1) {
        const box = {
          left: point.lx - point.w / 2,
          right: point.lx + point.w / 2,
          top: point.ly - 12,
          bottom: point.ly + 3,
        };
        if (!boxes.some((other) => boxesOverlap(box, other))) {
          point.box = box;
          boxes.push(box);
          break;
        }
        point.ly -= 14;
        if (point.ly < 13) {
          point.ly = 13;
          point.lx = clampX(point.lx + (goRight ? 64 : -64), point.w);
        }
      }
      if (!point.box) {
        point.box = {
          left: point.lx - point.w / 2,
          right: point.lx + point.w / 2,
          top: point.ly - 12,
          bottom: point.ly + 3,
        };
        boxes.push(point.box);
      }
    });
  }

  return points;
}

function elevTicks(minE, maxE) {
  const span = Math.max(100, maxE - minE);
  const steps = [50, 100, 200, 250, 500, 1000];
  const step = steps.find((n) => n >= span / 4) || Math.ceil(span / 4 / 500) * 500;
  const ticks = [];
  const first = Math.ceil(minE / step) * step;
  for (let value = first; value <= maxE + 0.01; value += step) ticks.push(value);
  const near = (value) => ticks.some((tick) => Math.abs(tick - value) < step * 0.35);
  if (!near(minE)) ticks.unshift(Math.round(minE));
  if (!near(maxE)) ticks.push(Math.round(maxE));
  return ticks;
}

function renderProfile() {
  const { profile, checkpoints, leader, race } = state;
  const finish = race.finishPlace && race.finishPlace !== race.startPlace ? ` – ${race.finishPlace}` : "";
  $("profile-title").textContent = `${race.name} · ${race.startPlace || ""}${finish} · ${formatKm(race.distanceKm, 0)} km / +${race.elevationGain} m`;

  const width = Math.max(900, $("profile-chart").clientWidth || 1320);
  const height = Math.max(200, $("profile-chart").clientHeight || 230);
  const padLeft = 58;
  const padRight = 52;
  const padTop = isNordics ? 44 : 36;
  const padBottom = 28;
  const { d, mapX, mapY, minE, maxE } = polyline(profile.samples, width, height, padLeft, padRight, padTop, padBottom);
  const area = d
    ? `${d} L${mapX(profile.distance).toFixed(1)},${height - 8} L${padLeft},${height - 8} Z`
    : "";
  const ticks = elevTicks(minE, maxE);
  const axis = ticks
    .map((tick) => {
      const y = mapY(tick);
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${(width - padRight).toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,.12)" />
        <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#a3a3a3" font-size="12" font-variant-numeric="tabular-nums" font-family="Inter, sans-serif">${Math.round(tick)}</text>
      `;
    })
    .join("");

  const aidMarks = checkpoints
    .map((point, index) => {
      const x = mapX(point.distance);
      const y = mapY(point.altitude || elevationAt(profile.samples, point.distance));
      const label = checkpointLabel(point.shortName) || point.shortName;
      const anchor = index === 0 ? "start" : index === checkpoints.length - 1 ? "end" : "middle";
      return `
        <line x1="${x}" y1="${y}" x2="${x}" y2="${height - 22}" stroke="rgba(255,255,255,.28)" stroke-dasharray="3 4" />
        <circle cx="${x}" cy="${y}" r="4" fill="#737373" />
        <text x="${x}" y="${height - 6}" text-anchor="${anchor}" fill="#a3a3a3" font-size="12" font-family="Inter, sans-serif">${label}</text>
      `;
    })
    .join("");

  const markers = [];
  const raceLive = state.status !== "NOT_LAUNCHED";
  if (!isNordics && raceLive && leader?.distanceM != null) {
    markers.push({ ...leader, kind: "leader", distanceM: leader.distanceM });
  }
  const womenLeader = state.womenLeader || state.women?.[0];
  if (!isNordics && raceLive && womenLeader?.distanceM != null && womenLeader.bib !== leader?.bib) {
    markers.push({ ...womenLeader, kind: "women" });
  }
  if (isNordics) {
    const tracked = [
      ...(state.nordics?.women || []).slice(0, NORDICS_BOARD_LIMIT),
      ...(state.nordics?.men || []).slice(0, NORDICS_BOARD_LIMIT),
    ];
    for (const runner of tracked) {
      if (!raceLive || runner.distanceM == null) continue;
      markers.push({ ...runner, kind: runner.country === "NO" ? "no" : "nordic" });
    }
  }

  const labels = layoutProfileLabels(markers, mapX, mapY, profile, { width, padLeft, padRight });
  const stems = labels
    .map((item) => {
      const x = item.dotX ?? item.x;
      const y = item.y;
      if (Math.abs(item.lx - x) <= 8 && item.ly >= y - 22) return "";
      return `<path d="M${x.toFixed(1)} ${(y - 7).toFixed(1)} V${(item.ly + 3).toFixed(1)} H${item.lx.toFixed(1)}" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1" />`;
    })
    .join("");
  const marks = labels
    .map((item) => {
      const x = item.dotX ?? item.x;
      const y = item.y;
      const fill = item.marker.kind === "leader" ? "#fafafa" : "transparent";
      if (item.marker.kind === "women") {
        return `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" fill="#fafafa" transform="rotate(45 ${x} ${y})" />`;
      }
      return `<circle cx="${x}" cy="${y}" r="${item.marker.kind === "leader" ? 8 : 6}" fill="${fill}" stroke="#fafafa" stroke-width="2" />`;
    })
    .join("");
  const names = labels
    .map((item) => {
      const left = item.lx - item.w / 2;
      const medal = item.medal ? goldMedalSvg(left + 7.2, item.ly - 4) : "";
      const textX = item.medal ? left + 19 : left;
      return `${medal}<text x="${textX.toFixed(1)}" y="${item.ly}" text-anchor="start" fill="#fafafa" stroke="#0a0a0a" stroke-width="3.5" paint-order="stroke fill" font-size="12" font-weight="700" font-family="Inter, sans-serif">${escapeXml(item.text)}</text>`;
    })
    .join("");
  const dots = `${stems}${marks}${names}`;

  $("profile-chart").innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="elev" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fafafa" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#fafafa" stop-opacity="0.03" />
        </linearGradient>
        <linearGradient id="gold-face" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFE58A" />
          <stop offset="45%" stop-color="#E8C547" />
          <stop offset="100%" stop-color="#C4921A" />
        </linearGradient>
      </defs>
      ${d ? axis : ""}
      ${d ? `<text x="${padLeft - 8}" y="14" text-anchor="end" fill="#737373" font-size="11" font-weight="600" font-family="Inter, sans-serif">moh</text>` : ""}
      <path d="${area}" fill="url(#elev)" />
      <path d="${d}" fill="none" stroke="#fafafa" stroke-width="3" />
      ${aidMarks}
      ${dots}
    </svg>
  `;
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function mapRunnersToPlot() {
  const seen = new Set();
  const out = [];
  const add = (runner, kind) => {
    if (!runner || runner.bib == null || runner.lat == null || runner.lng == null) return;
    if (seen.has(runner.bib)) return;
    seen.add(runner.bib);
    out.push({ ...runner, kind });
  };
  add(state.leader, "leader");
  add(state.womenLeader, "women");
  return out;
}

function spreadLatLngMarkers(markers) {
  const groups = new Map();
  for (const marker of markers) {
    const key = `${marker.lat.toFixed(4)}:${marker.lng.toFixed(4)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(marker);
  }
  const out = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    group.forEach((marker, index) => {
      const angle = (index / group.length) * Math.PI * 2 - Math.PI / 2;
      const meters = 55 + Math.min(90, group.length * 8);
      const dLat = (meters / 111320) * Math.sin(angle);
      const dLng = (meters / (111320 * Math.max(0.25, Math.cos((marker.lat * Math.PI) / 180)))) * Math.cos(angle);
      out.push({ ...marker, lat: marker.lat + dLat, lng: marker.lng + dLng });
    });
  }
  return out;
}

let liveMap = null;
let liveMapOverlays = null;
let liveMapFittedKey = "";
let liveMapTrackKey = "";

function ensureLiveMap(canvas) {
  if (typeof L === "undefined") return null;
  if (liveMap && liveMap.getContainer() === canvas) {
    liveMap.invalidateSize({ animate: false });
    return liveMap;
  }
  if (liveMap) {
    liveMap.remove();
    liveMap = null;
    liveMapOverlays = null;
    liveMapFittedKey = "";
    liveMapTrackKey = "";
  }
  if (canvas._leaflet_id) {
    canvas._leaflet_id = null;
    canvas.replaceChildren();
    canvas.className = "race-map-canvas";
  }

  liveMap = L.map(canvas, {
    zoomControl: isPreview,
    attributionControl: true,
    dragging: isPreview,
    scrollWheelZoom: isPreview,
    doubleClickZoom: isPreview,
    boxZoom: false,
    keyboard: false,
    zoomSnap: 0.25,
  });
  liveMap.createPane("hillshade");
  liveMap.getPane("hillshade").style.zIndex = 250;
  liveMap.getPane("hillshade").style.pointerEvents = "none";
  liveMap.createPane("route");
  liveMap.getPane("route").style.zIndex = 450;

  L.tileLayer("/tiles/imagery/{z}/{y}/{x}", {
    maxZoom: 17,
    className: "map-sat-tiles",
    attribution: "Esri",
  }).addTo(liveMap);
  L.tileLayer("/tiles/hillshade/{z}/{y}/{x}", {
    maxZoom: 16,
    pane: "hillshade",
    opacity: 0.22,
    attribution: "",
  }).addTo(liveMap);

  liveMapOverlays = L.layerGroup().addTo(liveMap);
  return liveMap;
}

function pinIcon(kind, label) {
  const shape = kind === "women" ? "map-diamond" : "map-dot";
  const labelHtml = label ? `<span class="map-label">${escapeXml(label)}</span>` : "";
  return L.divIcon({
    className: "map-pin",
    html: `<span class="map-pin-inner map-pin-${kind}">${labelHtml}<span class="${shape}"></span></span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function renderMap() {
  const canvas = $("race-map");
  if (!canvas) return;
  const visible = document.querySelector(".race-map");
  if (!visible || getComputedStyle(visible).display === "none") return;
  if (!state?.map?.track?.length || !state.map.bounds) return;

  if ($("map-title")) {
    $("map-title").textContent = `${state.race?.name || "Løype"} · ${formatKm(state.race?.distanceKm, 0)} km`;
  }
  if ($("map-legend-focus")) $("map-legend-focus").textContent = isNordics ? "Nordiske" : "Norske";

  const map = ensureLiveMap(canvas);
  if (!map) return;

  const bounds = state.map.bounds;
  const width = Math.round(canvas.clientWidth);
  const height = Math.round(canvas.clientHeight);
  if (width < 40 || height < 40) {
    requestAnimationFrame(() => renderMap());
    return;
  }
  const fitKey = `${bounds.minLat}:${bounds.maxLat}:${bounds.minLng}:${bounds.maxLng}:${width}x${height}`;
  if (fitKey !== liveMapFittedKey) {
    liveMapFittedKey = fitKey;
    map.invalidateSize({ animate: false });
    const maxZoom = (state.race?.distanceKm || 0) > 150 ? 11.5 : 13;
    map.fitBounds(
      [
        [bounds.minLat, bounds.minLng],
        [bounds.maxLat, bounds.maxLng],
      ],
      { padding: [18, 18], animate: false, maxZoom },
    );
  }

  const trackKey = `${state.raceId}:${state.map.track.length}:${state.map.track[0].lat}:${state.map.track.at(-1).lng}`;
  if (trackKey !== liveMapTrackKey) {
    liveMapTrackKey = trackKey;
    liveMapOverlays.clearLayers();
    const latlngs = state.map.track.map((point) => [point.lat, point.lng]);
    L.polyline(latlngs, {
      pane: "route",
      color: "#ffffff",
      weight: 4,
      opacity: 0.45,
      lineJoin: "round",
      lineCap: "round",
    }).addTo(liveMapOverlays);
    L.polyline(latlngs, {
      pane: "route",
      color: "#fff8f2",
      weight: 1.75,
      opacity: 0.95,
      lineJoin: "round",
      lineCap: "round",
    }).addTo(liveMapOverlays);

    const checkpoints = (state.checkpoints || []).filter((point) => point.lat != null && point.lng != null);
    const labelEvery = Math.max(1, Math.ceil(checkpoints.length / 7));
    checkpoints.forEach((point, index) => {
      const labeled = index === 0 || index === checkpoints.length - 1 || index % labelEvery === 0;
      const mark = L.circleMarker([point.lat, point.lng], {
        pane: "route",
        radius: labeled ? 4 : 2.5,
        color: "#ffffff",
        weight: 1.5,
        fillColor: "#fff8f2",
        fillOpacity: 0.92,
      }).addTo(liveMapOverlays);
      if (labeled) {
        mark.bindTooltip(checkpointLabel(point.shortName) || point.shortName, {
          permanent: true,
          direction: index === checkpoints.length - 1 ? "left" : "bottom",
          className: "map-aid-label",
          opacity: 1,
        });
      }
    });
  }

  [...liveMapOverlays.getLayers()].forEach((layer) => {
    if (layer instanceof L.Marker) liveMapOverlays.removeLayer(layer);
  });

  const order = { field: 0, nordic: 1, no: 2, women: 3, leader: 4 };
  const plotted = spreadLatLngMarkers(mapRunnersToPlot()).sort(
    (a, b) => (order[a.kind] || 0) - (order[b.kind] || 0),
  );
  for (const marker of plotted) {
    const label = marker.kind === "field" ? "" : marker.lastName || marker.name;
    const pin = L.marker([marker.lat, marker.lng], {
      icon: pinIcon(marker.kind, label),
      kind: marker.kind,
      interactive: false,
      zIndexOffset: (order[marker.kind] || 0) * 20,
    });
    pin.addTo(liveMapOverlays);
  }
}

function render(next) {
  state = next;
  if ($("watch-race")) $("watch-race").textContent = watchRaceLabel();
  document.title = watchPartyTitle();
  if (!isWorstCase) {
    renderBoard();
    renderChips();
    renderTicker();
    renderProfile();
    try {
      renderMap();
    } catch (error) {
      console.error("Kart-feil", error);
    }
  }
  tickClock();
}

async function refresh() {
  try {
    const response = await fetch(
      `/api/overlay?year=${encodeURIComponent(year)}&race=${encodeURIComponent(raceId)}`,
    );
    if (!response.ok) throw new Error("API-feil");
    render(await response.json());
  } catch (error) {
    if (!isWorstCase) console.error(error);
  }
}

setInterval(tickClock, 250);
refresh();
setInterval(refresh, 4000);

const SPONSOR_POLL_MS = 15_000;
let sponsorItems = [];
let sponsorHoldMs = 8000;
let sponsorIndex = 0;
let sponsorTimer = null;

function stopSponsorRotator() {
  if (sponsorTimer) {
    clearInterval(sponsorTimer);
    sponsorTimer = null;
  }
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function carouselKey(items) {
  return items
    .map((item) => (item.type === "weather" ? "weather" : `logo:${item.src}`))
    .join("|");
}

const WEATHER_ICONS = {
  clear:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="#FFC107"/><g stroke="#FFC107" stroke-width="2" stroke-linecap="round"><path d="M12 2.4v2.1M12 19.5v2.1M2.4 12h2.1M19.5 12h2.1M5.1 5.1l1.5 1.5M17.4 17.4l1.5 1.5M5.1 18.9l1.5-1.5M17.4 6.6l1.5-1.5"/></g></svg>',
  partly:
    '<svg viewBox="0 0 24 24"><circle cx="8" cy="8.2" r="3.3" fill="#FFC107"/><g stroke="#FFC107" stroke-width="1.8" stroke-linecap="round"><path d="M8 2.8v1.5M2.8 8.2h1.5M4.3 4.5l1.1 1.1M12.3 4.5 11.2 5.6"/></g><path d="M17.3 11.4a3.9 3.9 0 0 0-7.5 1.3A3.4 3.4 0 1 0 10.2 19.2h7.1a3.4 3.4 0 0 0 0-7.8z" fill="#90A4C0" stroke="#6E829C" stroke-width="0.7"/></svg>',
  overcast:
    '<svg viewBox="0 0 24 24"><path d="M7.2 18.7h9.6A3.8 3.8 0 0 0 17.2 11a5.1 5.1 0 0 0-9.7 1.5A3.6 3.6 0 1 0 7.2 18.7z" fill="#7D93AE" stroke="#5E738C" stroke-width="0.7"/></svg>',
  fog: '<svg viewBox="0 0 24 24"><path d="M7.1 12.8h9.3A3.6 3.6 0 0 0 16.7 6.1a4.8 4.8 0 0 0-9 1.4A3.4 3.4 0 1 0 7.1 12.8z" fill="#8FA3B8" stroke="#6C8196" stroke-width="0.7"/><g stroke="#A9C0D4" stroke-width="1.9" stroke-linecap="round"><path d="M4.2 16.4h15.4M5.8 19.6h12.2"/></g></svg>',
  rain: '<svg viewBox="0 0 24 24"><path d="M7.2 14.8h9.6A3.8 3.8 0 0 0 17.2 7.2a5.1 5.1 0 0 0-9.7 1.5A3.6 3.6 0 1 0 7.2 14.8z" fill="#8FA6C4" stroke="#6A82A0" stroke-width="0.7"/><g stroke="#2F86F0" stroke-width="2.1" stroke-linecap="round"><path d="m8.4 16.8-1.2 3.2M12.2 16.8l-1.2 3.2M16 16.8l-1.2 3.2"/></g></svg>',
  snow: '<svg viewBox="0 0 24 24"><path d="M7.2 13.8h9.6A3.8 3.8 0 0 0 17.2 6.2a5.1 5.1 0 0 0-9.7 1.5A3.6 3.6 0 1 0 7.2 13.8z" fill="#9BB4CC" stroke="#6F8AA4" stroke-width="0.7"/><g fill="#5EC8FF"><circle cx="8.4" cy="17" r="1.25"/><circle cx="12.2" cy="16.2" r="1.25"/><circle cx="15.8" cy="17.2" r="1.25"/><circle cx="10.1" cy="20.2" r="1.25"/><circle cx="14.2" cy="20.4" r="1.25"/></g></svg>',
  thunder:
    '<svg viewBox="0 0 24 24"><path d="M7.2 13.2h9.6A3.8 3.8 0 0 0 17.2 5.6a5.1 5.1 0 0 0-9.7 1.5A3.6 3.6 0 1 0 7.2 13.2z" fill="#5E7188" stroke="#3E5166" stroke-width="0.7"/><path d="m11 12.8-2.6 5.4h3.2l-1.6 4.6 5.3-7.1H12.2L14.4 12.8z" fill="#FFC107"/></svg>',
};

function weatherMarkup(item) {
  const kind = WEATHER_ICONS[item.icon] ? item.icon : "overcast";
  const icon = WEATHER_ICONS[kind];
  return `<div class="weather-slide">
    <p class="weather-place">${esc(item.place)}</p>
    <div class="weather-now">
      <span class="weather-icon weather-icon--${kind}" aria-hidden="true">${icon}</span>
      <span class="weather-temp">${esc(item.temp)}°</span>
    </div>
    <p class="weather-desc">${esc(item.label)}</p>
    <p class="weather-meta">${esc(item.meta)}</p>
  </div>`;
}

function fillSlide(el, item) {
  return new Promise((resolve) => {
    if (item.type === "weather") {
      el.innerHTML = weatherMarkup(item);
      resolve();
      return;
    }
    el.innerHTML = `<img alt="">`;
    const img = el.querySelector("img");
    img.alt = item.name || "";
    img.onload = resolve;
    img.onerror = resolve;
    img.src = item.src;
    if (img.complete) resolve();
  });
}

function paintSponsor(index) {
  const stage = $("sponsor-stage");
  const box = $("sponsors");
  if (!stage || !box || !sponsorItems.length) return;
  const item = sponsorItems[index % sponsorItems.length];
  if (!stage.querySelector(".sponsor-slide")) {
    stage.innerHTML = `<div class="sponsor-slide"></div><div class="sponsor-slide"></div>`;
  }
  const slides = [...stage.querySelectorAll(".sponsor-slide")];
  const current = slides.find((el) => el.classList.contains("is-on"));
  const incoming = slides.find((el) => el !== current) || slides[0];
  fillSlide(incoming, item).then(() => {
    incoming.classList.add("is-on");
    if (current && current !== incoming) current.classList.remove("is-on");
  });
}

function startSponsorRotator() {
  stopSponsorRotator();
  const box = $("sponsors");
  const stage = $("sponsor-stage");
  if (!box || !stage) return;
  if (!sponsorItems.length) {
    box.classList.add("is-empty");
    stage.innerHTML = "";
    return;
  }
  box.classList.remove("is-empty");
  sponsorIndex = 0;
  paintSponsor(0);
  if (sponsorItems.length < 2) return;
  sponsorTimer = setInterval(() => {
    sponsorIndex = (sponsorIndex + 1) % sponsorItems.length;
    paintSponsor(sponsorIndex);
  }, sponsorHoldMs);
}

async function refreshSponsors() {
  try {
    const response = await fetch("/api/sponsors");
    if (!response.ok) return;
    const data = await response.json();
    const items = Array.isArray(data) ? data : data.items || [];
    const holdMs = Number(data.holdMs) || 8000;
    const sameCarousel =
      carouselKey(items) === carouselKey(sponsorItems) && holdMs === sponsorHoldMs;
    if (sameCarousel) {
      sponsorItems = items;
      if (items[sponsorIndex % items.length]?.type === "weather") paintSponsor(sponsorIndex);
      return;
    }
    sponsorItems = items;
    sponsorHoldMs = holdMs;
    startSponsorRotator();
  } catch {
    /* behold siste kjente slides */
  }
}

refreshSponsors();
setInterval(refreshSponsors, SPONSOR_POLL_MS);
