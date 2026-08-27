import { readdir, stat } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { buildOverlayState } from "./overlay-state.js";
import { getChamonixWeather } from "./weather.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_YEAR = Number(process.env.YEAR) || 2026;
const DEFAULT_RACE = process.env.RACE || "occ";

const app = express();
app.disable("x-powered-by");

app.get("/media", (_req, res) => {
  res.sendFile(join(ROOT, "public/overlay.html"));
});

app.use(express.static(join(ROOT, "public")));

function parseOptions(query) {
  const year = Number(query.year) || DEFAULT_YEAR;
  const raceId = String(query.race || DEFAULT_RACE).toLowerCase();
  return { year, raceId };
}

const SPONSOR_HOLD_MS = Number(process.env.SPONSOR_HOLD_MS) || 8000;

function sponsorName(file) {
  const stem = file.replace(/\.[^.]+$/, "");
  const stripped = stem.replace(/^\d+[._\-\s]+/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  const label = stripped || `Sponsor ${stem}`;
  return label.replace(/\b\w/g, (char) => char.toUpperCase());
}

async function listSponsors() {
  const dir = join(ROOT, "public/sponsors");
  try {
    const files = (await readdir(dir))
      .filter((file) => !file.startsWith(".") && extname(file).toLowerCase() === ".png")
      .sort((a, b) => a.localeCompare(b, "nb", { numeric: true }));
    const items = [];
    for (const file of files) {
      const info = await stat(join(dir, file));
      if (!info.isFile()) continue;
      items.push({
        type: "logo",
        name: sponsorName(file),
        src: `/sponsors/${encodeURIComponent(file)}?v=${Math.trunc(info.mtimeMs)}`,
      });
    }
    return items;
  } catch {
    return [];
  }
}

app.get("/api/sponsors", async (_req, res) => {
  const [logos, weather] = await Promise.all([listSponsors(), getChamonixWeather()]);
  const items = weather ? [weather, ...logos] : logos;
  res.set("Cache-Control", "no-store");
  res.json({ holdMs: SPONSOR_HOLD_MS, items });
});

app.get("/api/overlay", async (req, res) => {
  try {
    const state = await buildOverlayState(parseOptions(req.query));
    res.set("Cache-Control", "no-store");
    res.json(state);
  } catch (error) {
    console.error(error);
    res.status(502).json({ error: "Kunne ikke hente UTMB-data", detail: error.message });
  }
});

const TILE_SOURCES = {
  imagery: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile",
  hillshade: "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile",
  places: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile",
};

app.get("/tiles/:layer/:z/:y/:x", async (req, res) => {
  const base = TILE_SOURCES[req.params.layer];
  const { z, y, x } = req.params;
  if (!base || !/^\d+$/.test(z) || !/^\d+$/.test(y) || !/^\d+$/.test(x)) {
    res.status(404).end();
    return;
  }
  try {
    const upstream = await fetch(`${base}/${z}/${y}/${x}`);
    if (!upstream.ok) {
      res.status(upstream.status).end();
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.set("Cache-Control", "public, max-age=86400");
    res.type(upstream.headers.get("content-type") || "image/jpeg");
    res.send(buf);
  } catch (error) {
    console.error("Tile-feil", error.message);
    res.status(502).end();
  }
});

app.get(["/overlay", "/preview", "/nordics", "/kart", "/worst-case", "/worstcase"], (_req, res) => {
  res.sendFile(join(ROOT, "public/overlay.html"));
});

app.get("/gjester", (_req, res) => {
  res.sendFile(join(ROOT, "public/gjester.html"));
});

app.listen(PORT, () => {
  console.log(`OCC overlay klar på http://localhost:${PORT}`);
  console.log(`OBS Scene 1:          http://localhost:${PORT}/overlay`);
  console.log(`OBS Scene 2 Nordics:  http://localhost:${PORT}/nordics`);
  console.log(`Kart-modul:           http://localhost:${PORT}/kart`);
  console.log(`Worst case:           http://localhost:${PORT}/worst-case`);
  console.log(`Media-scene:          http://localhost:${PORT}/media`);
  console.log(`PTL-test:            http://localhost:${PORT}/overlay?race=ptl`);
  console.log(`PTL Nordics:         http://localhost:${PORT}/nordics?race=ptl`);
});
