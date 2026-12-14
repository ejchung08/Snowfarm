// Snowfall for a registered location.
//  US locations — National Weather Service:
//    today and the next 4 days: NWS gridpoint forecast (api.weather.gov, snowfallAmount)
//    the 13 days before today:  NWS/NOAA cooperative station reports via ACIS (data.rcc-acis.org)
//  Elsewhere (no NWS coverage) — Open-Meteo forecast and history.
// All free, no API key, and callable straight from the browser.
const LABEL = { snow: 'Snow', 'heavy-snow': 'Heavy snow', rain: 'Rain', cloudy: 'Cloudy', sunny: 'Clear' };
export const SOURCE = {
  nws: 'Snowfall from the National Weather Service (NWS): forecast for today and the next 4 days, station reports for earlier days.',
  'open-meteo': 'Snowfall from Open-Meteo for the registered location (outside NWS coverage).',
};
const PAST = 13, AHEAD = 5, HOUR = 3600000, DAY = 24 * HOUR;
const cache = new Map(); // per page load

export function snowWeather(lat, lng) {
  if (lat == null || lng == null) return Promise.resolve(null);
  const key = `${(+lat).toFixed(3)},${(+lng).toFixed(3)}`;
  if (!cache.has(key)) {
    cache.set(key, nws(+lat, +lng)
      .catch(() => openMeteo(+lat, +lng))
      .catch(() => { cache.delete(key); return null; }));
  }
  return cache.get(key);
}

// ---------- NWS ----------
// api.weather.gov returns the odd 500/503 under load; retry a couple of times before giving up
async function getJSON(url, init, tries = 3) {
  for (let i = 1; ; i++) {
    const r = await fetch(url, init).catch(e => { if (i >= tries) throw e; });
    if (r?.ok) return r.json();
    if (i >= tries || (r && r.status < 500)) throw new Error(`${new URL(url).host} ${r?.status ?? 'network error'}`);
    await new Promise(res => setTimeout(res, 400 * i));
  }
}

// "PT6H", "P1DT12H" → milliseconds
const dur = (s) => { const m = s.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/); return ((+m[1] || 0) * 24 + (+m[2] || 0) + (+m[3] || 0) / 60) * HOUR; };

// Spreads each "start/duration" value over the hours it covers, keyed by local date.
function byDay(series, dayOf, combine) {
  const out = {};
  for (const { validTime, value } of series?.values || []) {
    if (value == null) continue;
    const [start, len] = validTime.split('/'), t0 = Date.parse(start), n = Math.max(1, Math.round(dur(len) / HOUR));
    for (let h = 0; h < n; h++) { const d = dayOf(t0 + h * HOUR); out[d] = combine(out[d], value, n); }
  }
  return out;
}
const sum = (a = 0, v, n) => a + v / n, max = (a = -Infinity, v) => Math.max(a, v);
const avg = (a = { s: 0, n: 0 }, v) => ({ s: a.s + v, n: a.n + 1 });

async function nws(lat, lng) {
  const pt = await getJSON(`https://api.weather.gov/points/${lat.toFixed(4)},${lng.toFixed(4)}`);
  const tz = pt.properties.timeZone;
  const dayOf = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t);
  const today = dayOf(Date.now());
  const dates = Array.from({ length: PAST + AHEAD }, (_, i) => dayOf(Date.now() + (i - PAST) * DAY));

  const [grid, past] = await Promise.all([
    getJSON(pt.properties.forecastGridData).then(g => g.properties),
    acis(lat, lng, dates[0], dates[PAST - 1]).catch(() => ({})),
  ]);
  const snow = byDay(grid.snowfallAmount, dayOf, sum);            // mm
  const rain = byDay(grid.quantitativePrecipitation, dayOf, sum); // mm
  const hi = byDay(grid.maxTemperature, dayOf, max), lo = byDay(grid.minTemperature, (t) => dayOf(t + 6 * HOUR), (a = Infinity, v) => Math.min(a, v));
  const pop = byDay(grid.probabilityOfPrecipitation, dayOf, max), sky = byDay(grid.skyCover, dayOf, avg);

  const days = dates.slice(PAST).map(date => {
    const snowCm = Math.round((snow[date] || 0) / 10 * 10) / 10;
    const cond = snowCm >= 5 ? 'heavy-snow' : snowCm > 0 ? 'snow' : (rain[date] || 0) >= 0.5 ? 'rain'
      : sky[date] && sky[date].s / sky[date].n < 35 ? 'sunny' : 'cloudy';
    return { date, snowCm, highC: hi[date] != null ? Math.round(hi[date]) : null, lowC: lo[date] != null ? Math.round(lo[date]) : null,
      precipProb: pop[date] != null ? Math.round(pop[date]) : 0, condition: cond, conditionLabel: LABEL[cond] };
  });
  const snowByDate = { ...past };
  for (const d of days) snowByDate[d.date] = d.snowCm;
  return { source: 'nws', tz, today, snowByDate, days, updatedAt: new Date().toISOString() };
}

// Daily snowfall reported by NWS cooperative observers near the location (inches → cm).
// For each day, the closest station that reported wins.
async function acis(lat, lng, sdate, edate) {
  const r = 0.25, bbox = [lng - r, lat - r, lng + r, lat + r].map(n => n.toFixed(3)).join(',');
  const res = await getJSON('https://data.rcc-acis.org/MultiStnData', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bbox, sdate, edate, elems: [{ name: 'snow' }], meta: ['ll'] }),
  });
  const stations = (res.data || []).filter(s => s.meta?.ll)
    .map(s => ({ d: (s.meta.ll[0] - lng) ** 2 + (s.meta.ll[1] - lat) ** 2, vals: s.data.map(x => x[0]) }))
    .sort((a, b) => a.d - b.d);
  const out = {}, start = Date.parse(sdate + 'T12:00:00Z');
  const n = Math.round((Date.parse(edate + 'T12:00:00Z') - start) / DAY) + 1;
  for (let i = 0; i < n; i++) {
    const date = new Date(start + i * DAY).toISOString().slice(0, 10);
    for (const s of stations) {
      const v = s.vals[i];
      if (v == null || v === 'M' || v === 'S' || v === '') continue;
      out[date] = v === 'T' ? 0 : Math.round(parseFloat(v) * 2.54 * 10) / 10;
      break;
    }
  }
  return out;
}

// ---------- Open-Meteo (outside the US) ----------
const CODES = { snow: [71, 73, 77, 85], 'heavy-snow': [75, 86], rain: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99], sunny: [0, 1] };
const condition = (code) => Object.keys(CODES).find(k => CODES[k].includes(code)) || 'cloudy';

async function openMeteo(lat, lng) {
  const { daily: d, timezone: tz } = await getJSON('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
    latitude: lat, longitude: lng, timezone: 'auto', past_days: PAST, forecast_days: AHEAD,
    daily: 'snowfall_sum,temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
  }));
  const rows = d.time.map((date, i) => {
    const c = condition(d.weather_code[i]);
    return { date, snowCm: d.snowfall_sum[i] ?? 0, highC: Math.round(d.temperature_2m_max[i]), lowC: Math.round(d.temperature_2m_min[i]),
      precipProb: d.precipitation_probability_max[i] ?? 0, condition: c, conditionLabel: LABEL[c] };
  });
  const days = rows.slice(rows.length - AHEAD);
  return { source: 'open-meteo', tz, today: days[0].date, snowByDate: Object.fromEntries(rows.map(x => [x.date, x.snowCm])), days, updatedAt: new Date().toISOString() };
}

// Turns a typed place ("Hartford, CT", "Pyeongchang, Gangwon") into coordinates
// with Open-Meteo's geocoder. Parts after the first comma narrow the match by
// state/province or country; US state abbreviations are expanded.
const US = { AL:'Alabama', AK:'Alaska', AZ:'Arizona', AR:'Arkansas', CA:'California', CO:'Colorado', CT:'Connecticut', DE:'Delaware',
  DC:'District of Columbia', FL:'Florida', GA:'Georgia', HI:'Hawaii', ID:'Idaho', IL:'Illinois', IN:'Indiana', IA:'Iowa', KS:'Kansas',
  KY:'Kentucky', LA:'Louisiana', ME:'Maine', MD:'Maryland', MA:'Massachusetts', MI:'Michigan', MN:'Minnesota', MS:'Mississippi',
  MO:'Missouri', MT:'Montana', NE:'Nebraska', NV:'Nevada', NH:'New Hampshire', NJ:'New Jersey', NM:'New Mexico', NY:'New York',
  NC:'North Carolina', ND:'North Dakota', OH:'Ohio', OK:'Oklahoma', OR:'Oregon', PA:'Pennsylvania', RI:'Rhode Island', SC:'South Carolina',
  SD:'South Dakota', TN:'Tennessee', TX:'Texas', UT:'Utah', VT:'Vermont', VA:'Virginia', WA:'Washington', WV:'West Virginia',
  WI:'Wisconsin', WY:'Wyoming' };
const COUNTRY = { usa: 'us', 'united states': 'us', korea: 'kr', 'south korea': 'kr' };

export async function findPlace(text) {
  const [name, ...hints] = text.split(',').map(s => s.trim()).filter(Boolean);
  if (!name) return null;
  const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name, count: 20, language: 'en', format: 'json' }));
  if (!r.ok) throw new Error('Couldn’t look up that location. Try again in a moment.');
  const { results = [] } = await r.json();
  const fits = (p, hint) => {
    const h = (US[hint.toUpperCase()] || hint).toLowerCase();
    const cc = COUNTRY[h] || (h.length === 2 ? h : null);
    return (cc && p.country_code?.toLowerCase() === cc)
      || [p.admin1, p.admin2, p.country].some(x => x && x.toLowerCase().includes(h));
  };
  const p = results.find(p => hints.every(h => fits(p, h)));
  return p ? { lat: +p.latitude.toFixed(4), lng: +p.longitude.toFixed(4) } : null;
}
