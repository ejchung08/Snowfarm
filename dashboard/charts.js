// Small hand-rolled SVG charts. Colors come from CSS variables (--snow, --runs).
const md = (date) => { const [, m, d] = date.split('-'); return `${+m}/${+d}`; };
const niceMax = (v) => { for (const s of [1, 2, 4, 6, 8, 10, 12, 16, 20, 30, 40, 50, 60, 80, 100]) if (v <= s) return s; return Math.ceil(v / 100) * 100; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, digits) => v == null ? '—' : digits ? v.toFixed(digits) : String(v);

// column path: 4px rounded data end, square at the baseline
function col(x0, w, y, base) {
  const r = Math.min(4, base - y, w / 2), x1 = x0 + w;
  return `M${x0},${base}V${y + r}Q${x0},${y} ${x0 + r},${y}H${x1 - r}Q${x1},${y} ${x1},${y + r}V${base}Z`;
}

// Two column charts on one shared day axis (small multiples, never a dual axis).
export function pairedColumns(el, data, { snowTitle = 'Snowfall (cm)', runsTitle = 'Clearing runs' } = {}) {
  if (!el?.isConnected) return;
  const W = el.clientWidth; if (!W) return;
  const padL = 30, padR = 4, H = 120, top = 8, bottom = 6, plot = H - top - bottom;
  const n = data.length, band = (W - padL - padR) / n, bw = Math.min(22, band * 0.56);
  const x = (i) => padL + band * i + (band - bw) / 2;
  const panel = (key, color, title, digits) => {
    const max = niceMax(Math.max(0.1, ...data.map(d => d[key] || 0)));
    const ticks = [0, max / 2, max];
    const grid = ticks.map(t => { const y = H - bottom - (t / max) * plot; return `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="var(--grid)"/><text x="${padL - 8}" y="${y + 3.5}" text-anchor="end">${+t.toFixed(1)}</text>`; }).join('');
    const bars = data.map((d, i) => d[key] > 0 ? col(x(i), bw, H - bottom - Math.max(2, (d[key] / max) * plot), H - bottom) : '').join('');
    const gaps = data.map((d, i) => d[key] == null ? `<line x1="${x(i)}" x2="${x(i) + bw}" y1="${H - bottom - 1}" y2="${H - bottom - 1}" stroke="var(--ink-4)" stroke-dasharray="2 2"/>` : '').join('');
    return `<div class="panel"><div class="ptitle">${title}</div><svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title} by day"><rect class="hl" y="0" height="${H}" width="${band}" rx="6" fill="var(--hover)" opacity="0"/>${grid}<path d="${bars}" fill="${color}"/>${gaps}</svg></div>`;
  };
  const labels = data.map((d, i) => (i === n - 1 ? 'Today' : (n - 1 - i) % 3 === 0 ? md(d.date) : ''))
    .map((t, i) => t ? `<text x="${padL + band * i + band / 2}" y="12" text-anchor="middle">${t}</text>` : '').join('');

  el.innerHTML = panel('snowCm', 'var(--snow)', snowTitle, 1) + panel('runs', 'var(--runs)', runsTitle, 0)
    + `<svg height="16" viewBox="0 0 ${W} 16" aria-hidden="true">${labels}</svg><div class="tip" role="tooltip"></div>`;

  const tip = el.querySelector('.tip'), hls = el.querySelectorAll('.hl');
  const hide = () => { tip.classList.remove('on'); hls.forEach(h => h.setAttribute('opacity', 0)); };
  el.onpointermove = (e) => {
    const r = el.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - padL) / band);
    if (i < 0 || i >= n) return hide();
    const d = data[i];
    hls.forEach(h => { h.setAttribute('x', padL + band * i); h.setAttribute('opacity', 1); });
    tip.innerHTML = `<div class="d">${i === n - 1 ? 'Today' : md(d.date)}</div>
      <div><i style="background:var(--snow)"></i>${snowTitle.replace(' (cm)', '')} ${d.snowCm == null ? 'no data' : fmt(d.snowCm, 1) + ' cm'}</div>
      <div><i style="background:var(--runs)"></i>${d.runs == null ? 'No runs recorded' : `${d.runs} clearing run${d.runs === 1 ? '' : 's'}`}</div>`;
    tip.style.left = Math.min(Math.max(padL + band * i + band / 2, 90), W - 90) + 'px';
    tip.style.top = Math.max(60, e.clientY - r.top - 14) + 'px';
    tip.classList.add('on');
  };
  el.onpointerleave = hide;
}

// Horizontal bars, one series, value at the tip.
export function hBars(el, rows, { unit = '', color = 'var(--runs)' } = {}) {
  if (!el?.isConnected) return;
  const W = el.clientWidth; if (!W) return;
  const labelW = Math.min(170, W * 0.4), valW = 44, rowH = 34, bh = 14;
  const maxChars = Math.floor((labelW - 10) / 6.6);
  const clip = (t) => t.length > maxChars ? t.slice(0, maxChars - 1).trimEnd() + '…' : t;
  const max = niceMax(Math.max(1, ...rows.map(r => r.value)));
  const plot = W - labelW - valW;
  const H = rows.length * rowH;
  const body = rows.map((r, i) => {
    const y = i * rowH + (rowH - bh) / 2, w = Math.max(r.value > 0 ? 3 : 0, (r.value / max) * plot);
    const x0 = labelW, x1 = x0 + w, rr = Math.min(4, w / 2);
    const path = w ? `M${x0},${y}H${x1 - rr}Q${x1},${y} ${x1},${y + rr}V${y + bh - rr}Q${x1},${y + bh} ${x1 - rr},${y + bh}H${x0}Z` : '';
    return `<g class="hrow" data-i="${i}"><rect x="0" y="${i * rowH}" width="${W}" height="${rowH}" fill="transparent"/>
      <text class="lbl" x="0" y="${y + bh / 2 + 4}">${esc(clip(r.label))}<title>${esc(r.label)}</title></text>
      <rect x="${x0}" y="${y}" width="${plot}" height="${bh}" rx="4" fill="var(--track)"/>
      <path d="${path}" fill="${color}"/>
      <text class="val" x="${x1 + 8}" y="${y + bh / 2 + 4}">${r.value}${unit}</text></g>`;
  }).join('');
  el.innerHTML = `<svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${body}</svg>`;
}

// Single-series sparkline for cards: 2px line over a 10% wash, end dot.
export function sparkline(values, { w = 120, h = 36, color = 'var(--snow)' } = {}) {
  const v = values.map(x => x ?? 0), max = Math.max(1, ...v), n = v.length;
  const pt = (x, i) => [(i / (n - 1)) * (w - 6) + 3, h - 4 - (x / max) * (h - 10)];
  const pts = v.map(pt);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const [ex, ey] = pts.at(-1);
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <path d="${line}L${ex},${h}L3,${h}Z" fill="${color}" opacity=".1"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${ex}" cy="${ey}" r="4" fill="${color}" stroke="var(--surface)" stroke-width="2"/></svg>`;
}
