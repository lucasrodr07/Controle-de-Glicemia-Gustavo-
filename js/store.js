/* Estado central + configurações locais + assinaturas em tempo real do Firestore. */
import { glycemiaCol, growthCol, a1cCol, onSnapshot } from "./firebase.js";
import { num, tsOf } from "./utils.js";

const DEFAULT_SETTINGS = Object.freeze({ target:100, sensitivity:25, carbRatio:5, roundStep:0.5,
  patientName:"Gustavo de Souza Rodrigues" });
const CONTEXTS = ["Jejum","Antes do café","Depois do café","Antes do almoço","Depois do almoço",
  "Antes do jantar","Depois do jantar","Antes de dormir","Madrugada","Outro momento"];

function loadHipoEndsAt(){
  try{
    const t=Number(localStorage.getItem("glycemia_hipo_ends_at")||0);
    return t>Date.now()?t:0;
  }catch{ return 0; }
}
function persistHipoEndsAt(ts){
  try{
    if(ts>Date.now()) localStorage.setItem("glycemia_hipo_ends_at", String(ts));
    else localStorage.removeItem("glycemia_hipo_ends_at");
  }catch{}
}

const state = {
  records:[], growth:[], a1c:[],
  settings:loadSettings(),
  range:30, reportRange:30, homeCurveMode:"auto",
  historyFilter:"all", historyLimit:60,
  editId:null, editGrowthId:null, editA1cId:null,
  entry:"", context:"", insulinTouched:false,
  hipoTimer:null, hipoEndsAt:loadHipoEndsAt(),
  synced:false
};

function loadSettings(){
  try{ return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("glycemia_app_settings")||"{}") }; }
  catch{ return { ...DEFAULT_SETTINGS }; }
}
function persistSettings(){ localStorage.setItem("glycemia_app_settings", JSON.stringify(state.settings)); }

const normRecord=(id,d)=>({ id,...d, value:num(d.value), date:d.date||"", time:d.time||"",
  timestamp:Number.isFinite(Number(d.timestamp))?Number(d.timestamp):tsOf(d.date,d.time),
  carbs:d.carbs??d.carboidratos??null, insulin_applied:d.insulin_applied??d.insulina??null });
const normGrowth=(id,d)=>({ id,...d, date:d.date||"", weight:num(d.weight??d.peso),
  height:num(d.height??d.altura), timestamp:Number(d.timestamp)||tsOf(d.date) });
const normA1c=(id,d)=>({ id,...d, date:d.date||"", value:num(d.value??d.hba1c),
  timestamp:Number(d.timestamp)||tsOf(d.date) });

function subscribe(onChange, onError){
  const sortDesc = list => list.sort((a,b)=>b.timestamp-a.timestamp);
  onSnapshot(glycemiaCol, snap=>{
    state.records=sortDesc(snap.docs.map(d=>normRecord(d.id,d.data())));
    state.synced=true;
    onChange();
  }, onError);
  onSnapshot(growthCol, snap=>{
    state.growth=sortDesc(snap.docs.map(d=>normGrowth(d.id,d.data()))); onChange();
  }, onError);
  onSnapshot(a1cCol, snap=>{
    state.a1c=sortDesc(snap.docs.map(d=>normA1c(d.id,d.data()))); onChange();
  }, onError);
}

export { DEFAULT_SETTINGS, CONTEXTS, state, persistSettings, persistHipoEndsAt, subscribe };
