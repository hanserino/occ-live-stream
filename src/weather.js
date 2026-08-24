const CHAMONIX = { latitude: 45.9236, longitude: 6.8694 };
const CACHE_MS = 5 * 60 * 1000;
const FETCH_MS = 4000;

let cache = { at: 0, item: null };

function weatherLabel(code) {
  if (code === 0) return "Klart";
  if (code === 1) return "Lettskyet";
  if (code === 2) return "Delvis skyet";
  if (code === 3) return "Overskyet";
  if (code === 45 || code === 48) return "Tåke";
  if (code === 51 || code === 53 || code === 55) return "Yr";
  if (code === 56 || code === 57) return "Underkjølt yr";
  if (code === 61 || code === 63) return "Regn";
  if (code === 65) return "Kraftig regn";
  if (code === 66 || code === 67) return "Underkjølt regn";
  if (code === 71 || code === 73) return "Snø";
  if (code === 75) return "Kraftig snø";
  if (code === 77) return "Kornsnø";
  if (code === 80) return "Regnbyger";
  if (code === 81 || code === 82) return "Kraftige byger";
  if (code === 85 || code === 86) return "Snøbyger";
  if (code === 95) return "Torden";
  if (code === 96 || code === 99) return "Tordenbyger";
  return "Chamonix";
}

function weatherIcon(code) {
  if (code === 0 || code === 1) return "clear";
  if (code === 2) return "partly";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) {
    return "snow";
  }
  if (code === 95 || code === 96 || code === 99) return "thunder";
  if (code >= 51) return "rain";
  return "overcast";
}

function windLabel(ms) {
  const n = Math.round(Number(ms) || 0);
  if (n < 1) return "Vindstille";
  return `${n} m/s`;
}

function hourLabel(iso) {
  const hour = String(iso || "").slice(11, 13);
  if (!hour) return "";
  return `kl. ${Number(hour)}`;
}

function outlook(hourly) {
  const temps = (hourly?.temperature_2m || []).filter((n) => Number.isFinite(n));
  const lo = temps.length ? Math.round(Math.min(...temps)) : null;
  const hi = temps.length ? Math.round(Math.max(...temps)) : null;
  const range = lo == null || hi == null ? "" : lo === hi ? `${lo}°` : `${lo}–${hi}°`;
  const probs = hourly?.precipitation_probability || [];
  const times = hourly?.time || [];
  const rainAt = probs.findIndex((p) => Number(p) >= 40);
  if (rainAt >= 0 && times[rainAt]) {
    const when = hourLabel(times[rainAt]);
    return [range, when ? `regn ${when}` : "regn"].filter(Boolean).join(" · ");
  }
  return range ? `${range} i dag` : "";
}

function toItem(payload) {
  const current = payload?.current || {};
  const code = Number(current.weather_code);
  const temp = Math.round(Number(current.temperature_2m));
  if (!Number.isFinite(temp)) return null;
  const wind = windLabel(current.wind_speed_10m);
  const next = outlook(payload.hourly);
  return {
    type: "weather",
    place: "Chamonix",
    temp,
    label: weatherLabel(code),
    icon: weatherIcon(code),
    meta: [wind, next].filter(Boolean).join(" · "),
  };
}

async function fetchWeather() {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(CHAMONIX.latitude));
  url.searchParams.set("longitude", String(CHAMONIX.longitude));
  url.searchParams.set(
    "current",
    "temperature_2m,weather_code,wind_speed_10m,precipitation",
  );
  url.searchParams.set("hourly", "temperature_2m,precipitation_probability,weather_code");
  url.searchParams.set("forecast_hours", "12");
  url.searchParams.set("timezone", "Europe/Paris");
  url.searchParams.set("wind_speed_unit", "ms");

  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_MS) });
  if (!response.ok) throw new Error(`Vær-API ${response.status}`);
  const item = toItem(await response.json());
  if (!item) throw new Error("Ugyldig værmelding");
  return item;
}

export async function getChamonixWeather() {
  if (cache.item && Date.now() - cache.at < CACHE_MS) return cache.item;
  try {
    const item = await fetchWeather();
    cache = { at: Date.now(), item };
    return item;
  } catch (error) {
    console.error("Vær-feil", error.message);
    return cache.item;
  }
}
