/* Oceano vivo MARÉ — Canvas 2D físico leve (60fps em celular intermediário).
   Profundidade pelágica, raios de luz atravessando a água, maré subindo e descendo
   com a glicemia, espuma sutil na crista, partículas de luz e ondulação ao toque.
   Respeita prefers-reduced-motion, modo discreto e pausa fora da aba Hoje. */

const OCEAN_THEMES = {
  light: {
    atlantic: {
      skyTop: "#EDF5F4", skyBot: "#D9ECEA",
      backWave: "rgba(32, 128, 132, 0.22)",
      midWave: "rgba(22, 114, 120, 0.34)",
      waterTop: "#2A8F92", waterMid: "#186772", waterDeep: "#0D3F4F",
      ray: "rgba(218, 252, 248, 0.22)",
      foam: "rgba(248, 253, 252, 0.82)",
      foamSoft: "rgba(215, 244, 242, 0.34)",
      mote: "rgba(235, 252, 250, 0.55)"
    },
    lagoon: {
      skyTop: "#ECF5FA", skyBot: "#D5EAF5",
      backWave: "rgba(34, 134, 174, 0.22)",
      midWave: "rgba(24, 118, 160, 0.34)",
      waterTop: "#2D98BD", waterMid: "#196C94", waterDeep: "#0E4262",
      ray: "rgba(220, 248, 255, 0.24)",
      foam: "rgba(248, 253, 255, 0.84)",
      foamSoft: "rgba(212, 241, 252, 0.34)",
      mote: "rgba(235, 250, 255, 0.55)"
    },
    coral: {
      skyTop: "#F8F3ED", skyBot: "#EDE0D4",
      backWave: "rgba(48, 124, 128, 0.20)",
      midWave: "rgba(34, 106, 114, 0.32)",
      waterTop: "#3B8C8E", waterMid: "#23626C", waterDeep: "#143D48",
      ray: "rgba(255, 238, 214, 0.26)",
      foam: "rgba(255, 250, 244, 0.82)",
      foamSoft: "rgba(246, 226, 206, 0.34)",
      mote: "rgba(255, 245, 232, 0.55)"
    },
    abyss: {
      skyTop: "#EEF2F7", skyBot: "#D9E3EE",
      backWave: "rgba(48, 92, 138, 0.22)",
      midWave: "rgba(36, 78, 124, 0.34)",
      waterTop: "#3B6E9E", waterMid: "#234C78", waterDeep: "#132E4E",
      ray: "rgba(214, 234, 255, 0.22)",
      foam: "rgba(245, 250, 255, 0.80)",
      foamSoft: "rgba(206, 224, 244, 0.32)",
      mote: "rgba(230, 242, 255, 0.50)"
    }
  },
  dark: {
    atlantic: {
      skyTop: "#0C181E", skyBot: "#10242C",
      backWave: "rgba(44, 146, 146, 0.18)",
      midWave: "rgba(32, 124, 128, 0.28)",
      waterTop: "#1E6F74", waterMid: "#114752", waterDeep: "#07222B",
      ray: "rgba(128, 232, 224, 0.14)",
      foam: "rgba(196, 244, 240, 0.62)",
      foamSoft: "rgba(104, 206, 200, 0.24)",
      mote: "rgba(175, 242, 238, 0.45)"
    },
    lagoon: {
      skyTop: "#0A1720", skyBot: "#0F2433",
      backWave: "rgba(46, 152, 194, 0.18)",
      midWave: "rgba(32, 126, 168, 0.28)",
      waterTop: "#1E789E", waterMid: "#114B6E", waterDeep: "#072338",
      ray: "rgba(136, 226, 255, 0.15)",
      foam: "rgba(202, 242, 255, 0.62)",
      foamSoft: "rgba(106, 198, 234, 0.24)",
      mote: "rgba(182, 236, 255, 0.45)"
    },
    coral: {
      skyTop: "#151416", skyBot: "#1E2226",
      backWave: "rgba(62, 134, 136, 0.18)",
      midWave: "rgba(42, 110, 116, 0.28)",
      waterTop: "#2A6E72", waterMid: "#18464E", waterDeep: "#0B232A",
      ray: "rgba(246, 206, 174, 0.14)",
      foam: "rgba(248, 230, 214, 0.58)",
      foamSoft: "rgba(220, 176, 148, 0.22)",
      mote: "rgba(248, 224, 202, 0.42)"
    },
    abyss: {
      skyTop: "#0B121B", skyBot: "#122031",
      backWave: "rgba(66, 114, 168, 0.18)",
      midWave: "rgba(46, 90, 142, 0.28)",
      waterTop: "#295582", waterMid: "#18375A", waterDeep: "#0A1B30",
      ray: "rgba(156, 204, 255, 0.14)",
      foam: "rgba(208, 230, 255, 0.58)",
      foamSoft: "rgba(128, 178, 232, 0.22)",
      mote: "rgba(188, 220, 255, 0.42)"
    }
  }
};

/* Tonalidade sutil do estado clínico na luz superficial (sem perder o oceano) */
const STATE_TINTS = {
  target: null,
  high: "rgba(235, 172, 68, 0.16)",
  veryHigh: "rgba(226, 108, 62, 0.20)",
  low: "rgba(224, 78, 78, 0.22)",
  severe: "rgba(224, 62, 62, 0.26)"
};

export function createOceanCanvas(canvas) {
  if (!canvas) return { setState() {}, setActive() {}, resize() {}, destroy() {} };
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return { setState() {}, setActive() {}, resize() {}, destroy() {} };

  let W = 0, H = 0, dpr = 1;
  let rafId = 0;
  let active = true;
  let time = 0;
  let lastTs = 0;

  /* Estado físico amortecido da maré */
  let currentLevel = 0.48;
  let targetLevel = 0.48;
  let stateKey = "target";
  let themeMode = "light";
  let paletteKey = "atlantic";
  let discreet = false;

  /* Ondulação física ao toque */
  let ripple = { x: 0.5, amp: 0, phase: 0 };

  /* Partículas sutis de luz / microbolhas suspensas na coluna d'água */
  const motes = Array.from({ length: 22 }, (_, i) => ({
    x: (i * 0.6180339887) % 1,
    y: 0.12 + ((i * 0.37) % 0.82),
    r: 0.9 + (i % 4) * 0.45,
    speed: 0.008 + (i % 5) * 0.0035,
    drift: 0.4 + (i % 3) * 0.35,
    phase: i * 1.7
  }));

  const prefersReduced = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = Math.round(rect.width);
    H = Math.round(rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFrame(time);
  }

  /* Altura física multi-harmônica da superfície (não repete padrão seno simples) */
  function waveY(nx, baseY, t, ampScale, phaseOffset) {
    const w1 = Math.sin(nx * 5.2 + t * 0.85 + phaseOffset) * 5.4;
    const w2 = Math.sin(nx * 11.4 - t * 1.18 + phaseOffset * 1.7) * 2.3;
    const w3 = Math.cos(nx * 19.8 + t * 1.65 + phaseOffset * 0.6) * 0.95;
    let rpl = 0;
    if (ripple.amp > 0.05) {
      const dist = Math.abs(nx - ripple.x);
      rpl = Math.cos(dist * 26 - ripple.phase) * ripple.amp * Math.exp(-dist * 7.5);
    }
    return baseY + (w1 + w2 + w3) * ampScale + rpl;
  }

  function drawWaveBody(baseY, t, ampScale, phaseOffset, fillStyle, steps = 54) {
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i <= steps; i++) {
      const nx = i / steps;
      const y = waveY(nx, baseY, t, ampScale, phaseOffset);
      ctx.lineTo(nx * W, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  function drawFrame(t) {
    if (!W || !H) return;
    const pal = (OCEAN_THEMES[themeMode] || OCEAN_THEMES.light)[paletteKey] || OCEAN_THEMES.light.atlantic;

    /* 1. Horizonte / superfície atmosférica acima da maré */
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(0.55, pal.skyBot);
    skyGrad.addColorStop(1, pal.waterDeep);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    /* Nível físico da linha d'água (0 = fundo, 1 = topo) */
    const effLevel = discreet ? 0.46 : currentLevel;
    const surfaceY = H * (0.76 - effLevel * 0.42);
    const swellAmp = discreet ? 0.6 : (stateKey === "low" || stateKey === "severe" ? 1.18 : 0.95);

    /* 2. Camadas distantes de profundidade */
    drawWaveBody(surfaceY - 12, t * 0.62, swellAmp * 0.85, 2.1, pal.backWave, 44);
    drawWaveBody(surfaceY - 5, t * 0.82, swellAmp * 0.92, 4.3, pal.midWave, 48);

    /* 3. Coluna principal do oceano com gradiente de profundidade real */
    const waterGrad = ctx.createLinearGradient(0, surfaceY - 10, 0, H);
    waterGrad.addColorStop(0, pal.waterTop);
    waterGrad.addColorStop(0.46, pal.waterMid);
    waterGrad.addColorStop(1, pal.waterDeep);

    ctx.save();
    ctx.beginPath();
    const steps = 60;
    const crestPts = [];
    ctx.moveTo(0, H);
    for (let i = 0; i <= steps; i++) {
      const nx = i / steps;
      const x = nx * W;
      const y = waveY(nx, surfaceY, t, swellAmp, 0);
      crestPts.push({ x, y });
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = waterGrad;
    ctx.fill();

    /* Clip interno da água para raios de luz, tonalidade de estado e partículas */
    ctx.clip();

    /* Tonalidade sutil de estado na camada fótica (desligada no modo discreto) */
    const tint = !discreet ? STATE_TINTS[stateKey] : null;
    if (tint) {
      const tintGrad = ctx.createLinearGradient(0, surfaceY - 8, 0, surfaceY + H * 0.45);
      tintGrad.addColorStop(0, tint);
      tintGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = tintGrad;
      ctx.fillRect(0, surfaceY - 16, W, H);
    }

    /* 4. Raios volumétricos de luz atravessando a água (caustics suaves) */
    ctx.save();
    ctx.globalCompositeOperation = themeMode === "dark" ? "screen" : "lighter";
    const rays = [
      { x: 0.16, w: 0.15, tilt: 0.18, ph: 0.3 },
      { x: 0.44, w: 0.22, tilt: 0.14, ph: 1.9 },
      { x: 0.74, w: 0.17, tilt: 0.16, ph: 3.4 }
    ];
    for (const r of rays) {
      const sway = Math.sin(t * 0.35 + r.ph) * W * 0.045;
      const topX = r.x * W + sway;
      const topW = r.w * W;
      const botX = topX + H * r.tilt;
      const botW = topW * 1.65;
      const rayGrad = ctx.createLinearGradient(topX, surfaceY - 8, botX, H);
      rayGrad.addColorStop(0, pal.ray);
      rayGrad.addColorStop(0.55, pal.ray.replace(/[\d.]+\)$/, "0.06)"));
      rayGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(topX - topW * 0.5, surfaceY - 18);
      ctx.lineTo(topX + topW * 0.5, surfaceY - 18);
      ctx.lineTo(botX + botW * 0.5, H);
      ctx.lineTo(botX - botW * 0.5, H);
      ctx.closePath();
      ctx.fill();
    }

    /* 5. Partículas sutis de luz / microbolhas suspensas */
    ctx.fillStyle = pal.mote;
    for (const m of motes) {
      const py = surfaceY + 14 + (((m.y - t * m.speed) % 1 + 1) % 1) * (H - surfaceY);
      const px = m.x * W + Math.sin(t * 0.7 + m.phase) * 9 * m.drift;
      const depthFade = Math.max(0, 1 - (py - surfaceY) / (H - surfaceY + 20));
      ctx.globalAlpha = depthFade * (discreet ? 0.25 : 0.65);
      ctx.beginPath();
      ctx.arc(px, py, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    /* Reflexo subsuperficial logo abaixo da crista */
    ctx.beginPath();
    for (let i = 0; i < crestPts.length; i++) {
      const p = crestPts[i];
      if (i === 0) ctx.moveTo(p.x, p.y + 3);
      else ctx.lineTo(p.x, p.y + 3);
    }
    ctx.strokeStyle = pal.foamSoft;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.restore(); /* fim do clip */

    /* 6. Crista de espuma e brilho especular fino na linha d'água */
    ctx.beginPath();
    for (let i = 0; i < crestPts.length; i++) {
      const p = crestPts[i];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = pal.foam;
    ctx.lineWidth = 1.65;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  function tick(ts) {
    if (!active || document.hidden || prefersReduced()) {
      rafId = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    time += dt;
    /* Interpolação física amortecida da altura da maré */
    currentLevel += (targetLevel - currentLevel) * Math.min(1, dt * 3.2);
    if (ripple.amp > 0.02) {
      ripple.phase += dt * 11;
      ripple.amp *= Math.exp(-dt * 2.6);
    } else {
      ripple.amp = 0;
    }

    drawFrame(time);
    rafId = requestAnimationFrame(tick);
  }

  function ensureRunning() {
    if (prefersReduced()) {
      currentLevel = targetLevel;
      drawFrame(time);
      return;
    }
    if (active && !document.hidden && !rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  /* Interação tátil: tocar no oceano cria ondulação suave */
  function onPointer(e) {
    if (prefersReduced()) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    ripple.x = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
    ripple.amp = Math.min(7.5, ripple.amp + 4.2);
    ripple.phase = 0;
    ensureRunning();
  }
  canvas.addEventListener("pointerdown", onPointer, { passive: true });

  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  const onVis = () => { if (!document.hidden) ensureRunning(); };
  document.addEventListener("visibilitychange", onVis);

  resize();
  ensureRunning();

  return {
    setState({ level, key, theme, palette, isDiscreet }) {
      if (Number.isFinite(level)) targetLevel = Math.max(0.12, Math.min(0.88, level));
      if (key) stateKey = key;
      if (theme) themeMode = theme;
      if (palette) paletteKey = palette;
      if (typeof isDiscreet === "boolean") discreet = isDiscreet;
      if (prefersReduced()) {
        currentLevel = targetLevel;
        drawFrame(time);
      } else {
        drawFrame(time);
        ensureRunning();
      }
    },
    setActive(flag) {
      active = !!flag;
      if (active) ensureRunning();
      else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    },
    resize,
    destroy() {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", onPointer);
    }
  };
}
