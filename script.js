(() => {
  'use strict';

  // --------------------------------------------------
  // Utilidades
  // --------------------------------------------------
  const rand = (min, max) => Math.random() * (max - min) + min;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeOutBack = (t) => {
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  };

  const prefersReduced = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --------------------------------------------------
  // DOM
  // --------------------------------------------------
  const skyCanvas = document.getElementById('sky');
  const treeCanvas = document.getElementById('tree');
  const messageEl = document.getElementById('message');
  const replayBtn = document.getElementById('replay');

  const skyCtx = skyCanvas.getContext('2d');
  const treeCtx = treeCanvas.getContext('2d');

  // --------------------------------------------------
  // Estado
  // --------------------------------------------------
  let W = 0;
  let H = 0;
  let dpr = 1;
  let lights = [];
  let snow = [];
  let bgStars = [];
  let starTop = null;
  let startTime = 0;
  let lastTime = 0;
  let rafId = null;
  let running = false;
  let revealDuration = 4200; // ms para que aparezcan todas las luces
  let messageShown = false;

  // Paleta de luces navideñas
  const PALETTE = [
    { h: 45, s: 100, l: 70 },  // dorado cálido
    { h: 45, s: 100, l: 88 },  // amarillo suave
    { h: 6, s: 90, l: 66 },    // rojo
    { h: 130, s: 70, l: 62 },  // verde
    { h: 195, s: 90, l: 72 },  // celeste
    { h: 330, s: 85, l: 72 },  // rosa
    { h: 25, s: 95, l: 68 },   // naranja
    { h: 170, s: 75, l: 65 },  // turquesa
  ];

  function pickColor() {
    return PALETTE[Math.floor(Math.random() * PALETTE.length)];
  }

  function hsl(c, a = 1) {
    return `hsla(${c.h}, ${c.s}%, ${c.l}%, ${a})`;
  }

  // --------------------------------------------------
  // Medidas del árbol (responsivo)
  // --------------------------------------------------
  function getTreeMetrics() {
    const isSmall = W < 480;
    const isLandscape = W > H;

    // Área disponible para el árbol (dejamos espacio para el mensaje abajo)
    const topMargin = H * (isLandscape ? 0.08 : 0.1);
    const bottomReserve = H * (isLandscape ? 0.22 : 0.28);
    const availableH = H - topMargin - bottomReserve;

    const treeH = clamp(availableH * 0.92, 260, H * 0.68);
    const treeW = clamp(treeH * (isSmall ? 0.72 : 0.78), 180, W * 0.86);

    const centerX = W * 0.5;
    const topY = topMargin + (availableH - treeH) * 0.35;
    const bottomY = topY + treeH;

    // Tronco
    const trunkW = treeW * 0.12;
    const trunkH = treeH * 0.1;
    const trunkTop = bottomY - treeH * 0.02;
    const trunkBottom = trunkTop + trunkH;

    return {
      centerX,
      topY,
      bottomY,
      treeH,
      treeW,
      trunkW,
      trunkH,
      trunkTop,
      trunkBottom,
      baseRadius: treeW / 2,
    };
  }

  // --------------------------------------------------
  // Construcción de las luces del árbol
  // --------------------------------------------------
  function buildLights() {
    lights = [];
    const m = getTreeMetrics();
    const { centerX, topY, treeH, baseRadius, trunkTop, trunkBottom, trunkW } = m;

    // 1. Luces de contorno y relleno del árbol (forma de pino por capas)
    const tiers = 5; // niveles del pino
    const pointsPerTierBase = Math.max(28, Math.floor(W < 480 ? 34 : 46));

    for (let t = 0; t < tiers; t++) {
      const tierTop = topY + (treeH * t) / tiers;
      const tierBottom = topY + (treeH * (t + 1)) / tiers;
      const tierH = tierBottom - tierTop;
      // Cada nivel se ensancha progresivamente
      const topWidthFactor = 0.18 + (t / tiers) * 0.55;
      const bottomWidthFactor = 0.32 + ((t + 1) / tiers) * 0.72;
      const count = pointsPerTierBase + t * 10;

      for (let i = 0; i < count; i++) {
        const yNorm = Math.random(); // 0 = top of tier, 1 = bottom
        const y = tierTop + yNorm * tierH;
        const widthFactor = lerp(topWidthFactor, bottomWidthFactor, Math.pow(yNorm, 0.85));
        const halfW = baseRadius * widthFactor;

        // Distribución: más densidad en bordes y algo de relleno
        let xNorm;
        const r = Math.random();
        if (r < 0.45) {
          // Borde izquierdo o derecho
          const side = Math.random() < 0.5 ? -1 : 1;
          xNorm = side * (0.82 + Math.random() * 0.18);
        } else if (r < 0.75) {
          // Relleno uniforme
          xNorm = rand(-0.9, 0.9);
        } else {
          // Cerca del centro con dispersión
          xNorm = rand(-0.5, 0.5);
        }

        // Pequeña muesca para simular ramas (más ancho en la base de cada nivel)
        const notch = 1 - Math.pow(1 - yNorm, 2) * 0.08;
        const x = centerX + xNorm * halfW * notch;

        const color = pickColor();
        const radius = rand(2.2, 4.2) * (W < 480 ? 0.9 : 1);

        // El orden de aparición: de abajo hacia arriba con algo de azar
        const globalYNorm = (y - topY) / treeH; // 0 arriba, 1 abajo
        const appearBase = (1 - globalYNorm) * 0.82; // abajo primero
        const appearJitter = rand(-0.08, 0.12);
        const appear = clamp(appearBase + appearJitter, 0, 1);

        lights.push({
          x,
          y,
          color,
          radius,
          baseRadius: radius,
          phase: rand(0, Math.PI * 2),
          twinkleSpeed: rand(1.2, 2.8),
          twinkleAmp: rand(0.25, 0.55),
          appear, // 0..1 momento relativo de aparición
          sparkle: rand(0.4, 1),
        });
      }
    }

    // 2. Una guirnalda espiral de luces doradas para dar estructura
    const garlandPoints = Math.max(60, Math.floor(treeH / 5));
    for (let i = 0; i < garlandPoints; i++) {
      const p = i / (garlandPoints - 1);
      const y = topY + p * treeH * 0.98;
      const widthFactor = 0.15 + p * 0.85;
      const halfW = baseRadius * widthFactor;
      const angle = p * Math.PI * 6; // vueltas de espiral
      const x = centerX + Math.sin(angle) * halfW * 0.92;
      lights.push({
        x,
        y,
        color: { h: 45, s: 100, l: 78 },
        radius: rand(2.0, 3.2) * (W < 480 ? 0.9 : 1),
        baseRadius: rand(2.0, 3.2) * (W < 480 ? 0.9 : 1),
        phase: rand(0, Math.PI * 2),
        twinkleSpeed: rand(1.5, 2.5),
        twinkleAmp: rand(0.2, 0.4),
        appear: clamp((1 - p) * 0.85 + rand(-0.05, 0.05), 0, 1),
        sparkle: rand(0.5, 1),
      });
    }

    // 3. Tronco (lucecitas cálidas discretas)
    const trunkCount = 18;
    for (let i = 0; i < trunkCount; i++) {
      const x = centerX + rand(-trunkW * 0.45, trunkW * 0.45);
      const y = trunkTop + rand(0, trunkBottom - trunkTop);
      lights.push({
        x,
        y,
        color: { h: 30, s: 70, l: 55 },
        radius: rand(1.8, 2.8),
        baseRadius: rand(1.8, 2.8),
        phase: rand(0, Math.PI * 2),
        twinkleSpeed: rand(0.8, 1.6),
        twinkleAmp: rand(0.15, 0.3),
        appear: rand(0.0, 0.18), // aparece temprano (abajo)
        sparkle: rand(0.3, 0.6),
      });
    }

    // 4. Estrella superior
    starTop = {
      x: centerX,
      y: topY - treeH * 0.045,
      outerR: clamp(treeH * 0.055, 14, 28),
      innerR: clamp(treeH * 0.024, 6, 12),
      appear: 0.92, // aparece casi al final
      phase: 0,
    };
  }

  // --------------------------------------------------
  // Estrellas de fondo y nieve
  // --------------------------------------------------
  function buildBackground() {
    bgStars = [];
    const count = Math.floor(clamp((W * H) / 3500, 60, 180));
    for (let i = 0; i < count; i++) {
      bgStars.push({
        x: Math.random() * W,
        y: Math.random() * H * 0.75,
        r: rand(0.4, 1.8),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.4, 1.2),
        base: rand(0.25, 0.85),
      });
    }

    snow = [];
    const snowCount = Math.floor(clamp((W * H) / 8000, 35, 110));
    for (let i = 0; i < snowCount; i++) {
      snow.push(makeFlake(true));
    }
  }

  function makeFlake(randomY) {
    return {
      x: rand(0, W),
      y: randomY ? rand(-H, H) : rand(-20, -5),
      r: rand(1, 3.2),
      speed: rand(18, 42),
      drift: rand(-12, 12),
      phase: rand(0, Math.PI * 2),
      alpha: rand(0.35, 0.85),
    };
  }

  // --------------------------------------------------
  // Dibujo: cielo
  // --------------------------------------------------
  function drawSky(time) {
    skyCtx.clearRect(0, 0, W, H);

    // Estrellas de fondo
    for (let i = 0; i < bgStars.length; i++) {
      const s = bgStars[i];
      const tw = s.base + (1 - s.base) * (0.5 + 0.5 * Math.sin(time * 0.001 * s.speed + s.phase));
      skyCtx.beginPath();
      skyCtx.fillStyle = `rgba(255, 255, 245, ${tw * 0.9})`;
      skyCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      skyCtx.fill();
    }

    // Nieve
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      skyCtx.beginPath();
      skyCtx.fillStyle = `rgba(240, 248, 255, ${f.alpha})`;
      skyCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      skyCtx.fill();
    }
  }

  function updateSnow(dt) {
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      f.y += f.speed * dt;
      f.x += (f.drift + Math.sin(f.y * 0.01 + f.phase) * 10) * dt;
      if (f.y > H + 10) {
        snow[i] = makeFlake(false);
        snow[i].x = rand(0, W);
      }
      if (f.x < -10) f.x = W + 10;
      if (f.x > W + 10) f.x = -10;
    }
  }

  // --------------------------------------------------
  // Dibujo: estrella superior
  // --------------------------------------------------
  function drawStar(time, globalProgress) {
    if (!starTop) return;
    const p = clamp((globalProgress - starTop.appear) / 0.08, 0, 1);
    if (p <= 0) return;

    const eased = easeOutBack(p);
    const pulse = 1 + 0.08 * Math.sin(time * 0.0025);
    const rOuter = starTop.outerR * eased * pulse;
    const rInner = starTop.innerR * eased * pulse;
    const { x, y } = starTop;
    const rotation = -Math.PI / 2 + Math.sin(time * 0.0005) * 0.05;

    // Halo
    const glowR = rOuter * 3.2;
    const grad = treeCtx.createRadialGradient(x, y, rOuter * 0.2, x, y, glowR);
    grad.addColorStop(0, `rgba(255, 244, 190, ${0.95 * p})`);
    grad.addColorStop(0.35, `rgba(255, 220, 120, ${0.45 * p})`);
    grad.addColorStop(1, 'rgba(255, 220, 120, 0)');
    treeCtx.fillStyle = grad;
    treeCtx.beginPath();
    treeCtx.arc(x, y, glowR, 0, Math.PI * 2);
    treeCtx.fill();

    // Estrella de 5 puntas
    treeCtx.save();
    treeCtx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = rotation + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0) treeCtx.moveTo(px, py);
      else treeCtx.lineTo(px, py);
    }
    treeCtx.closePath();
    treeCtx.fillStyle = `rgba(255, 246, 200, ${0.98 * p})`;
    treeCtx.shadowColor = 'rgba(255, 230, 120, 0.95)';
    treeCtx.shadowBlur = 25 * p;
    treeCtx.fill();
    treeCtx.restore();
  }

  // --------------------------------------------------
  // Dibujo: árbol de luces
  // --------------------------------------------------
  function drawTree(time, globalProgress) {
    treeCtx.clearRect(0, 0, W, H);

    const m = getTreeMetrics();
    const { centerX, topY, treeH, baseRadius } = m;

    // Resplandor suave detrás del árbol
    const treeReveal = clamp(globalProgress / 0.9, 0, 1);
    if (treeReveal > 0) {
      const glowY = topY + treeH * 0.55;
      const glowR = baseRadius * 1.25;
      const g = treeCtx.createRadialGradient(centerX, glowY, glowR * 0.1, centerX, glowY, glowR);
      g.addColorStop(0, `rgba(80, 160, 120, ${0.10 * treeReveal})`);
      g.addColorStop(0.5, `rgba(40, 100, 80, ${0.06 * treeReveal})`);
      g.addColorStop(1, 'rgba(20, 60, 50, 0)');
      treeCtx.fillStyle = g;
      treeCtx.beginPath();
      treeCtx.arc(centerX, glowY, glowR, 0, Math.PI * 2);
      treeCtx.fill();
    }

    // Luces
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      const local = clamp((globalProgress - L.appear) / 0.12, 0, 1);
      if (local <= 0) continue;

      const appearEase = easeOutCubic(local);
      const pop = local < 1 ? (1 + (1 - local) * 0.6) : 1; // pequeño "pop" al aparecer

      // Parpadeo
      const tw = 0.5 + 0.5 * Math.sin(time * 0.001 * L.twinkleSpeed + L.phase);
      const tw2 = 0.5 + 0.5 * Math.sin(time * 0.0017 * L.twinkleSpeed + L.phase * 1.7);
      const twinkle = (1 - L.twinkleAmp) + L.twinkleAmp * (tw * 0.7 + tw2 * 0.3);

      const alpha = appearEase * (0.55 + 0.45 * twinkle);
      const radius = L.baseRadius * appearEase * pop * (0.85 + 0.2 * twinkle);

      // Halo de la luz
      const glowRadius = radius * (3.2 + 1.2 * twinkle);
      const glow = treeCtx.createRadialGradient(L.x, L.y, 0, L.x, L.y, glowRadius);
      glow.addColorStop(0, hsl({ h: L.color.h, s: L.color.s, l: Math.min(95, L.color.l + 20) }, 0.95 * alpha));
      glow.addColorStop(0.35, hsl(L.color, 0.55 * alpha));
      glow.addColorStop(1, hsl(L.color, 0));
      treeCtx.fillStyle = glow;
      treeCtx.beginPath();
      treeCtx.arc(L.x, L.y, glowRadius, 0, Math.PI * 2);
      treeCtx.fill();

      // Núcleo brillante
      treeCtx.beginPath();
      treeCtx.fillStyle = hsl(
        { h: L.color.h, s: Math.min(100, L.color.s + 5), l: Math.min(96, L.color.l + 28) },
        0.95 * alpha
      );
      treeCtx.arc(L.x, L.y, radius, 0, Math.PI * 2);
      treeCtx.fill();

      // Pequeño destello blanco en el centro (para algunas luces)
      if (L.sparkle > 0.65 && radius > 1.5) {
        treeCtx.beginPath();
        treeCtx.fillStyle = `rgba(255, 255, 255, ${0.55 * alpha * twinkle})`;
        treeCtx.arc(L.x - radius * 0.2, L.y - radius * 0.2, radius * 0.35, 0, Math.PI * 2);
        treeCtx.fill();
      }
    }

    // Estrella
    drawStar(time, globalProgress);

    // Brillo base en el suelo (reflejo)
    if (treeReveal > 0.2) {
      const baseY = m.bottomY + m.trunkH * 0.6;
      const reflectAlpha = clamp((treeReveal - 0.2) / 0.8, 0, 1) * 0.35;
      const rg = treeCtx.createRadialGradient(centerX, baseY, 10, centerX, baseY, baseRadius * 1.1);
      rg.addColorStop(0, `rgba(255, 230, 150, ${reflectAlpha})`);
      rg.addColorStop(0.4, `rgba(120, 200, 160, ${reflectAlpha * 0.5})`);
      rg.addColorStop(1, 'rgba(100, 180, 140, 0)');
      treeCtx.fillStyle = rg;
      treeCtx.beginPath();
      treeCtx.ellipse(centerX, baseY, baseRadius * 1.1, baseRadius * 0.25, 0, 0, Math.PI * 2);
      treeCtx.fill();
    }
  }

  // --------------------------------------------------
  // Bucle de animación
  // --------------------------------------------------
  function frame(timestamp) {
    if (!running) return;

    if (!startTime) startTime = timestamp;
    const elapsed = timestamp - startTime;
    const dt = Math.min((timestamp - (lastTime || timestamp)) / 1000, 0.05);
    lastTime = timestamp;

    const globalProgress = prefersReduced() ? 1 : clamp(elapsed / revealDuration, 0, 1);

    updateSnow(dt);
    drawSky(timestamp);
    drawTree(timestamp, globalProgress);

    // Mostrar mensaje cuando el árbol está casi completo
    if (!messageShown && globalProgress >= 0.98) {
      messageShown = true;
      // Pequeña pausa para que se aprecie la estrella antes del mensaje
      setTimeout(() => {
        messageEl.classList.add('is-visible');
        replayBtn.classList.add('is-visible');
      }, prefersReduced() ? 0 : 500);
    }

    rafId = window.requestAnimationFrame(frame);
  }

  // --------------------------------------------------
  // Layout / resize
  // --------------------------------------------------
  function setCanvasSize(canvas, ctx) {
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function layout() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    setCanvasSize(skyCanvas, skyCtx);
    setCanvasSize(treeCanvas, treeCtx);

    buildLights();
    buildBackground();
  }

  // --------------------------------------------------
  // Control
  // --------------------------------------------------
  function stop() {
    running = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function start() {
    stop();
    startTime = 0;
    lastTime = 0;
    messageShown = false;
    messageEl.classList.remove('is-visible');
    replayBtn.classList.remove('is-visible');
    running = true;
    rafId = window.requestAnimationFrame(frame);
  }

  function resetAndStart() {
    // Regenerar luces para que cada repetición tenga un toque distinto
    buildLights();
    buildBackground();
    drawSky(performance.now());
    start();
  }

  // --------------------------------------------------
  // Eventos
  // --------------------------------------------------
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    // Debounce para evitar recalcular en cada frame del resize en móvil
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const prevW = W;
      const prevH = H;
      const finished = messageShown;
      layout();

      if (Math.abs(prevW - W) > 40 || Math.abs(prevH - H) > 80) {
        // Cambio significativo: reiniciar la animación
        start();
      } else if (finished) {
        // Cambio pequeño y ya terminó: mantener estado final con parpadeo
        stop();
        messageShown = true;
        messageEl.classList.add('is-visible');
        replayBtn.classList.add('is-visible');
        running = true;
        startTime = performance.now() - revealDuration;
        lastTime = 0;
        rafId = window.requestAnimationFrame(frame);
      } else {
        // Cambio pequeño durante la animación: reiniciar para evitar desajustes
        start();
      }
    }, 150);
  });

  // Evitar scroll/bounce en móviles dentro de la escena
  document.addEventListener('touchmove', (e) => {
    if (e.target.closest('.replay')) return;
    e.preventDefault();
  }, { passive: false });

  replayBtn.addEventListener('click', (e) => {
    e.preventDefault();
    resetAndStart();
  });

  // --------------------------------------------------
  // Inicio
  // --------------------------------------------------
  function init() {
    layout();
    // Si el tamaño aún no está listo, reintentar
    if (W < 50 || H < 50) {
      setTimeout(init, 60);
      return;
    }
    // Dibujar un primer frame de fondo antes de animar
    drawSky(0);
    start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
