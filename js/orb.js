/* Esfera viva: WebGL puro, sem biblioteca. Uma gota orgânica que respira,
   muda de cor e ritmo com o estado da glicemia, cercada por anel orbital
   e partículas. Pausa fora da aba Hoje, com aba oculta e em reduced-motion
   desenha um quadro estático. Sem WebGL, o CSS mostra o fallback. */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform vec3  uColor;    /* cor do estado atual */
uniform vec3  uColor2;   /* cor para onde transita */
uniform float uMix;      /* 0..1 transição de cor */
uniform float uEnergy;   /* 0 calmo .. 1 agitado (hipo/alta) */
uniform vec2  uTilt;     /* inclinação toque/giroscópio */
uniform float uPulse;    /* pulso ao salvar/tocar */

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){
  float v=0., a=.5;
  for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.03+vec2(11.3,7.7); a*=.5; }
  return v;
}

void main(){
  vec2 uv = (gl_FragCoord.xy*2. - uRes) / min(uRes.x,uRes.y);
  uv += uTilt*.06;
  float t = uTime;
  vec3 col = mix(uColor, uColor2, uMix);
  vec3 outc = vec3(0.);

  /* halo ambiente */
  float d = length(uv);
  outc += col * .10 * exp(-d*1.7);

  /* partículas orbitais */
  for(int i=0;i<26;i++){
    float fi = float(i);
    float ang = fi*2.39996 + t*(.05+.012*mod(fi,5.))*(1.+.6*uEnergy);
    float rad = .86 + .16*sin(fi*7.3) + .03*sin(t*.7+fi);
    vec2 pp = vec2(cos(ang), sin(ang)*.92)*rad;
    pp.x += uTilt.x*.10*(rad-.7); pp.y += uTilt.y*.10*(rad-.7);
    float tw = .55+.45*sin(t*(1.4+mod(fi,4.)*.5)+fi*3.1);
    outc += col * tw * .5 * exp(-length(uv-pp)*46.);
  }

  /* anel orbital inclinado, atrás e na frente da esfera */
  vec2 rp = uv; rp.y /= .34;
  float ringD = abs(length(rp) - .98);
  float ring = smoothstep(.016,.004,ringD);
  float ringGlow = exp(-ringD*22.)*.35;
  float behind = step(uv.y, .02);
  outc += col * (ring*.75 + ringGlow) * behind;

  /* esfera orgânica: raio deformado por ruído que flui */
  float breathe = 1. + .028*sin(t*(1.15+1.5*uEnergy)) + uPulse*.10;
  float ang = atan(uv.y, uv.x);
  float wobble = fbm(vec2(cos(ang),sin(ang))*1.6 + vec2(t*.14, -t*.10)) - .5;
  float R = .60*breathe*(1. + wobble*(.10+.14*uEnergy));
  float sd = d - R;
  float body = smoothstep(.012,-.012,sd);

  if(body > 0.){
    vec2 sp = uv / R;                       /* -1..1 na esfera */
    float z = sqrt(max(0., 1.-dot(sp,sp)));
    vec3 n = normalize(vec3(sp, z));
    vec3 light = normalize(vec3(-.55+uTilt.x*.8, .65+uTilt.y*.8, .75));
    float diff = clamp(dot(n,light), 0., 1.);
    float fres = pow(1.-z, 2.6);
    /* superfície líquida: veios de luz fluindo */
    float flow = fbm(sp*2.6 + vec2(t*.16, t*.11) + fbm(sp*3.4-t*.07)*1.6);
    float veins = smoothstep(.58,.86,flow);
    vec3 deep = col*.16;
    vec3 mid  = col*(.42+.55*diff);
    vec3 surf = mix(deep, mid, diff);
    surf += col * veins * (.55+.5*diff);            /* energia interna */
    surf += vec3(1.) * pow(diff, 26.) * .55;        /* brilho especular */
    surf += col * fres * 1.15;                       /* borda luminosa */
    surf += col * uPulse * .5;
    outc = mix(outc, surf, body);
  }

  /* anel na frente */
  outc += col * (ring*.85 + ringGlow) * (1.-behind) * smoothstep(.0,.05,sd+.62);

  /* vinheta suave */
  outc *= 1. - .35*smoothstep(.9,1.7,d);
  gl_FragColor = vec4(outc, 1.);
}`;

const STATES = {
  ok:    { c:[0.19,0.82,0.35], energy:0.12 },
  high:  { c:[1.00,0.70,0.25], energy:0.55 },
  vhigh: { c:[1.00,0.42,0.08], energy:0.8 },
  low:   { c:[1.00,0.27,0.23], energy:1.0 },
  idle:  { c:[0.45,0.55,0.62], energy:0.05 },
};

let canvas, gl, uni, raf=null, running=false, visible=true, onHoje=true;
let cur={...STATES.idle}, from={...STATES.idle}, mixT=1, start=performance.now();
let tilt={x:0,y:0}, tiltTarget={x:0,y:0}, pulse=0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

function compile(type, src){
  const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
}

export function initOrb(el){
  canvas=el;
  try{ gl=canvas.getContext("webgl",{alpha:false,antialias:false,powerPreference:"low-power"}); }catch(e){ gl=null; }
  if(!gl){ canvas.classList.add("orb-fallback"); return false; }
  const vs=compile(gl.VERTEX_SHADER,VERT), fs=compile(gl.FRAGMENT_SHADER,FRAG);
  if(!vs||!fs){ canvas.classList.add("orb-fallback"); return false; }
  const prog=gl.createProgram();
  gl.attachShader(prog,vs); gl.attachShader(prog,fs); gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)){ canvas.classList.add("orb-fallback"); return false; }
  gl.useProgram(prog);
  const buf=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(prog,"p");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  uni={};
  ["uRes","uTime","uColor","uColor2","uMix","uEnergy","uTilt","uPulse"]
    .forEach(n=>uni[n]=gl.getUniformLocation(prog,n));
  resize();
  addEventListener("resize",resize);
  document.addEventListener("visibilitychange",()=>{
    visible=!document.hidden; sync();
  });
  /* toque arrasta a luz; soltar volta suave */
  let dragging=false;
  canvas.addEventListener("pointerdown",e=>{ dragging=true; pulse=Math.min(1,pulse+.7); move(e); });
  canvas.addEventListener("pointermove",e=>{ if(dragging) move(e); });
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>
    canvas.addEventListener(ev,()=>{ dragging=false; tiltTarget={x:0,y:0}; }));
  function move(e){
    const r=canvas.getBoundingClientRect();
    tiltTarget.x=((e.clientX-r.left)/r.width-.5)*2;
    tiltTarget.y=-((e.clientY-r.top)/r.height-.5)*2;
  }
  /* giroscópio só onde não exige permissão extra */
  if(window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission!=="function"){
    addEventListener("deviceorientation",e=>{
      if(e.gamma==null||dragging) return;
      tiltTarget.x=Math.max(-1,Math.min(1,e.gamma/28));
      tiltTarget.y=Math.max(-1,Math.min(1,(e.beta-42)/28));
    },{passive:true});
  }
  sync();
  return true;
}

function resize(){
  if(!canvas||!gl) return;
  const dpr=Math.min(devicePixelRatio||1, 1.75);
  const r=canvas.getBoundingClientRect();
  canvas.width=Math.max(2,Math.round(r.width*dpr));
  canvas.height=Math.max(2,Math.round(r.height*dpr));
  gl.viewport(0,0,canvas.width,canvas.height);
  if(reduced) draw(performance.now());
}

export function setOrbState(value){
  const key = value==null ? "idle"
    : value<70 ? "low" : value<=180 ? "ok" : value<=250 ? "high" : "vhigh";
  const next=STATES[key];
  if(next===cur) return;
  from={ c:mixColor(), energy:cur.energy };
  cur=next; mixT=0;
  if(reduced) draw(performance.now());
}
function mixColor(){
  const k=mixT>=1?1:mixT*mixT*(3-2*mixT);
  return from.c.map((v,i)=>v+(cur.c[i]-v)*k);
}
export function orbPulse(){ pulse=1; }
export function setOrbActive(active){ onHoje=active; sync(); }

function sync(){
  const should=visible&&onHoje&&gl;
  if(should&&!running&&!reduced){ running=true; raf=requestAnimationFrame(frame); }
  if(!should&&running){ running=false; cancelAnimationFrame(raf); }
  if(should&&reduced) draw(performance.now());
}
function frame(now){
  if(!running) return;
  draw(now);
  raf=requestAnimationFrame(frame);
}
function draw(now){
  if(!gl) return;
  const t=(now-start)/1000;
  if(mixT<1) mixT=Math.min(1,mixT+0.016);
  pulse*=0.94;
  tilt.x+=(tiltTarget.x-tilt.x)*.06;
  tilt.y+=(tiltTarget.y-tilt.y)*.06;
  const energy=from.energy+(cur.energy-from.energy)*(mixT>=1?1:mixT);
  gl.uniform2f(uni.uRes,canvas.width,canvas.height);
  gl.uniform1f(uni.uTime,reduced?8:t);
  gl.uniform3fv(uni.uColor,from.c);
  gl.uniform3fv(uni.uColor2,cur.c);
  gl.uniform1f(uni.uMix,mixT>=1?1:mixT*mixT*(3-2*mixT));
  gl.uniform1f(uni.uEnergy,energy);
  gl.uniform2f(uni.uTilt,tilt.x,tilt.y);
  gl.uniform1f(uni.uPulse,pulse);
  gl.drawArrays(gl.TRIANGLES,0,3);
}
