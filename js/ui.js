/* Interface: renderização das 3 abas, folhas de registro, teclado numérico,
   modo hipo, CRUD e compartilhamento. */
import { db, glycemiaCol, growthCol, a1cCol, addDoc, updateDoc, deleteDoc, doc } from "./firebase.js";
import { state, CONTEXTS, persistSettings } from "./store.js";
import { $, $$, num, esc, fmt, isoDay, tsOf, dateBR, dateShort, ago } from "./utils.js";
import { statusOf, contextForHour, since, stats, streak, doseFor } from "./metrics.js";
import { lineChart } from "./charts.js";
import { initOrb, setOrbState, setOrbActive, orbPulse } from "./orb.js";

function toast(msg){
  const t=$("#toast"); t.textContent=msg; t.classList.add("show");
  clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove("show"),3200);
}

/* contagem animada dos números principais */
const counted=new WeakMap();
function countUp(el,target,suffix="",dec=0){
  if(!el||target==null||isNaN(target)) return;
  const from=counted.get(el)??0; counted.set(el,target);
  if(from===target){ el.textContent=fmt(target,dec)+suffix; return; }
  const t0=performance.now(), dur=750;
  (function step(now){
    const k=Math.min(1,(now-t0)/dur), e=1-Math.pow(1-k,3);
    el.textContent=fmt(from+(target-from)*e,dec)+suffix;
    if(k<1 && counted.get(el)===target) requestAnimationFrame(step);
  })(t0);
}
initOrb(document.querySelector("#orb"));

/* ---------- render ---------- */
function rowHTML(r, withActs=true){
  const st=statusOf(r.value);
  const extra=[r.carbs?`${fmt(r.carbs)} g carb`:"", r.insulin_applied?`${fmt(r.insulin_applied,1)} U`:""].filter(Boolean).join(" · ");
  return `<div class="row">
    <span class="dot" style="background:${st.hex}"></span>
    <div class="main"><b>${dateShort(r.date)} · ${esc(r.time||"—")}</b>
      <small>${st.label}${extra?` · ${extra}`:""}</small></div>
    <div class="v">${fmt(r.value)}<small>mg/dL</small></div>
    ${withActs?`<div class="acts">
      <button class="mini-btn" data-edit="${r.id}" aria-label="Editar registro"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
      <button class="mini-btn" data-del="${r.id}" aria-label="Excluir registro"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
    </div>`:""}
  </div>`;
}

function renderToday(){
  const latest=state.records[0];
  if(latest){
    const st=statusOf(latest.value);
    countUp($("#hero-value"),latest.value); setOrbState(latest.value);
    const hs=$("#hero-state"); hs.textContent=st.label; hs.style.color=st.color;
    $("#hero-when").textContent=`${dateBR(latest.date)} às ${latest.time||"—"} · ${ago(latest.timestamp)}`;
    const prev=state.records[1];
    const d=$("#hero-delta");
    if(prev){ const diff=latest.value-prev.value;
      d.hidden=false;
      d.textContent=diff===0?"Igual à leitura anterior":`${diff>0?"+":""}${fmt(diff)} mg/dL desde a anterior`;
    } else d.hidden=true;
  } else {
    $("#hero-value").textContent="—"; setOrbState(null);
    $("#hero-when").textContent="Nenhum registro ainda. Toque no botão verde para começar.";
  }
  renderHipo(latest);

  const s=streak(state.records);
  countUp($("#streak-n"),s);
  $("#streak-text").textContent = s===0
    ? "Registre hoje para começar a sequência. Constância é o que mostra o padrão."
    : `${s===1?"dia":"dias"} seguidos registrando. Constância é o que mostra o padrão.`;
  const days=new Set(state.records.map(r=>r.date));
  $("#streak-dots").innerHTML=Array.from({length:14},(_,i)=>{
    const d=new Date(); d.setDate(d.getDate()-(13-i));
    return `<i class="${days.has(isoDay(d))?"on":""}"></i>`;
  }).join("");

  const st14=stats(since(state.records,14));
  if(st14){
    countUp($("#tir-pct"),st14.tir,"%");
    $("#tir-arc").style.strokeDashoffset=String(326.7*(1-st14.tir/100));
    const parts=[[st14.veryLow,"#ff453a"],[st14.low,"#ff8a3d"],[st14.tir,"#30d158"],[st14.high,"#ffb340"],[st14.veryHigh,"#ff6a00"]];
    $("#tir-bar").innerHTML=parts.filter(p=>p[0]>0).map(p=>`<i style="width:${p[0]}%;background:${p[1]}"></i>`).join("");
    $("#tir-legend").innerHTML=
      `<div style="--c:#ff453a"><b>${st14.veryLow+st14.low}%</b><span>abaixo de 70</span></div>
       <div style="--c:#30d158"><b>${st14.tir}%</b><span>70 a 180</span></div>
       <div style="--c:#ffb340"><b>${st14.high}%</b><span>181 a 250</span></div>
       <div style="--c:#ff6a00"><b>${st14.veryHigh}%</b><span>acima de 250</span></div>`;
    countUp($("#m-avg"),st14.avg);
    countUp($("#m-cv"),st14.cv,"%");
    countUp($("#m-gmi"),st14.gmi,"%",1);
  }
  const today=state.records.filter(r=>r.date===isoDay());
  countUp($("#m-today"),today.length);
  $("#m-today-sub").textContent=today.length===1?"registro hoje":"registros hoje";
  $("#today-count").textContent=today.length?`${today.length} ${today.length===1?"leitura":"leituras"}`:"";
  $("#today-list").innerHTML=today.length
    ? [...today].reverse().map(r=>rowHTML(r)).join("")
    : `<div class="empty"><b>Nada registrado hoje</b>A primeira leitura do dia leva poucos segundos.</div>`;
}

function renderHipo(latest){
  const slot=$("#hipo-slot");
  const recent = latest && latest.value<70 && (Date.now()-latest.timestamp) < 3*3600*1000;
  if(!recent){ slot.innerHTML=""; clearInterval(state.hipoTimer); state.hipoTimer=null; return; }
  if(!slot.querySelector(".hipo")){
    slot.innerHTML=`<section><div class="hipo">
      <h3>Hipoglicemia: ${fmt(latest.value)} mg/dL</h3>
      <p>Regra dos 15: consuma 15 g de carboidrato de ação rápida, aguarde 15 minutos e meça de novo. Se continuar abaixo de 70, repita. Siga sempre a orientação da equipe que acompanha o Gustavo.</p>
      <div class="timer" id="hipo-timer">15:00</div>
      <div class="stack">
        <button class="btn" id="btn-hipo-start">Começar contagem de 15 min</button>
        <button class="btn ghost" id="btn-hipo-measure">Medir de novo agora</button>
      </div></div></section>`;
    $("#btn-hipo-start").onclick=()=>{
      state.hipoEndsAt=Date.now()+15*60*1000;
      clearInterval(state.hipoTimer);
      state.hipoTimer=setInterval(tickHipo,500); tickHipo();
      toast("Contagem iniciada. Meça de novo ao zerar.");
    };
    $("#btn-hipo-measure").onclick=()=>openRegister();
  }
  function tickHipo(){
    const el=$("#hipo-timer"); if(!el){clearInterval(state.hipoTimer);return;}
    const left=Math.max(0,state.hipoEndsAt-Date.now());
    const m=Math.floor(left/60000), s=Math.floor(left%60000/1000);
    el.textContent=`${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
    if(left<=0){ clearInterval(state.hipoTimer); toast("15 minutos. Hora de medir de novo."); }
  }
}

function renderAnalyses(){
  const list=[...since(state.records,state.range)].reverse();
  const st=stats(list);
  $("#trend-hint").textContent=st?`${st.n} leituras`:"";
  const ticks=[];
  if(list.length){
    const step=Math.max(1,Math.floor(list.length/4));
    for(let i=0;i<list.length;i+=step) ticks.push({x:list[i].timestamp,label:dateShort(list[i].date)});
  }
  $("#trend-chart").innerHTML=lineChart(list.map(r=>({x:r.timestamp,y:r.value})),{ticks});
  $("#a-avg").textContent=st?fmt(st.avg):"—";
  $("#a-tir").textContent=st?`${st.tir}%`:"—";
  $("#a-hypo").textContent=st?st.hypo:"—";
  $("#a-high").textContent=st?st.peaks:"—";

  /* dia modal 0-24h */
  const byHour=Array.from({length:24},()=>[]);
  since(state.records,30).forEach(r=>{ const h=new Date(r.timestamp).getHours(); byHour[h].push(r.value); });
  const modal=byHour.map((v,h)=>v.length?{x:h,y:v.reduce((a,b)=>a+b,0)/v.length}:null).filter(Boolean);
  $("#modal-chart").innerHTML=lineChart(modal,{ticks:[0,6,12,18,23].map(h=>({x:h,label:`${h}h`}))});

  /* horários críticos: blocos de 3h fora do alvo */
  const blocks=Array.from({length:8},(_,i)=>({from:i*3,vals:[]}));
  since(state.records,30).forEach(r=>blocks[Math.floor(new Date(r.timestamp).getHours()/3)].vals.push(r.value));
  const crit=blocks.map(b=>{
    if(b.vals.length<3) return null;
    const out=b.vals.filter(v=>v<70||v>180).length;
    const avg=b.vals.reduce((a,c)=>a+c,0)/b.vals.length;
    return {...b,n:b.vals.length,outPct:Math.round(100*out/b.vals.length),avg};
  }).filter(Boolean).sort((a,b)=>b.outPct-a.outPct).slice(0,3);
  $("#critical-list").innerHTML=crit.length?crit.map(c=>`
    <div class="crit"><div class="hr">${String(c.from).padStart(2,"0")}h–${String(c.from+3).padStart(2,"0")}h</div>
    <p><b style="color:var(--text)">${c.outPct}% fora do alvo</b> em ${c.n} leituras, média de ${fmt(c.avg)} mg/dL.
    ${c.avg<100?"Tendência de queda nesse horário: vale conversar com a equipe sobre lanche ou dose anterior.":
      c.avg>180?"Tendência de alta nesse horário: vale revisar refeição e dose anterior com a equipe.":
      "Oscilação nesse horário: mais registros aqui ajudam a enxergar o padrão."}</p></div>`).join("")
    : `<div class="empty"><b>Sem padrão crítico ainda</b>Com mais registros nos próximos dias, os horários problemáticos aparecem aqui.</div>`;

  /* crescimento + HbA1c */
  const g=state.growth[0];
  if(g){
    $("#g-weight").textContent=fmt(g.weight,1); $("#g-weight-sub").textContent=`kg · ${dateBR(g.date)}`;
    $("#g-height").textContent=fmt(g.height); $("#g-height-sub").textContent=`cm · ${dateBR(g.date)}`;
    $("#g-bmi").textContent=g.height>0?fmt(g.weight/((g.height/100)**2),1):"—";
  }
  const a=state.a1c[0];
  if(a){ $("#g-a1c").textContent=`${fmt(a.value,1)}%`; $("#g-a1c-sub").textContent=dateBR(a.date); }
  $("#growth-list").innerHTML=state.growth.length?state.growth.slice(0,8).map(r=>`
    <div class="row"><span class="dot" style="background:#f5f5f2"></span>
      <div class="main"><b>${dateBR(r.date)}</b><small>IMC ${r.height>0?fmt(r.weight/((r.height/100)**2),1):"—"}</small></div>
      <div class="v">${fmt(r.weight,1)} kg<small>${fmt(r.height)} cm</small></div>
      <div class="acts">
        <button class="mini-btn" data-edit-growth="${r.id}" aria-label="Editar medida"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
        <button class="mini-btn" data-del-growth="${r.id}" aria-label="Excluir medida"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div></div>`).join("")
    : `<div class="empty"><b>Nenhuma medida ainda</b>Registre peso e altura para acompanhar o crescimento.</div>`;
  $("#a1c-list").innerHTML=state.a1c.length?state.a1c.slice(0,8).map(r=>`
    <div class="row"><span class="dot" style="background:var(--amber)"></span>
      <div class="main"><b>HbA1c</b><small>${dateBR(r.date)}</small></div>
      <div class="v">${fmt(r.value,1)}%</div>
      <div class="acts">
        <button class="mini-btn" data-edit-a1c="${r.id}" aria-label="Editar exame"><svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/></svg></button>
        <button class="mini-btn" data-del-a1c="${r.id}" aria-label="Excluir exame"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div></div>`).join("")
    : `<div class="empty"><b>Nenhum exame registrado</b>Adicione o resultado da HbA1c quando sair do laboratório.</div>`;

  $("#history-count").textContent=state.records.length?`${state.records.length} no total`:"";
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

/* ---------- registro ---------- */
function openSheet(id){ const el=$(id); el.classList.add("open"); el.setAttribute("aria-hidden","false"); document.body.style.overflow="hidden"; }
function closeSheets(){ $$(".sheet-wrap").forEach(el=>{el.classList.remove("open");el.setAttribute("aria-hidden","true");}); document.body.style.overflow=""; }
$$("[data-close]").forEach(el=>el.addEventListener("click",closeSheets));
document.addEventListener("keydown",e=>{ if(e.key==="Escape") closeSheets(); });

function renderChips(){
  $("#ctx-chips").innerHTML=CONTEXTS.map(c=>
    `<button type="button" class="chip ${c===state.context?"active":""}" data-ctx="${esc(c)}">${esc(c)}</button>`).join("");
  $$("#ctx-chips .chip").forEach(b=>b.onclick=()=>{ state.context=b.dataset.ctx; renderChips(); });
}
function renderEntry(){
  const v=state.entry?num(state.entry):null;
  $("#reg-num").textContent=v===null?"—":fmt(v);
  const stEl=$("#reg-state");
  if(v===null){ stEl.textContent="Digite o valor do glicosímetro"; stEl.style.color="var(--muted)"; }
  else{ const st=statusOf(v); stEl.textContent=st.label; stEl.style.color=st.color; }
  $("#btn-save").disabled=!(v>0&&v<=1000);
  refreshDose();
}
function openRegister(edit=null){
  state.editId=edit?.id||null;
  state.insulinTouched=!!edit;
  const now=new Date();
  state.context=contextForHour(now.getHours());
  state.entry=edit?String(edit.value):"";
  $("#reg-title").textContent=edit?"Editar registro":"Registrar glicemia";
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
  if(navigator.vibrate) navigator.vibrate(8);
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
  const btn=$("#btn-save"); btn.disabled=true; btn.textContent="Salvando…";
  try{
    if(state.editId) await updateDoc(doc(db,"glycemia_records",state.editId),payload);
    else await addDoc(glycemiaCol,payload);
    closeSheets(); orbPulse();
    toast(value<70?"Registro salvo. Atenção à hipoglicemia.":"Registro salvo.");
  }catch(e){ console.error(e); toast("Não foi possível salvar. Confira a conexão."); }
  btn.disabled=false; btn.textContent="Salvar registro";
};

/* crescimento / HbA1c */
function openGrowth(edit=null){
  state.editGrowthId=edit?.id||null;
  $("#growth-title").textContent=edit?"Editar medida":"Nova medida";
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
    closeSheets(); toast("Medida salva.");
  }catch(e){ console.error(e); toast("Não foi possível salvar a medida."); }
};
function openA1c(edit=null){
  state.editA1cId=edit?.id||null;
  $("#a1c-title").textContent=edit?"Editar exame de HbA1c":"Exame de HbA1c";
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
    closeSheets(); toast("Exame salvo.");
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

/* navegação */
function showTab(name){
  $$("nav button[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));
  $$(".tab").forEach(t=>t.classList.toggle("active",t.id===`tab-${name}`));
  window.scrollTo({top:0,behavior:"smooth"}); setOrbActive(name==="hoje");
}
$$("nav button[data-tab]").forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
$("#fab").onclick=()=>openRegister();
$$("#range-seg button").forEach(b=>b.onclick=()=>{
  state.range=num(b.dataset.range,30);
  $$("#range-seg button").forEach(x=>x.classList.toggle("active",x===b));
  renderAnalyses();
});

/* relatório */
$("#btn-print").onclick=()=>window.print();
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

/* profundidade: cards inclinam de leve seguindo o toque */
if(!matchMedia("(prefers-reduced-motion: reduce)").matches){
  document.addEventListener("pointermove",e=>{
    const card=e.target.closest?.(".metric,.card:not(.hero)");
    document.querySelectorAll(".tilting").forEach(c=>{ if(c!==card){c.classList.remove("tilting");c.style.transform="";} });
    if(!card) return;
    const r=card.getBoundingClientRect();
    const x=(e.clientX-r.left)/r.width-.5, y=(e.clientY-r.top)/r.height-.5;
    card.classList.add("tilting");
    card.style.transform=`perspective(700px) rotateX(${(-y*4).toFixed(2)}deg) rotateY(${(x*4).toFixed(2)}deg) translateY(-2px)`;
  },{passive:true});
  document.addEventListener("pointerup",()=>{
    document.querySelectorAll(".tilting").forEach(c=>{c.classList.remove("tilting");c.style.transform="";});
  },{passive:true});
}
