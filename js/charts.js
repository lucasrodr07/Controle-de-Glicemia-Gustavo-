/* Gráficos SVG próprios, sem biblioteca e sem DOM (testáveis em Node).
   Inclui:
   - tirRingSVG: anel arquitetônico proporcional de Tempo no Alvo (Home)
   - lineChart: curva interativa (mini-curva 3h/dia com tags de evento,
     tendência, dia modal com envelope min–max e tema papel suíço A4) */
import { esc } from "./utils.js";
import { statusOf } from "./metrics.js";

let uid = 0;

/* ---------- Anel Tempo no Alvo (224x224, traço cirúrgico + marcas de bússola) ---------- */
function tirRingSVG(st, opts={}){
  const size = opts.size || 236;
  const cx = size / 2, cy = size / 2;
  const r = size / 2 - 14;
  const C = 2 * Math.PI * r;

  /* 12 micro-marcas calibradas ao redor do anel */
  let ticks = "";
  for(let i = 0; i < 24; i++){
    const ang = (i / 24) * Math.PI * 2 - Math.PI / 2;
    const major = i % 6 === 0;
    const r1 = r + (major ? 4.5 : 5);
    const r2 = r + (major ? 10 : 7.5);
    ticks += `<line x1="${(cx + Math.cos(ang)*r1).toFixed(1)}" y1="${(cy + Math.sin(ang)*r1).toFixed(1)}" x2="${(cx + Math.cos(ang)*r2).toFixed(1)}" y2="${(cy + Math.sin(ang)*r2).toFixed(1)}" stroke="${major ? "rgba(245,244,240,0.28)" : "rgba(245,244,240,0.10)"}" stroke-width="1"/>`;
  }

  let arcs = "";
  if(st){
    const parts = [
      { pct: st.tir, color: "#18C97E" },
      { pct: st.high, color: "#F2A81D" },
      { pct: st.veryHigh, color: "#FF4D00" },
      { pct: st.veryLow + st.low, color: "#FF3326" }
    ].filter(p => p.pct > 0);
    const gap = parts.length > 1 ? 4 : 0;
    let offset = 0;
    for(const p of parts){
      const len = Math.max(0, (p.pct / 100) * C - gap);
      arcs += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${p.color}" stroke-width="3" stroke-linecap="butt" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" class="ring-arc"/>`;
      offset += (p.pct / 100) * C;
    }
  }

  return `<svg class="tir-ring-svg" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2.5"/>
    ${ticks}
    ${arcs}
  </svg>`;
}

/* ---------- Curvas SVG (Mini-curva 3h/dia, Tendência, Dia Modal, Relatório A4) ---------- */
function lineChart(points, opts={}){
  const isPrint = opts.theme === "print";
  const isCompact = !!opts.compact;
  const W = opts.width || 640;
  const H = opts.height || (isPrint ? 205 : isCompact ? 196 : 276);
  const P = { l: isCompact ? 38 : 44, r: 16, t: isCompact ? 26 : 20, b: isCompact ? 28 : 34 };

  if(points.length < 2){
    if(isPrint) return "";
    return `<div class="empty"><b>Poucos registros ainda</b>${esc(opts.emptyText || "Com mais leituras neste período, a curva aparece aqui.")}</div>`;
  }

  const id = `ch-${++uid}`;
  const xs = points.map(p => p.x);
  const ys = points.flatMap(p => [p.y, p.min ?? p.y, p.max ?? p.y]);
  let x0 = opts.xMin ?? Math.min(...xs);
  let x1 = opts.xMax ?? Math.max(...xs);
  if(x0 === x1){ x0 -= 1; x1 += 1; }

  const y0 = Math.min(40, Math.floor(Math.min(...ys) / 10) * 10);
  const y1 = Math.max(260, Math.ceil(Math.max(...ys) / 20) * 20);

  const plotW = W - P.l - P.r;
  const plotH = H - P.t - P.b;
  const X = v => P.l + (v - x0) / (x1 - x0) * plotW;
  const Y = v => P.t + (1 - (v - y0) / (y1 - y0)) * plotH;

  const palette = isPrint ? {
    zoneFill: "rgba(24,201,126,0.12)",
    zoneStroke: "#0B8754",
    grid: "#D4D4D8",
    gridZero: "#A1A1AA",
    text: "#3F3F46",
    line: "#111113",
    areaTop: "rgba(17,17,19,0.09)",
    areaBot: "rgba(17,17,19,0.0)",
    envFill: "rgba(17,17,19,0.08)",
    envStroke: "rgba(17,17,19,0.22)",
    dotStroke: "#FAFAF8",
    avgLine: "#D94000",
    pillBg: "#FAFAF8",
    tagBg: "#FFFFFF",
    tagText: "#18181B"
  } : {
    zoneFill: "rgba(24,201,126,0.075)",
    zoneStroke: "rgba(24,201,126,0.48)",
    grid: "rgba(255,255,255,0.07)",
    gridZero: "rgba(255,255,255,0.16)",
    text: "#92929D",
    line: "#F5F4F0",
    areaTop: "rgba(245,244,240,0.095)",
    areaBot: "rgba(245,244,240,0.0)",
    envFill: "rgba(245,244,240,0.07)",
    envStroke: "rgba(245,244,240,0.18)",
    dotStroke: "#060608",
    avgLine: "rgba(255,77,0,0.72)",
    pillBg: "#0B0B0D",
    tagBg: "#141418",
    tagText: "#D4D4DC"
  };

  /* Faixa alvo 70–180 com retículos */
  const y180 = Y(180), y70 = Y(70);
  const band = `
    <rect x="${P.l}" y="${y180.toFixed(1)}" width="${plotW}" height="${Math.max(0, y70 - y180).toFixed(1)}" fill="${palette.zoneFill}"/>
    <line x1="${P.l}" x2="${W-P.r}" y1="${y180.toFixed(1)}" y2="${y180.toFixed(1)}" stroke="${palette.zoneStroke}" stroke-width="1" stroke-dasharray="2 4"/>
    <line x1="${P.l}" x2="${W-P.r}" y1="${y70.toFixed(1)}" y2="${y70.toFixed(1)}" stroke="${palette.zoneStroke}" stroke-width="1" stroke-dasharray="2 4"/>
    <path d="M${P.l},${(y180+7).toFixed(1)}V${y180.toFixed(1)}H${P.l+7} M${W-P.r-7},${y180.toFixed(1)}H${W-P.r}V${(y180+7).toFixed(1)} M${P.l},${(y70-7).toFixed(1)}V${y70.toFixed(1)}H${P.l+7} M${W-P.r-7},${y70.toFixed(1)}H${W-P.r}V${(y70-7).toFixed(1)}" fill="none" stroke="${palette.zoneStroke}" stroke-width="1.3"/>
  `;

  /* Grade horizontal com contraste alto */
  const gridVals = isCompact ? [70, 180, 250] : [70, 125, 180, 250];
  const axisFont = isPrint ? 11.5 : 11;
  const grid = gridVals.filter(v => v >= y0 && v <= y1).map(v => {
    const yy = Y(v).toFixed(1);
    const isTarget = v === 70 || v === 180;
    return `
      ${isTarget ? "" : `<line x1="${P.l}" x2="${W-P.r}" y1="${yy}" y2="${yy}" stroke="${palette.grid}" stroke-width="1"/>`}
      <text x="${P.l-8}" y="${(Number(yy)+3.8).toFixed(1)}" fill="${isTarget ? palette.zoneStroke : palette.text}" font-family="'IBM Plex Mono', monospace" font-size="${axisFont}" font-weight="${isTarget?600:500}" text-anchor="end">${v}</text>
    `;
  }).join("");

  const axisX = `<line x1="${P.l}" x2="${W-P.r}" y1="${(H-P.b).toFixed(1)}" y2="${(H-P.b).toFixed(1)}" stroke="${palette.gridZero}" stroke-width="1"/>`;

  /* Linha de média com pílula limpa para nunca colidir com a curva */
  let avgMarkup = "";
  if(Number.isFinite(opts.avg) && opts.avg > y0 && opts.avg < y1){
    const ya = Y(opts.avg);
    const label = `MÉD ${Math.round(opts.avg)}`;
    avgMarkup = `
      <line x1="${P.l}" x2="${W-P.r}" y1="${ya.toFixed(1)}" y2="${ya.toFixed(1)}" stroke="${palette.avgLine}" stroke-width="1" stroke-dasharray="5 4"/>
      <rect x="${(P.l + 4).toFixed(1)}" y="${(ya - 15).toFixed(1)}" width="54" height="14" rx="2" fill="${palette.pillBg}" opacity="0.92"/>
      <text x="${(P.l + 8).toFixed(1)}" y="${(ya - 5).toFixed(1)}" fill="${palette.avgLine}" font-family="'IBM Plex Mono', monospace" font-size="9.5" font-weight="600">${label}</text>
    `;
  }

  /* Envelope min–max para Dia Modal */
  let envMarkup = "";
  if(opts.envelope){
    const upper = points.map(p => `${X(p.x).toFixed(1)},${Y(p.max ?? p.y).toFixed(1)}`);
    const lower = [...points].reverse().map(p => `${X(p.x).toFixed(1)},${Y(p.min ?? p.y).toFixed(1)}`);
    envMarkup = `<polygon points="${upper.concat(lower).join(" ")}" fill="${palette.envFill}" stroke="${palette.envStroke}" stroke-width="1" stroke-linejoin="round"/>`;
  }

  const coords = points.map(p => ({ px: X(p.x), py: Y(p.y), p }));
  const linePath = coords.map((c, i) => `${i?"L":"M"}${c.px.toFixed(1)},${c.py.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${coords[coords.length-1].px.toFixed(1)},${(H-P.b).toFixed(1)} L${coords[0].px.toFixed(1)},${(H-P.b).toFixed(1)} Z`;

  const dense = points.length > 48;
  const rDot = dense ? 2.6 : (isPrint ? 3.4 : 4);
  const dots = coords.map((c, i) => {
    const hex = statusOf(c.p.y).hex;
    return `<circle cx="${c.px.toFixed(1)}" cy="${c.py.toFixed(1)}" r="${rDot}" fill="${hex}" stroke="${palette.dotStroke}" stroke-width="${dense?1:1.6}" data-idx="${i}"/>`;
  }).join("");

  /* Tags de evento diretamente sobre a mini-curva (carboidrato, insulina, hipo) */
  let tagsMarkup = "";
  if(opts.showTags && !isPrint){
    let lastTagX = -999;
    for(const c of coords){
      const tag = c.p.tag;
      if(!tag) continue;
      if(c.px - lastTagX < 62) continue;
      lastTagX = c.px;
      const wTag = Math.max(36, tag.length * 6.5 + 10);
      const tx = Math.max(P.l + wTag/2, Math.min(W - P.r - wTag/2, c.px));
      const above = c.py > P.t + 26;
      const ty = above ? c.py - 17 : c.py + 19;
      const strokeC = c.p.tagColor || "rgba(255,255,255,0.22)";
      tagsMarkup += `
        <line x1="${c.px.toFixed(1)}" y1="${(above ? c.py - 5 : c.py + 5).toFixed(1)}" x2="${c.px.toFixed(1)}" y2="${(above ? ty + 6 : ty - 8).toFixed(1)}" stroke="${strokeC}" stroke-width="1"/>
        <rect x="${(tx - wTag/2).toFixed(1)}" y="${(ty - 9).toFixed(1)}" width="${wTag.toFixed(1)}" height="15" rx="3" fill="${palette.tagBg}" stroke="${strokeC}" stroke-width="1"/>
        <text x="${tx.toFixed(1)}" y="${(ty + 1.5).toFixed(1)}" fill="${palette.tagText}" font-family="'IBM Plex Mono', monospace" font-size="9" font-weight="500" text-anchor="middle">${esc(tag)}</text>
      `;
    }
  }

  const ticks = (opts.ticks || []).map(t => {
    const tx = X(t.x).toFixed(1);
    return `
      <line x1="${tx}" x2="${tx}" y1="${H-P.b}" y2="${H-P.b+4}" stroke="${palette.gridZero}" stroke-width="1"/>
      <text x="${tx}" y="${H-8}" fill="${palette.text}" font-family="'IBM Plex Mono', monospace" font-size="${axisFont}" font-weight="500" text-anchor="middle">${esc(t.label)}</text>
    `;
  }).join("");

  const crosshair = isPrint ? "" : `
    <g class="ch-crosshair" style="display:none;pointer-events:none">
      <line class="ch-vx" x1="0" x2="0" y1="${P.t}" y2="${H-P.b}" stroke="#FF4D00" stroke-width="1" stroke-dasharray="2 2"/>
      <circle class="ch-ring" cx="0" cy="0" r="8" fill="none" stroke="#FF4D00" stroke-width="1.5"/>
      <circle class="ch-dot" cx="0" cy="0" r="4" fill="#F5F4F0" stroke="#060608" stroke-width="1.5"/>
    </g>
  `;

  return `<svg class="calibre-svg" viewBox="0 0 ${W} ${H}" data-w="${W}" data-h="${H}" data-pl="${P.l}" data-pr="${P.r}" data-x0="${x0}" data-x1="${x1}" role="img" aria-label="${esc(opts.ariaLabel || "Gráfico de glicemia")}">
    <defs>
      <linearGradient id="${id}-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${palette.areaTop}"/>
        <stop offset="100%" stop-color="${palette.areaBot}"/>
      </linearGradient>
    </defs>
    ${band}
    ${grid}
    ${axisX}
    ${avgMarkup}
    ${envMarkup}
    ${opts.envelope ? "" : `<path d="${areaPath}" fill="url(#${id}-grad)"/>`}
    <path d="${linePath}" fill="none" stroke="${palette.line}" stroke-width="${isPrint ? 2 : 2}" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    ${tagsMarkup}
    ${ticks}
    ${crosshair}
  </svg>`;
}

export { tirRingSVG, lineChart };
