/* Gráficos SVG próprios, sem biblioteca. Faixa alvo 70-180 sombreada. */
import { esc } from "./utils.js";
import { statusOf } from "./metrics.js";

/* ---------- gráficos SVG ---------- */
function lineChart(points, opts={}){
  const W=640,H=300,P={l:44,r:14,t:16,b:34};
  if(points.length<2) return `<div class="empty"><b>Poucos registros ainda</b>Com mais leituras, a tendência aparece aqui.</div>`;
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
  let x0=Math.min(...xs), x1=Math.max(...xs); if(x0===x1){x0-=1;x1+=1;}
  const y0=Math.min(40,...ys), y1=Math.max(260,...ys);
  const X=v=>P.l+(v-x0)/(x1-x0)*(W-P.l-P.r);
  const Y=v=>P.t+(1-(v-y0)/(y1-y0))*(H-P.t-P.b);
  const band=`<rect x="${P.l}" y="${Y(180)}" width="${W-P.l-P.r}" height="${Y(70)-Y(180)}" fill="rgba(16,185,129,.10)"/>`;
  const grid=[70,180,250].filter(v=>v>y0&&v<y1).map(v=>
    `<line x1="${P.l}" x2="${W-P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#222227" stroke-dasharray="3 5"/>
     <text x="${P.l-8}" y="${Y(v)+4}" fill="#71717A" font-size="12" text-anchor="end">${v}</text>`).join("");
  const path=points.map((p,i)=>`${i?"L":"M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");
  const dots=points.map(p=>`<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="4" fill="${statusOf(p.y).hex}" stroke="#09090B" stroke-width="1.6"/>`).join("");
  const ticks=(opts.ticks||[]).map(t=>
    `<text x="${X(t.x)}" y="${H-10}" fill="#71717A" font-size="12" text-anchor="middle">${esc(t.label)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de glicemia">${band}${grid}
    <path d="${path}" fill="none" stroke="#F4F4F5" stroke-width="2" stroke-linejoin="miter" stroke-linecap="square"/>
    ${dots}${ticks}</svg>`;
}

export { lineChart };
