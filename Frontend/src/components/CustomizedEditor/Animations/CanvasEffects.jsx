import React, { useEffect, useRef } from 'react';

const useCanvasLoop = (drawFactory) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let state = null;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, w);
      height = Math.max(1, h);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      state = drawFactory.init(width, height, state);
    };

    resize();
    let ro;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      ro = new ResizeObserver(resize);
      ro.observe(canvas.parentElement);
    } else {
      window.addEventListener('resize', resize);
    }

    let lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      drawFactory.render(ctx, width, height, state, now / 1000, dt);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', resize);
    };
  }, [drawFactory]);

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};

// 1. Glossy 3D-shaded Balloons with swaying curved strings
const balloonsFactory = {
  init: (w, h) => {
    const palette = [
      ['#fb7185', '#be123c'],
      ['#818cf8', '#4338ca'],
      ['#2dd4bf', '#0f766e'],
      ['#facc15', '#ca8a04'],
      ['#f472b6', '#be185d'],
      ['#38bdf8', '#0369a1'],
    ];
    return Array.from({ length: 24 }, () => {
      const [light, dark] = palette[Math.floor(Math.random() * palette.length)];
      const r = 16 + Math.random() * 18;
      return {
        x: Math.random() * w,
        y: Math.random() * (h + 200),
        r,
        speed: 28 + Math.random() * 34,
        phase: Math.random() * Math.PI * 2,
        sway: 10 + Math.random() * 16,
        light,
        dark,
        opacity: 0.72 + Math.random() * 0.22,
      };
    });
  },
  render: (ctx, w, h, items, t, dt) => {
    ctx.clearRect(0, 0, w, h);
    for (const b of items) {
      b.y -= b.speed * dt;
      if (b.y < -b.r * 4) {
        b.y = h + b.r * 2 + Math.random() * 60;
        b.x = Math.random() * w;
      }
      const cx = b.x + Math.sin(t * 1.1 + b.phase) * b.sway;
      const cy = b.y;
      const tilt = Math.cos(t * 1.1 + b.phase) * 0.08;

      ctx.save();
      ctx.globalAlpha = b.opacity;
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      // Swaying string
      ctx.beginPath();
      ctx.moveTo(0, b.r * 1.18);
      ctx.quadraticCurveTo(Math.sin(t * 2.4 + b.phase) * 10, b.r * 2.1, Math.cos(t * 1.8 + b.phase) * 6, b.r * 3.1);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Balloon body (oval with 3D radial gradient)
      ctx.save();
      ctx.scale(0.88, 1.12);
      const grad = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.35, b.r * 0.1, 0, 0, b.r * 1.1);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.22, b.light);
      grad.addColorStop(1, b.dark);
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Specular highlight
      ctx.beginPath();
      ctx.ellipse(-b.r * 0.32, -b.r * 0.35, b.r * 0.16, b.r * 0.28, -0.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();
      ctx.restore();

      // Knot
      ctx.beginPath();
      ctx.moveTo(-3.5, b.r * 1.12);
      ctx.lineTo(3.5, b.r * 1.12);
      ctx.lineTo(0, b.r * 1.22);
      ctx.closePath();
      ctx.fillStyle = b.dark;
      ctx.fill();

      ctx.restore();
    }
  },
};

// 2. Lifelike Bezier Butterflies with 3D wing-flap foreshortening
const butterfliesFactory = {
  init: (w, h) => {
    const colors = ['#f59e0b', '#ec4899', '#8b5cf6', '#38bdf8', '#fb7185', '#34d399'];
    return Array.from({ length: 16 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 45 + (Math.random() > 0.5 ? 25 : -25),
      vy: (Math.random() - 0.5) * 24,
      size: 10 + Math.random() * 10,
      flapSpeed: 9 + Math.random() * 6,
      phase: Math.random() * Math.PI * 2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
  },
  render: (ctx, w, h, items, t, dt) => {
    ctx.clearRect(0, 0, w, h);
    for (const b of items) {
      b.x += b.vx * dt;
      b.y += (b.vy + Math.sin(t * 2 + b.phase) * 18) * dt;
      if (b.x < -40) b.x = w + 40;
      if (b.x > w + 40) b.x = -40;
      if (b.y < -40) b.y = h + 40;
      if (b.y > h + 40) b.y = -40;

      const angle = Math.atan2(b.vy + Math.sin(t * 2 + b.phase) * 18, b.vx) + Math.PI / 2;
      const flap = 0.28 + 0.72 * Math.abs(Math.sin(t * b.flapSpeed + b.phase));
      const s = b.size;

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.85;

      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.scale(dir * flap, 1);
        // Upper wing
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.1);
        ctx.bezierCurveTo(s * 0.9, -s * 1.1, s * 1.35, -s * 0.2, s * 0.1, s * 0.15);
        ctx.closePath();
        ctx.fillStyle = b.color;
        ctx.fill();
        // Lower wing
        ctx.beginPath();
        ctx.moveTo(0, s * 0.05);
        ctx.bezierCurveTo(s * 0.95, s * 0.15, s * 0.65, s * 0.95, 0, s * 0.45);
        ctx.closePath();
        ctx.fillStyle = b.color;
        ctx.globalAlpha = 0.7;
        ctx.fill();
        ctx.restore();
      }

      // Body
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.09, s * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.restore();
    }
  },
};

// 3. Graceful Soaring Birds with sine-wave wing-beats
const birdsFactory = {
  init: (w, h) =>
    Array.from({ length: 14 }, () => ({
      x: Math.random() * w,
      y: h * (0.08 + Math.random() * 0.55),
      speed: 35 + Math.random() * 45,
      size: 10 + Math.random() * 12,
      flapSpeed: 5 + Math.random() * 3.5,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.35 + Math.random() * 0.45,
    })),
  render: (ctx, w, h, items, t, dt) => {
    ctx.clearRect(0, 0, w, h);
    for (const bird of items) {
      bird.x += bird.speed * dt;
      const bobY = bird.y + Math.sin(t * 1.4 + bird.phase) * 10;
      if (bird.x > w + 50) {
        bird.x = -50;
        bird.y = h * (0.08 + Math.random() * 0.55);
      }

      const flap = Math.sin(t * bird.flapSpeed + bird.phase) * bird.size * 0.55;
      const s = bird.size;
      ctx.save();
      ctx.translate(bird.x, bobY);
      ctx.strokeStyle = `rgba(148, 163, 184, ${bird.opacity})`;
      ctx.lineWidth = Math.max(1.5, s * 0.12);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(-s, -flap);
      ctx.quadraticCurveTo(-s * 0.45, -flap - s * 0.35, 0, 0);
      ctx.quadraticCurveTo(s * 0.45, -flap - s * 0.35, s, -flap);
      ctx.stroke();
      ctx.restore();
    }
  },
};

// 4. Bioluminescent Jellyfish with pulsing bell & undulating tentacles
const jellyfishFactory = {
  init: (w, h) => {
    const colors = ['#22d3ee', '#a855f7', '#38bdf8', '#f472b6'];
    return Array.from({ length: 9 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 14 + Math.random() * 16,
      speed: 14 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
  },
  render: (ctx, w, h, items, t, dt) => {
    ctx.clearRect(0, 0, w, h);
    for (const j of items) {
      const pulse = Math.sin(t * 2.2 + j.phase);
      j.y -= (j.speed + pulse * 8) * dt;
      j.x += Math.sin(t * 0.8 + j.phase) * 10 * dt;
      if (j.y < -j.r * 5) {
        j.y = h + j.r * 3;
        j.x = Math.random() * w;
      }

      const squeeze = 1 + pulse * 0.14;
      ctx.save();
      ctx.translate(j.x, j.y);

      // Tentacles
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        const tx = i * (j.r * 0.28);
        ctx.moveTo(tx, 0);
        for (let seg = 1; seg <= 4; seg++) {
          const sy = seg * j.r * 0.65;
          const sx = tx + Math.sin(t * 3 + j.phase + seg * 0.9 + i) * 5;
          ctx.lineTo(sx, sy);
        }
        ctx.strokeStyle = j.color;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Bell
      ctx.scale(squeeze, 1 / squeeze);
      const grad = ctx.createRadialGradient(0, -j.r * 0.3, 2, 0, 0, j.r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, j.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(0, 0, j.r, Math.PI, 0, false);
      ctx.quadraticCurveTo(j.r * 0.5, j.r * 0.2, 0, 0);
      ctx.quadraticCurveTo(-j.r * 0.5, j.r * 0.2, -j.r, 0);
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.68;
      ctx.fill();
      ctx.restore();
    }
  },
};

// 5. Soft Volumetric Clouds
const cloudsFactory = {
  init: (w, h) =>
    Array.from({ length: 10 }, () => ({
      x: Math.random() * w,
      y: h * (0.08 + Math.random() * 0.55),
      scale: 0.7 + Math.random() * 1.1,
      speed: 8 + Math.random() * 14,
      opacity: 0.14 + Math.random() * 0.16,
    })),
  render: (ctx, w, h, items, _t, dt) => {
    ctx.clearRect(0, 0, w, h);
    for (const c of items) {
      c.x += c.speed * dt;
      if (c.x > w + 260) c.x = -260;

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.fillStyle = `rgba(255, 255, 255, ${c.opacity})`;
      const puffs = [
        [0, 0, 52],
        [45, -10, 44],
        [90, 4, 38],
        [-45, 6, 38],
      ];
      for (const [px, py, pr] of puffs) {
        const g = ctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
        g.addColorStop(0, `rgba(255,255,255,${c.opacity})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  },
};

// 6. Drifting Mist / Fog
const mistFactory = {
  init: (w, h) =>
    Array.from({ length: 8 }, (_, i) => ({
      x: (i / 8) * w,
      y: h * (0.55 + Math.random() * 0.4),
      rx: 220 + Math.random() * 200,
      ry: 70 + Math.random() * 60,
      speed: 12 + Math.random() * 14,
      opacity: 0.1 + Math.random() * 0.12,
    })),
  render: (ctx, w, h, items, _t, dt) => {
    ctx.clearRect(0, 0, w, h);
    for (const m of items) {
      m.x += m.speed * dt;
      if (m.x - m.rx > w) m.x = -m.rx;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.scale(1, m.ry / m.rx);
      const g = ctx.createRadialGradient(0, 0, 10, 0, 0, m.rx);
      g.addColorStop(0, `rgba(226, 232, 240, ${m.opacity})`);
      g.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, m.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  },
};

// 7. Cosmic Nebula Gas Clouds
const nebulaFactory = {
  init: (w, h) => {
    const colors = ['139, 92, 246', '56, 189, 248', '236, 72, 153', '99, 102, 241'];
    return {
      clouds: Array.from({ length: 7 }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 180 + Math.random() * 220,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 14,
        rgb: colors[i % colors.length],
        phase: Math.random() * Math.PI * 2,
      })),
      stars: Array.from({ length: 55 }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.7 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
      })),
    };
  },
  render: (ctx, w, h, state, t, dt) => {
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    for (const c of state.clouds) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.x < -c.r) c.x = w + c.r;
      if (c.x > w + c.r) c.x = -c.r;
      if (c.y < -c.r) c.y = h + c.r;
      if (c.y > h + c.r) c.y = -c.r;

      const alpha = 0.14 + Math.sin(t * 0.7 + c.phase) * 0.05;
      const g = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, c.r);
      g.addColorStop(0, `rgba(${c.rgb}, ${alpha})`);
      g.addColorStop(0.5, `rgba(${c.rgb}, ${alpha * 0.45})`);
      g.addColorStop(1, `rgba(${c.rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const s of state.stars) {
      ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + s.phase))})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};

// 8. Branching Jagged Lightning with Glow & Ambient Flash
const buildBolt = (x1, y1, x2, y2, disp, depth = 0) => {
  if (disp < 4 || depth > 5) return [[x1, y1, x2, y2, depth]];
  const mx = (x1 + x2) / 2 + (Math.random() - 0.5) * disp;
  const my = (y1 + y2) / 2 + (Math.random() - 0.5) * disp * 0.35;
  const segs = [
    ...buildBolt(x1, y1, mx, my, disp * 0.55, depth),
    ...buildBolt(mx, my, x2, y2, disp * 0.55, depth),
  ];
  if (Math.random() < 0.35 && depth < 2) {
    segs.push(...buildBolt(mx, my, mx + (Math.random() - 0.5) * disp * 1.4, my + disp * 0.9, disp * 0.5, depth + 1));
  }
  return segs;
};

const lightningFactory = {
  init: () => ({ nextStrike: 0.4, alpha: 0, segs: [] }),
  render: (ctx, w, h, state, t, dt) => {
    ctx.clearRect(0, 0, w, h);
    if (t >= state.nextStrike) {
      const startX = w * (0.15 + Math.random() * 0.7);
      state.segs = buildBolt(startX, 0, startX + (Math.random() - 0.5) * 180, h * (0.65 + Math.random() * 0.35), 95);
      state.alpha = 1;
      state.nextStrike = t + 1.4 + Math.random() * 2.6;
    }

    if (state.alpha > 0.01) {
      ctx.fillStyle = `rgba(224, 242, 254, ${state.alpha * 0.14})`;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.shadowColor = '#7dd3fc';
      ctx.shadowBlur = 18;
      for (const [x1, y1, x2, y2, depth] of state.segs) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${state.alpha * (depth === 0 ? 0.95 : 0.55)})`;
        ctx.lineWidth = depth === 0 ? 2.4 : 1.1;
        ctx.stroke();
      }
      ctx.restore();
      state.alpha *= Math.pow(0.02, dt);
    }
  },
};

// 9. Rotating Volumetric Disco Beams + Mirrorball Glints
const discoFactory = {
  init: (w, h) => ({
    beams: [
      { color: '236, 72, 153', speed: 0.7, offset: 0 },
      { color: '99, 102, 241', speed: -0.55, offset: 1.5 },
      { color: '56, 189, 248', speed: 0.9, offset: 3.1 },
      { color: '250, 204, 21', speed: -0.75, offset: 4.4 },
    ],
    dots: Array.from({ length: 28 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 3 + Math.random() * 6,
      phase: Math.random() * Math.PI * 2,
    })),
  }),
  render: (ctx, w, h, state, t) => {
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const ox = w / 2;
    const oy = -20;
    const len = Math.hypot(w, h) * 1.2;

    for (const b of state.beams) {
      const a = Math.sin(t * b.speed + b.offset) * 0.65 + Math.PI / 2;
      const spread = 0.16;
      const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(a) * len, oy + Math.sin(a) * len);
      g.addColorStop(0, `rgba(${b.color}, 0.28)`);
      g.addColorStop(1, `rgba(${b.color}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(a - spread) * len, oy + Math.sin(a - spread) * len);
      ctx.lineTo(ox + Math.cos(a + spread) * len, oy + Math.sin(a + spread) * len);
      ctx.closePath();
      ctx.fill();
    }

    for (const d of state.dots) {
      const alpha = Math.max(0, Math.sin(t * 3.5 + d.phase)) * 0.45;
      if (alpha > 0.05) {
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  },
};

// 10 & 11. Crisp Matrix & BinaryRain Code Streams
const createCodeRainFactory = (chars, colorHex, headHex) => ({
  init: (w, h) => {
    const fontSize = 15;
    const cols = Math.max(8, Math.floor(w / fontSize));
    return {
      fontSize,
      drops: Array.from({ length: cols }, () => ({
        y: Math.random() * (h / fontSize),
        speed: 8 + Math.random() * 14,
      })),
    };
  },
  render: (ctx, w, h, state, _t, dt) => {
    ctx.clearRect(0, 0, w, h);
    ctx.font = `600 ${state.fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const trailLen = 14;

    state.drops.forEach((drop, col) => {
      drop.y += drop.speed * dt;
      if (drop.y * state.fontSize - trailLen * state.fontSize > h) {
        drop.y = -Math.random() * 10;
      }
      const x = col * state.fontSize;
      for (let i = 0; i < trailLen; i++) {
        const row = Math.floor(drop.y) - i;
        const py = row * state.fontSize;
        if (py < 0 || py > h) continue;
        const charIdx = Math.abs((col * 31 + row * 17) % chars.length);
        const alpha = (1 - i / trailLen) * (i === 0 ? 0.95 : 0.65);
        ctx.fillStyle = i === 0 ? headHex : colorHex;
        ctx.globalAlpha = alpha;
        ctx.fillText(chars[charIdx], x, py);
      }
    });
    ctx.globalAlpha = 1;
  },
});

const matrixFactory = createCodeRainFactory('アイウエオカキクケコサシスセソタチツテト0123456789ABCDEF', '#10b981', '#d1fae5');
const binaryFactory = createCodeRainFactory('01', '#06b6d4', '#cffafe');

// 12. CRT Scanlines with Smooth Vertical Sweep
const scanlinesFactory = {
  init: () => ({}),
  render: (ctx, w, h, _state, t) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.5);
    }
    const sweepY = ((t * 95) % (h + 120)) - 60;
    const grad = ctx.createLinearGradient(0, sweepY - 50, 0, sweepY + 50);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.08)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, sweepY - 50, w, 100);
  },
};

export const Balloons = () => useCanvasLoop(balloonsFactory);
export const Butterflies = () => useCanvasLoop(butterfliesFactory);
export const Birds = () => useCanvasLoop(birdsFactory);
export const Jellyfish = () => useCanvasLoop(jellyfishFactory);
export const Clouds = () => useCanvasLoop(cloudsFactory);
export const Mist = () => useCanvasLoop(mistFactory);
export const Nebula = () => useCanvasLoop(nebulaFactory);
export const Lightning = () => useCanvasLoop(lightningFactory);
export const Disco = () => useCanvasLoop(discoFactory);
export const Matrix = () => useCanvasLoop(matrixFactory);
export const BinaryRain = () => useCanvasLoop(binaryFactory);
export const Scanlines = () => useCanvasLoop(scanlinesFactory);
