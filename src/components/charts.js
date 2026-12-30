/* Gráficos de ondas suaves em SVG puro (sem bibliotecas e sem DOM — testável em Node).
   Usa curvas cúbicas suaves (Catmull-Rom -> Bézier), respeita a faixa-alvo personalizável
   (range.low / range.high / range.veryHigh), unidade (mg/dL ou mmol/L) e modo impressão A4. */
import { esc, formatGlucose } from "../domain/utils.js";
import { DEFAULT_RANGE, normalizeRange, statusOf } from "../domain/metrics.js";

let uid = 0;

/* Converte uma sequência de pontos em curva Bézier cúbica suave (monótona o suficiente para glicemia) */
function smoothPath(coords) {
  if (!coords.length) return "";
  if (coords.length === 1) return `M${coords[0].px.toFixed(1)},${coords[0].py.toFixed(1)}`;
  if (coords.length === 2) {
    return `M${coords[0].px.toFixed(1)},${coords[0].py.toFixed(1)} L${coords[1].px.toFixed(1)},${coords[1].py.toFixed(1)}`;
  }
  let d = `M${coords[0].px.toFixed(1)},${coords[0].py.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const cp1x = p1.px + (p2.px - p0.px) / 6;
    const cp1y = p1.py + (p2.py - p0.py) / 6;
    const cp2x = p2.px - (p3.px - p1.px) / 6;
    const cp2y = p2.py - (p3.py - p1.py) / 6;
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.px.toFixed(1)},${p2.py.toFixed(1)}`;
  }
  return d;
}

function waveChart(points, opts = {}) {
  const isPrint = opts.theme === "print";
  const isDark = opts.theme === "dark";
  const isCompact = !!opts.compact;
  const rg = normalizeRange(opts.range || DEFAULT_RANGE);
  const unit = opts.unit || "mg/dL";
  const maskValues = !!opts.discreet && !isPrint;

  const W = opts.width || 640;
  const H = opts.height || (isPrint ? 205 : isCompact ? 196 : 268);
  const P = { l: isCompact ? 42 : 48, r: 16, t: isCompact ? 26 : 22, b: isCompact ? 28 : 34 };

  if (points.length < 2) {
    if (isPrint) return "";
    return `<div class="empty-soft"><b>Ainda poucas leituras</b><p>${esc(opts.emptyText || "Com mais registros neste período, as ondas suaves aparecem aqui.")}</p></div>`;
  }

  const id = `mare-w-${++uid}`;
  const xs = points.map(p => p.x);
  const ys = points.flatMap(p => [p.y, p.min ?? p.y, p.max ?? p.y]);
  let x0 = opts.xMin ?? Math.min(...xs);
  let x1 = opts.xMax ?? Math.max(...xs);
  if (x0 === x1) { x0 -= 1; x1 += 1; }

  const y0 = Math.min(40, rg.low - 25, Math.floor(Math.min(...ys) / 10) * 10);
  const y1 = Math.max(rg.veryHigh + 15, Math.ceil(Math.max(...ys) / 20) * 20);

  const plotW = W - P.l - P.r;
  const plotH = H - P.t - P.b;
  const X = v => P.l + ((v - x0) / (x1 - x0)) * plotW;
  const Y = v => P.t + (1 - (v - y0) / (y1 - y0)) * plotH;

  const pal = isPrint
    ? {
        zoneFill: "rgba(28, 140, 115, 0.11)",
        zoneStroke: "#15735E",
        grid: "#DDD8CF",
        axis: "#A8A29A",
        text: "#4B463F",
        line: "#163038",
        areaTop: "rgba(22, 102, 112, 0.16)",
        areaBot: "rgba(22, 102, 112, 0.0)",
        envFill: "rgba(22, 102, 112, 0.12)",
        envStroke: "rgba(22, 102, 112, 0.28)",
        dotStroke: "#FAF8F4",
        avgLine: "#B56A4D",
        pillBg: "#FAF8F4",
        tagBg: "#FFFFFF",
        tagText: "#1C292F"
      }
    : isDark
      ? {
          zoneFill: "rgba(62, 184, 162, 0.10)",
          zoneStroke: "rgba(88, 206, 186, 0.48)",
          grid: "rgba(218, 236, 240, 0.08)",
          axis: "rgba(218, 236, 240, 0.18)",
          text: "#98B0BA",
          line: "#DDF1F4",
          areaTop: "rgba(84, 194, 202, 0.24)",
          areaBot: "rgba(18, 72, 86, 0.0)",
          envFill: "rgba(96, 194, 204, 0.14)",
          envStroke: "rgba(130, 212, 220, 0.28)",
          dotStroke: "#0F1D24",
          avgLine: "#7AD2CC",
          pillBg: "#0F1D24",
          tagBg: "#152831",
          tagText: "#DCECF0"
        }
      : {
          zoneFill: "rgba(28, 140, 115, 0.085)",
          zoneStroke: "rgba(24, 128, 108, 0.45)",
          grid: "rgba(24, 48, 56, 0.08)",
          axis: "rgba(24, 48, 56, 0.18)",
          text: "#58707A",
          line: "#164A58",
          areaTop: "rgba(27, 122, 120, 0.20)",
          areaBot: "rgba(27, 122, 120, 0.0)",
          envFill: "rgba(27, 122, 120, 0.12)",
          envStroke: "rgba(27, 122, 120, 0.26)",
          dotStroke: "#FFFFFF",
          avgLine: "#1B7A78",
          pillBg: "#FFFFFF",
          tagBg: "#FFFFFF",
          tagText: "#183038"
        };

  /* Faixa-alvo personalizável (rg.low até rg.high) */
  const yHigh = Y(rg.high), yLow = Y(rg.low);
  const band = `
    <rect x="${P.l}" y="${yHigh.toFixed(1)}" width="${plotW}" height="${Math.max(0, yLow - yHigh).toFixed(1)}" rx="4" fill="${pal.zoneFill}"/>
    <line x1="${P.l}" x2="${W - P.r}" y1="${yHigh.toFixed(1)}" y2="${yHigh.toFixed(1)}" stroke="${pal.zoneStroke}" stroke-width="1" stroke-dasharray="3 4"/>
    <line x1="${P.l}" x2="${W - P.r}" y1="${yLow.toFixed(1)}" y2="${yLow.toFixed(1)}" stroke="${pal.zoneStroke}" stroke-width="1" stroke-dasharray="3 4"/>
  `;

  /* Grade horizontal calibrada pela faixa do usuário */
  const midTarget = Math.round((rg.low + rg.high) / 2);
  const gridVals = isCompact ? [rg.low, rg.high, rg.veryHigh] : [rg.low, midTarget, rg.high, rg.veryHigh];
  const uniqueGrid = [...new Set(gridVals)].filter(v => v >= y0 && v <= y1);
  const axisFont = isPrint ? 11 : 10.5;

  const grid = uniqueGrid.map(v => {
    const yy = Y(v).toFixed(1);
    const isTarget = v === rg.low || v === rg.high;
    const label = maskValues ? "·" : formatGlucose(v, unit);
    return `
      ${isTarget ? "" : `<line x1="${P.l}" x2="${W - P.r}" y1="${yy}" y2="${yy}" stroke="${pal.grid}" stroke-width="1"/>`}
      <text x="${P.l - 8}" y="${(Number(yy) + 3.6).toFixed(1)}" fill="${isTarget ? pal.zoneStroke : pal.text}" font-size="${axisFont}" font-weight="${isTarget ? 600 : 500}" text-anchor="end">${esc(label)}</text>
    `;
  }).join("");

  const axisX = `<line x1="${P.l}" x2="${W - P.r}" y1="${(H - P.b).toFixed(1)}" y2="${(H - P.b).toFixed(1)}" stroke="${pal.axis}" stroke-width="1"/>`;

  /* Média do período em pílula limpa ancorada à direita para nunca colidir com o eixo Y */
  let avgMarkup = "";
  if (Number.isFinite(opts.avg) && opts.avg > y0 && opts.avg < y1 && !maskValues) {
    const ya = Y(opts.avg);
    const label = `Méd ${formatGlucose(opts.avg, unit)}`;
    const pillW = Math.max(54, label.length * 6.5 + 12);
    const pillX = W - P.r - pillW - 2;
    avgMarkup = `
      <line x1="${P.l}" x2="${W - P.r}" y1="${ya.toFixed(1)}" y2="${ya.toFixed(1)}" stroke="${pal.avgLine}" stroke-width="1.2" stroke-dasharray="5 4"/>
      <rect x="${pillX.toFixed(1)}" y="${(ya - 16).toFixed(1)}" width="${pillW.toFixed(1)}" height="15" rx="7.5" fill="${pal.pillBg}" stroke="${pal.avgLine}" stroke-width="0.7" opacity="0.96"/>
      <text x="${(pillX + pillW / 2).toFixed(1)}" y="${(ya - 5.2).toFixed(1)}" fill="${pal.avgLine}" font-size="9.5" font-weight="600" text-anchor="middle">${esc(label)}</text>
    `;
  }

  /* Envelope suave min–max para Dia Modal */
  let envMarkup = "";
  if (opts.envelope) {
    const upCoords = points.map(p => ({ px: X(p.x), py: Y(p.max ?? p.y) }));
    const loCoords = [...points].reverse().map(p => ({ px: X(p.x), py: Y(p.min ?? p.y) }));
    const upPath = smoothPath(upCoords);
    const loPath = smoothPath(loCoords).replace(/^M/, "L");
    envMarkup = `<path d="${upPath} ${loPath} Z" fill="${pal.envFill}" stroke="${pal.envStroke}" stroke-width="1"/>`;
  }

  const coords = points.map(p => ({ px: X(p.x), py: Y(p.y), p }));
  const wave = smoothPath(coords);
  const areaPath = `${wave} L${coords[coords.length - 1].px.toFixed(1)},${(H - P.b).toFixed(1)} L${coords[0].px.toFixed(1)},${(H - P.b).toFixed(1)} Z`;

  const dense = points.length > 48;
  const rDot = dense ? 2.8 : (isPrint ? 3.5 : 4.2);
  const dots = coords.map((c, i) => {
    const hex = maskValues ? pal.line : statusOf(c.p.y, rg).hex;
    return `<circle cx="${c.px.toFixed(1)}" cy="${c.py.toFixed(1)}" r="${rDot}" fill="${hex}" stroke="${pal.dotStroke}" stroke-width="${dense ? 1.1 : 1.7}" data-idx="${i}"/>`;
  }).join("");

  /* Tags de evento suaves sobre a curva */
  let tagsMarkup = "";
  if (opts.showTags && !isPrint && !maskValues) {
    let lastTagX = -999;
    for (const c of coords) {
      const tag = c.p.tag;
      if (!tag || c.px - lastTagX < 68) continue;
      lastTagX = c.px;
      const wTag = Math.max(40, tag.length * 6.3 + 14);
      const tx = Math.max(P.l + wTag / 2, Math.min(W - P.r - wTag / 2, c.px));
      const above = c.py > P.t + 26;
      const ty = above ? c.py - 17 : c.py + 19;
      const strokeC = c.p.tagColor || pal.axis;
      tagsMarkup += `
        <line x1="${c.px.toFixed(1)}" y1="${(above ? c.py - 5 : c.py + 5).toFixed(1)}" x2="${c.px.toFixed(1)}" y2="${(above ? ty + 7 : ty - 8).toFixed(1)}" stroke="${strokeC}" stroke-width="1" opacity="0.65"/>
        <rect x="${(tx - wTag / 2).toFixed(1)}" y="${(ty - 9.5).toFixed(1)}" width="${wTag.toFixed(1)}" height="16" rx="8" fill="${pal.tagBg}" stroke="${strokeC}" stroke-width="1"/>
        <text x="${tx.toFixed(1)}" y="${(ty + 1.5).toFixed(1)}" fill="${pal.tagText}" font-size="9" font-weight="600" text-anchor="middle">${esc(tag)}</text>
      `;
    }
  }

  const ticks = (opts.ticks || []).map(t => {
    const tx = X(t.x).toFixed(1);
    return `
      <line x1="${tx}" x2="${tx}" y1="${H - P.b}" y2="${H - P.b + 4}" stroke="${pal.axis}" stroke-width="1"/>
      <text x="${tx}" y="${H - 8}" fill="${pal.text}" font-size="${axisFont}" font-weight="500" text-anchor="middle">${esc(t.label)}</text>
    `;
  }).join("");

  const crosshair = isPrint ? "" : `
    <g class="ch-crosshair" style="display:none;pointer-events:none">
      <line class="ch-vx" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" stroke="${pal.line}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>
      <circle class="ch-ring" cx="0" cy="0" r="8.5" fill="none" stroke="${pal.line}" stroke-width="1.8"/>
      <circle class="ch-dot" cx="0" cy="0" r="4.2" fill="${pal.line}" stroke="${pal.dotStroke}" stroke-width="1.6"/>
    </g>
  `;

  return `<svg class="mare-svg" viewBox="0 0 ${W} ${H}" data-w="${W}" data-h="${H}" data-pl="${P.l}" data-pr="${P.r}" role="img" aria-label="${esc(opts.ariaLabel || "Curva de glicemia")}">
    <defs>
      <linearGradient id="${id}-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${pal.areaTop}"/>
        <stop offset="100%" stop-color="${pal.areaBot}"/>
      </linearGradient>
    </defs>
    ${band}
    ${grid}
    ${axisX}
    ${avgMarkup}
    ${envMarkup}
    ${opts.envelope ? "" : `<path d="${areaPath}" fill="url(#${id}-grad)"/>`}
    <path d="${wave}" fill="none" stroke="${pal.line}" stroke-width="${isPrint ? 2.1 : 2.4}" stroke-linecap="round" stroke-linejoin="round"/>
    ${dots}
    ${tagsMarkup}
    ${ticks}
    ${crosshair}
  </svg>`;
}

export { smoothPath, waveChart };
