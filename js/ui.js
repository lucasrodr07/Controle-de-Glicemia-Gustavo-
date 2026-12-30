/* Interface CALIBRE: cockpit, régua de horizonte, registro tela cheia,
   modo hipo, CRUD e compartilhamento. Sem WebGL, sem cards flutuantes. */
import { db, glycemiaCol, growthCol, a1cCol, addDoc, updateDoc, deleteDoc, doc } from "./firebase.js";
import { state, CONTEXTS, persistSettings } from "./store.js";
import { $, $$, num, esc, fmt, isoDay, tsOf, dateBR, dateShort, ago } from "./utils.js";
import { statusOf, contextForHour, since, stats, streak, doseFor } from "./metrics.js";
import { lineChart } from "./charts.js";

const vib = pattern => { if (navigator.vibrate) navigator.vibrate(pattern); };
function toast(msg){
  const t=$("#toast"); t.textContent=msg; t.classList.add("show");
  clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove("show"),3200);
}

/* odômetro mecânico: contagem curta, sem bounce */
const counted=new WeakMap();
function countUp(el,target,suffix="",dec=0){
  if(!el||target==null||isNaN(target)) return;
  const from=counted.get(el)??target; counted.set(el,target);
  if(from===target){ el.textContent=fmt(target,dec)+suffix; return; }
  const t0=performance.now(), dur=240;
  (function step(now){
    const k=Math.min(1,(now-t0)/dur), e=1-Math.pow(1-k,4);
    el.textContent=fmt(Math.round(from+(target-from)*e),dec)+suffix;
    if(k<1 && counted.get(el)===target) requestAnimationFrame(step);
    else el.textContent=fmt(target,dec)+suffix;
  })(t0);
}

/* ---------- régua de horizonte 40–300 mg/dL ---------- */
const R_MIN=40, R_MAX=300;
const rPos=v=>Math.max(0,Math.min(100,(v-R_MIN)/(R_MAX-R_MIN)*100));
(function buildRuler(){
  const ruler=$("#ruler"); if(!ruler) return;
  let html=`<div class="zone" style="left:${rPos(70)}%;width:${rPos(180)-rPos(70)}%"></div>`;
  for(let v=R_MIN;v<=R_MAX;v+=10){
    const major=v%50===0, edge=v===70||v===180;
    html+=`<i class="tick ${major?"major":"minor"}${edge?" zone-edge":""}" style="left:${rPos(v)}%"></i>`;
  }
  html+=`<div class="needle" id="ruler-needle" hidden></div>`;
  ruler.innerHTML=html;
  /* escala alinhada às graduações */
  const marks=[40,70,100,150,180,250,300];
  $$(".ruler-scale span").forEach((s,i)=>{ s.style.left=rPos(marks[i])+"%"; });
})();
function setNeedle(value){
  const n=$("#ruler-needle"); if(!n) return;
  if(value==null){ n.hidden=true; return; }
  const st=statusOf(value);
  n.hidden=false; n.style.left=rPos(value)+"%";
  n.style.background=st.hex; n.style.color=st.hex;
}

/* ---------- render ---------- */
function rowHTML(r, withActs=true){
  const st=statusOf(r.value);
  const extra=[r.carbs?`${fmt(r.carbs)} g carb`:"", r.insulin_applied?`${fmt(r.insulin_applied,1)} U`:""].filter(Boolean).join(" · ");
  return `<div class="row">
    <span class="bar" style="background:${st.hex}"></span>
    <div class="main"><b>${esc(r.time||"—")} · ${dateShort(r.date)}</b>
      <small>${st.label}${extra?` · ${extra}`:""}</small></div>
    <div class="v">${fmt(r.value)}<small>mg/dL</small></div>
    ${withActs?`<div class="acts">
      <button class="mini-btn" data-edit="${r.id}" aria-label="Editar registro"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
      <button class="mini-btn" data-del="${r.id}" aria-label="Excluir registro"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
    </div>`:""}
  </div>`;
}
const TIR_PARTS=st=>[[st.veryLow+st.low,"#FF3B30","< 70"],[st.tir,"#10B981","70–180"],
  [st.high,"#F59E0B","181–250"],[st.veryHigh,"#FF4D00","> 250"]];
function tirBarHTML(st){
  return TIR_PARTS(st).filter(p=>p[0]>0)
    .map(p=>`<i style="width:${p[0]}%;background:${p[1]}"></i>`).join("");
}
function tirLegendHTML(st){
  return TIR_PARTS(st).map(p=>
    `<div><i style="background:${p[1]}"></i><b>${p[0]}%</b>${p[2]}</div>`).join("");
}

function renderToday(){
  const latest=state.records[0];
  if(latest){
    const st=statusOf(latest.value);
    countUp($("#hero-value"),latest.value); setNeedle(latest.value);
    const hs=$("#hero-state"); hs.textContent=st.label.toUpperCase(); hs.style.color=st.color;
    $("#hero-when").textContent=`${dateBR(latest.date)} · ${latest.time||"—"} · ${ago(latest.timestamp).toUpperCase()}`;
    const prev=state.records[1], d=$("#hero-delta");
    if(prev){ const diff=latest.value-prev.value;
      d.hidden=false;
      d.textContent=diff===0?"Δ 0 DESDE A ANTERIOR":`Δ ${diff>0?"+":""}${fmt(diff)} mg/dL DESDE A ANTERIOR`;
    } else d.hidden=true;
  } else {
    $("#hero-value").textContent="—"; setNeedle(null);
    $("#hero-state").textContent="SEM LEITURA";
    $("#hero-when").textContent="TOQUE EM + MEDIR PARA COMEÇAR";
  }
  renderHipo(latest);

  const s=streak(state.records);
  $("#streak-n").textContent=s;
  $("#streak-text").textContent=s===1?"dia registrando":"dias registrando";

  const st14=stats(since(state.records,14));
  if(st14){
    countUp($("#tir-pct"),st14.tir,"%");
    countUp($("#m-avg"),st14.avg);
    $("#tir-bar").innerHTML=tirBarHTML(st14);
    $("#tir-legend").innerHTML=tirLegendHTML(st14);
  } else {
    $("#tir-pct").textContent="—"; $("#m-avg").textContent="—";
    $("#tir-bar").innerHTML=""; $("#tir-legend").innerHTML="";
  }
  const today=state.records.filter(r=>r.date===isoDay());
  $("#today-count").textContent=today.length?`${today.length} ${today.length===1?"LEITURA":"LEITURAS"}`:"";
  $("#today-list").innerHTML=today.length
    ? [...today].reverse().map(r=>rowHTML(r)).join("")
    : `<div class="empty"><b>Nada registrado hoje</b>A primeira leitura do dia leva poucos segundos.</div>`;
}

function renderHipo(latest){
  const slot=$("#hipo-slot");
  const recent = latest && latest.value<70 && (Date.now()-latest.timestamp) < 3*3600*1000;
  if(!recent){ slot.innerHTML=""; clearInterval(state.hipoTimer); state.hipoTimer=null; return; }
  if(!slot.querySelector(".hipo")){
    slot.innerHTML=`<div class="hipo" role="alert">
      <span class="lab">HIPOGLICEMIA — AÇÃO IMEDIATA</span>
      <div class="val">${fmt(latest.value)}<small>mg/dL</small></div>
      <p><b>Regra dos 15:</b> 15 g de carboidrato de ação rápida, aguardar 15 minutos e medir de novo. Se continuar abaixo de 70, repetir. Seguir sempre a orientação da equipe que acompanha o Gustavo.</p>
      <button class="btn" id="btn-hipo-start">INICIAR 15 MIN</button>
      <button class="btn ghost" id="btn-hipo-measure">MEDIR DE NOVO AGORA</button>
    </div>`;
    $("#btn-hipo-start").onclick=()=>{
      state.hipoEndsAt=Date.now()+15*60*1000;
      clearInterval(state.hipoTimer);
      state.hipoTimer=setInterval(tickHipo,500); tickHipo();
      vib([40,30,40]);
      toast("Contagem iniciada. Meça de novo ao zerar.");
    };
    $("#btn-hipo-measure").onclick=()=>openRegister();
  } else {
    const v=slot.querySelector(".hipo .val");
    if(v) v.innerHTML=`${fmt(latest.value)}<small>mg/dL</small>`;
  }
  function tickHipo(){
    const btn=$("#btn-hipo-start"); if(!btn){clearInterval(state.hipoTimer);return;}
    const left=Math.max(0,state.hipoEndsAt-Date.now());
    const m=Math.floor(left/60000), s=Math.floor(left%60000/1000);
    btn.classList.add("counting");
    btn.textContent=`${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
    if(left<=0){ clearInterval(state.hipoTimer); btn.classList.remove("counting");
      btn.textContent="MEDIR DE NOVO AGORA"; btn.onclick=()=>openRegister();
      vib([40,30,40,30,80]); toast("15 minutos. Hora de medir de novo."); }
  }
}

function renderAnalyses(){
  const list=[...since(state.records,state.range)].reverse();
  const st=stats(list);
  $("#trend-hint").textContent=st?`${st.n} LEITURAS · ${state.range}D`:"";
  const ticks=[];
  if(list.length){
    const step=Math.max(1,Math.floor(list.length/4));
    for(let i=0;i<list.length;i+=step) ticks.push({x:list[i].timestamp,label:dateShort(list[i].date)});
  }
  $("#trend-chart").innerHTML=lineChart(list.map(r=>({x:r.timestamp,y:r.value})),{ticks});
  $("#a-tir-hint").textContent=st?`${st.tir}% NO ALVO · ${state.range}D`:"";
  $("#a-tir-bar").innerHTML=st?tirBarHTML(st):"";
  $("#a-tir-legend").innerHTML=st?tirLegendHTML(st):"";
  $("#a-avg").textContent=st?fmt(st.avg):"—";
  $("#a-cv").textContent=st?`${fmt(st.cv)}%`:"—";
  $("#a-gmi").textContent=st?`${fmt(st.gmi,1)}%`:"—";
  $("#a-hypo").textContent=st?st.hypo:"—";
  $("#a-high").textContent=st?st.peaks:"—";

  /* dia modal 0–24h */
  const byHour=Array.from({length:24},()=>[]);
  since(state.records,30).forEach(r=>{ byHour[new Date(r.timestamp).getHours()].push(r.value); });
  const modal=byHour.map((v,h)=>v.length?{x:h,y:v.reduce((a,b)=>a+b,0)/v.length}:null).filter(Boolean);
  $("#modal-chart").innerHTML=lineChart(modal,{ticks:[0,6,12,18,23].map(h=>({x:h,label:`${h}h`}))});

  /* insight: horários críticos, blocos de 3h fora do alvo */
  const blocks=Array.from({length:8},(_,i)=>({from:i*3,vals:[]}));
  since(state.records,30).forEach(r=>blocks[Math.floor(new Date(r.timestamp).getHours()/3)].vals.push(r.value));
  const crit=blocks.map(b=>{
    if(b.vals.length<3) return null;
    const out=b.vals.filter(v=>v<70||v>180).length;
    const avg=b.vals.reduce((a,c)=>a+c,0)/b.vals.length;
    return {...b,n:b.vals.length,outPct:Math.round(100*out/b.vals.length),avg};
  }).filter(Boolean).sort((a,b)=>b.outPct-a.outPct).slice(0,3);
  $("#critical-list").innerHTML=crit.length?crit.map(c=>`
    <div class="crit"><div class="hr">${String(c.from).padStart(2,"0")}–${String(c.from+3).padStart(2,"0")}h</div>
    <p><b>${c.outPct}% fora do alvo</b> em ${c.n} leituras, média ${fmt(c.avg)} mg/dL.
    ${c.avg<100?"Tendência de queda nesse horário: vale conversar com a equipe sobre lanche ou dose anterior.":
      c.avg>180?"Tendência de alta nesse horário: vale revisar refeição e dose anterior com a equipe.":
      "Oscilação nesse horário: mais registros aqui ajudam a enxergar o padrão."}</p></div>`).join("")
    : `<div class="empty"><b>Sem padrão crítico ainda</b>Com mais registros nos próximos dias, os horários problemáticos aparecem aqui.</div>`;

  /* antropometria + HbA1c */
  const g=state.growth[0];
  if(g){
    $("#g-weight").textContent=fmt(g.weight,1); $("#g-weight-sub").textContent=`kg · ${dateBR(g.date)}`;
    $("#g-height").textContent=fmt(g.height); $("#g-height-sub").textContent=`cm · ${dateBR(g.date)}`;
    $("#g-bmi").textContent=g.height>0?fmt(g.weight/((g.height/100)**2),1):"—";
  }
  const a=state.a1c[0];
  if(a){
    $("#g-a1c") && ($("#g-a1c").textContent=`${fmt(a.value,1)}%`);
    $("#a-a1c").textContent=`${fmt(a.value,1)}%`;
    $("#a-a1c-sub").textContent=dateBR(a.date);
  }
  $("#growth-list").innerHTML=state.growth.length?state.growth.slice(0,8).map(r=>`
    <div class="row"><span class="bar" style="background:var(--text)"></span>
      <div class="main"><b>${dateBR(r.date)}</b><small>IMC ${r.height>0?fmt(r.weight/((r.height/100)**2),1):"—"}</small></div>
      <div class="v">${fmt(r.weight,1)} kg<small>${fmt(r.height)} cm</small></div>
      <div class="acts">
        <button class="mini-btn" data-edit-growth="${r.id}" aria-label="Editar medida"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
        <button class="mini-btn" data-del-growth="${r.id}" aria-label="Excluir medida"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div></div>`).join("")
    : `<div class="empty"><b>Nenhuma medida ainda</b>Registre peso e altura para acompanhar o crescimento.</div>`;
  $("#a1c-list").innerHTML=state.a1c.length?state.a1c.slice(0,8).map(r=>`
    <div class="row"><span class="bar" style="background:var(--amber)"></span>
      <div class="main"><b>HbA1c</b><small>${dateBR(r.date)}</small></div>
      <div class="v">${fmt(r.value,1)}%</div>
      <div class="acts">
        <button class="mini-btn" data-edit-a1c="${r.id}" aria-label="Editar exame"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
        <button class="mini-btn" data-del-a1c="${r.id}" aria-label="Excluir exame"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div></div>`).join("")
    : `<div class="empty"><b>Nenhum exame registrado</b>Adicione o resultado da HbA1c quando sair do laboratório.</div>`;

  $("#history-count").textContent=state.records.length?`${state.records.length} NO TOTAL`:"";
  $("#history-list").innerHTML=state.records.length
    ? state.records.slice(0,60).map(r=>rowHTML(r)).join("")
    : `<div class="empty"><b>Histórico vazio</b>Os registros aparecem aqui em tempo real.</div>`;
}

function renderReport(){
  const list=since(state.records,30), st=stats(list), g=state.growth[0], a=state.a1c[0];
  const rows=[...list].slice(0,40).map(r=>`<tr><td>${dateBR(r.date)}</td><td>${esc(r.time||"—")}</td>
    <td><b>${fmt(r.value)}</b></td><td>${r.carbs?fmt(r.carbs)+" g":"—"}</td>
    <td>${r.insulin_applied?fmt(r.insulin_applied,1)+" U":"—"}</td><td>${statusOf(r.value).label}</td></tr>`).join("");
  $("#report-sheet").innerHTML=`
    <h2>Relatório glicêmico</h2>
    <div class="rsub">${esc(state.settings.patientName)} · últimos 30 dias · gerado em ${new Date().toLocaleDateString("pt-BR")}</div>
    ${st?`<div class="rgrid">
      <div><b>${st.tir}%</b><span>tempo no alvo 70–180</span></div>
      <div><b>${fmt(st.avg)} mg/dL</b><span>média (${st.n} leituras)</span></div>
      <div><b>${fmt(st.gmi,1)}%</b><span>HbA1c estimada (GMI)</span></div>
      <div><b>${fmt(st.cv)}%</b><span>variabilidade (CV)</span></div>
      <div><b>${st.hypo}</b><span>hipoglicemias &lt; 70</span></div>
      <div><b>${st.peaks}</b><span>picos &gt; 250 mg/dL</span></div>
    </div>`:`<p>Sem registros nos últimos 30 dias.</p>`}
    ${g?`<p><b>Crescimento:</b> ${fmt(g.weight,1)} kg · ${fmt(g.height)} cm · IMC ${g.height>0?fmt(g.weight/((g.height/100)**2),1):"—"} (${dateBR(g.date)})</p>`:""}
    ${a?`<p><b>HbA1c laboratorial:</b> ${fmt(a.value,1)}% (${dateBR(a.date)})</p>`:""}
    ${rows?`<table><thead><tr><th>Data</th><th>Hora</th><th>mg/dL</th><th>Carb.</th><th>Insulina</th><th>Faixa</th></tr></thead><tbody>${rows}</tbody></table>`:""}
    <div class="foot">Resumo gerado pelo app de controle glicêmico da família. Não substitui avaliação médica.</div>`;
}
function renderAll(){ renderToday(); renderAnalyses(); renderReport(); }

function refreshDose(){
  const v=num(state.entry), carbs=num($("#f-carbs").value);
  const d=doseFor(state.settings,v,carbs);
  $("#dose-sug").textContent=fmt(d.suggested,1);
  $("#dose-detail").textContent=
    `Correção ${fmt(d.correction,1)} U + refeição ${fmt(d.food,1)} U · meta ${fmt(state.settings.target)} mg/dL, sensibilidade ${fmt(state.settings.sensitivity)}, ${fmt(state.settings.carbRatio)} g/U, passo ${fmt(state.settings.roundStep,1)} U.`;
  if(!state.insulinTouched) $("#f-insulin").value=d.suggested||"";
  return d;
}

/* ---------- registro tela cheia ---------- */
function openSheet(id){ const el=$(id); el.classList.add("open"); el.setAttribute("aria-hidden","false"); document.body.style.overflow="hidden"; }
function closeSheets(){ $$(".sheet-wrap").forEach(el=>{el.classList.remove("open");el.setAttribute("aria-hidden","true");}); document.body.style.overflow=""; }
$$("[data-close]").forEach(el=>el.addEventListener("click",closeSheets));
document.addEventListener("keydown",e=>{ if(e.key==="Escape") closeSheets(); });

function renderChips(){
  $("#ctx-chips").innerHTML=CONTEXTS.map(c=>
    `<button type="button" class="chip ${c===state.context?"active":""}" data-ctx="${esc(c)}">${esc(c)}</button>`).join("");
  $$("#ctx-chips .chip").forEach(b=>b.onclick=()=>{ state.context=b.dataset.ctx; vib(8); renderChips(); });
}
function renderEntry(){
  const v=state.entry?num(state.entry):null;
  $("#reg-num").textContent=v===null?"—":fmt(v);
  const stEl=$("#reg-state"), bar=$("#reg-bar");
  if(v===null){ stEl.textContent="DIGITE O VALOR DO GLICOSÍMETRO"; stEl.style.color="var(--muted)";
    bar.style.width="0"; bar.style.background="var(--muted)"; }
  else{ const st=statusOf(v); stEl.textContent=st.label.toUpperCase(); stEl.style.color=st.color;
    bar.style.width=rPos(v)+"%"; bar.style.background=st.hex; }
  $("#btn-save").disabled=!(v>0&&v<=1000);
  refreshDose();
}
function openRegister(edit=null){
  state.editId=edit?.id||null;
  state.insulinTouched=!!edit;
  const now=new Date();
  state.context=contextForHour(now.getHours());
  state.entry=edit?String(edit.value):"";
  $("#reg-title").textContent=edit?"EDITAR":"MEDIR";
  $("#f-carbs").value=edit?.carbs||"";
  $("#f-insulin").value=edit?.insulin_applied||"";
  $("#f-date").value=edit?.date||isoDay(now);
  $("#f-time").value=edit?.time||now.toTimeString().slice(0,5);
  renderChips(); renderEntry(); openSheet("#sheet-register");
}
$("#keypad").innerHTML=["1","2","3","4","5","6","7","8","9","C","0","⌫"].map(k=>
  `<button type="button" class="${/[0-9]/.test(k)?"":"fn"}" data-key="${k}" aria-label="${k==="⌫"?"Apagar":k==="C"?"Limpar":k}">${k}</button>`).join("");
$$("#keypad button").forEach(b=>b.onclick=()=>{
  const k=b.dataset.key;
  if(k==="C") state.entry="";
  else if(k==="⌫") state.entry=state.entry.slice(0,-1);
  else if(state.entry.length<4) state.entry=(state.entry==="0"?"":state.entry)+k;
  vib(8);
  renderEntry();
});
$("#f-carbs").addEventListener("input",refreshDose);
$("#f-insulin").addEventListener("input",()=>{ state.insulinTouched=true; });
$("#btn-use-dose").onclick=()=>{ state.insulinTouched=false; refreshDose(); toast("Sugestão aplicada. Confira antes de salvar."); };

$("#btn-save").onclick=async()=>{
  const value=num(state.entry), date=$("#f-date").value, time=$("#f-time").value;
  if(!(value>0)||!date||!time) return toast("Confira valor, data e hora.");
  const payload={ value, carbs:Math.max(0,num($("#f-carbs").value)),
    insulin_applied:Math.max(0,num($("#f-insulin").value)),
    date, time, timestamp:tsOf(date,time) };
  const btn=$("#btn-save"); btn.disabled=true; btn.textContent="SALVANDO…";
  try{
    if(state.editId) await updateDoc(doc(db,"glycemia_records",state.editId),payload);
    else await addDoc(glycemiaCol,payload);
    closeSheets();
    vib(value<70?[40,30,40,30,80]:[12,40,12]);
    toast(value<70?"Registro salvo. Atenção à hipoglicemia.":"Registro salvo.");
  }catch(e){ console.error(e); toast("Não foi possível salvar. Confira a conexão."); }
  btn.disabled=false; btn.textContent="SALVAR REGISTRO";
};

/* crescimento / HbA1c */
function openGrowth(edit=null){
  state.editGrowthId=edit?.id||null;
  $("#growth-title").textContent=edit?"EDITAR MEDIDA":"NOVA MEDIDA";
  $("#gr-weight").value=edit?.weight||""; $("#gr-height").value=edit?.height||"";
  $("#gr-date").value=edit?.date||isoDay(); openSheet("#sheet-growth");
}
$("#btn-add-growth").onclick=()=>openGrowth();
$("#btn-save-growth").onclick=async()=>{
  const date=$("#gr-date").value;
  const payload={ date, weight:num($("#gr-weight").value), height:num($("#gr-height").value), timestamp:tsOf(date) };
  if(!date||payload.weight<=0||payload.height<=0) return toast("Preencha peso, altura e data.");
  try{
    if(state.editGrowthId) await updateDoc(doc(db,"anthropometrics_records",state.editGrowthId),payload);
    else await addDoc(growthCol,payload);
    closeSheets(); vib([12,40,12]); toast("Medida salva.");
  }catch(e){ console.error(e); toast("Não foi possível salvar a medida."); }
};
function openA1c(edit=null){
  state.editA1cId=edit?.id||null;
  $("#a1c-title").textContent=edit?"EDITAR EXAME HbA1c":"EXAME HbA1c";
  $("#a1c-value").value=edit?.value||""; $("#a1c-date").value=edit?.date||isoDay();
  openSheet("#sheet-a1c");
}
$("#btn-add-a1c").onclick=()=>openA1c();
$("#btn-save-a1c").onclick=async()=>{
  const date=$("#a1c-date").value;
  const payload={ date, value:num($("#a1c-value").value), timestamp:tsOf(date) };
  if(!date||payload.value<=0) return toast("Preencha o resultado e a data.");
  try{
    if(state.editA1cId) await updateDoc(doc(db,"hba1c_records",state.editA1cId),payload);
    else await addDoc(a1cCol,payload);
    closeSheets(); vib([12,40,12]); toast("Exame salvo.");
  }catch(e){ console.error(e); toast("Não foi possível salvar o exame."); }
};

/* ações nas listas (delegação) */
document.addEventListener("click",async e=>{
  const t=e.target.closest("[data-edit],[data-del],[data-edit-growth],[data-del-growth],[data-edit-a1c],[data-del-a1c]");
  if(!t) return;
  const find=(list,id)=>list.find(r=>r.id===id);
  if(t.dataset.edit) openRegister(find(state.records,t.dataset.edit));
  if(t.dataset.editGrowth) openGrowth(find(state.growth,t.dataset.editGrowth));
  if(t.dataset.editA1c) openA1c(find(state.a1c,t.dataset.editA1c));
  const del=async(col,id,label)=>{
    if(!confirm(`Excluir ${label}? Essa ação não tem volta.`)) return;
    try{ await deleteDoc(doc(db,col,id)); toast("Excluído."); }
    catch(err){ console.error(err); toast("Não foi possível excluir."); }
  };
  if(t.dataset.del) del("glycemia_records",t.dataset.del,"este registro de glicemia");
  if(t.dataset.delGrowth) del("anthropometrics_records",t.dataset.delGrowth,"esta medida");
  if(t.dataset.delA1c) del("hba1c_records",t.dataset.delA1c,"este exame");
});

/* ajustes */
$("#btn-settings").onclick=()=>{
  $("#s-target").value=state.settings.target; $("#s-sens").value=state.settings.sensitivity;
  $("#s-ratio").value=state.settings.carbRatio; $("#s-step").value=state.settings.roundStep;
  openSheet("#sheet-settings");
};
$("#btn-save-settings").onclick=()=>{
  const next={ target:num($("#s-target").value), sensitivity:num($("#s-sens").value),
    carbRatio:num($("#s-ratio").value), roundStep:num($("#s-step").value) };
  if(Object.values(next).some(v=>v<=0)) return toast("Todos os parâmetros precisam ser maiores que zero.");
  Object.assign(state.settings,next); persistSettings(); closeSheets();
  toast("Parâmetros salvos neste aparelho.");
};

/* navegação seca */
function showTab(name){
  $$("nav button[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));
  $$(".tab").forEach(t=>t.classList.toggle("active",t.id===`tab-${name}`));
  window.scrollTo({top:0,behavior:"smooth"});
}
$$("nav button[data-tab]").forEach(b=>b.onclick=()=>{ vib(8); showTab(b.dataset.tab); });
$("#fab").onclick=()=>openRegister();
$$("#range-seg button").forEach(b=>b.onclick=()=>{
  state.range=num(b.dataset.range,30);
  $$("#range-seg button").forEach(x=>x.classList.toggle("active",x===b));
  vib(8); renderAnalyses();
});

/* relatório / PDF médico */
$("#btn-print").onclick=()=>window.print();
$("#btn-pdf").onclick=()=>{ showTab("relatorio"); setTimeout(()=>window.print(),350); };
$("#btn-share").onclick=async()=>{
  const st=stats(since(state.records,30)), latest=state.records[0];
  const text=[
    `Relatório glicêmico — ${state.settings.patientName} (30 dias)`,
    latest?`Última leitura: ${fmt(latest.value)} mg/dL em ${dateBR(latest.date)} às ${latest.time||"—"}`:"Sem leituras recentes",
    st?`Tempo no alvo: ${st.tir}% · Média: ${fmt(st.avg)} mg/dL · HbA1c estimada: ${fmt(st.gmi,1)}% · Hipos: ${st.hypo}`:""
  ].filter(Boolean).join("\n");
  try{
    if(navigator.share) await navigator.share({title:"Relatório glicêmico",text});
    else{ await navigator.clipboard.writeText(text); toast("Resumo copiado."); }
  }catch(err){ if(err?.name!=="AbortError") toast("Não foi possível compartilhar."); }
};

export { renderAll, renderToday, openRegister, showTab, toast };
