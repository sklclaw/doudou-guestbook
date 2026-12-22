import * as THREE from 'three';

const TAU = Math.PI * 2;

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

/** One canvas + one CanvasTexture, updated in place for the sign's +X face. */
export function createStationSign(scene, manifest) {
  const sign = manifest.station_sign;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = Math.round(canvas.width * sign.size.height / sign.size.width);
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  const geometry = new THREE.PlaneGeometry(sign.size.width, sign.size.height);
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.58,
    metalness: 0.08,
    emissive: new THREE.Color('#e7b864'),
    emissiveMap: texture,
    emissiveIntensity: 0.22,
  });
  const plane = new THREE.Mesh(geometry, material);
  plane.name = 'station_sign_dynamic';
  // PlaneGeometry faces +Z; +90° around Y maps its normal and readable U axis to +X.
  plane.rotation.y = Math.PI / 2;
  plane.position.set(
    sign.bounds.max[0] + 0.01,
    (sign.bounds.min[1] + sign.bounds.max[1]) / 2,
    (sign.bounds.min[2] + sign.bounds.max[2]) / 2,
  );
  scene.add(plane);

  let lastSecond = -1;
  const messages = [
    '末班车即将进站 · 请倚栏候车',
    '海雾渐浓 · 请注意脚下安全',
    '下一班：雾海线 · 单节电车',
    '夜航服务 · 海上驿站恭候您',
  ];

  function update(time, state) {
    const second = Math.floor(time);
    if (second === lastSecond) return;
    lastSecond = second;
    const w = canvas.width;
    const h = canvas.height;
    const now = new Date();
    const clock = now.toLocaleTimeString('zh-CN', { hour12: false });
    const countdown = state.status === 'dwell'
      ? `停靠 ${Math.max(0, state.dwellRemaining).toFixed(1)}s`
      : `下一班 ${Math.max(0, state.timeToArrival).toFixed(0)}s`;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#102b28';
    ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w * .5, h * .35, 10, w * .5, h * .35, h * .65);
    glow.addColorStop(0, 'rgba(87, 126, 104, .22)');
    glow.addColorStop(1, 'rgba(0, 0, 0, .24)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d2ad67';
    ctx.lineWidth = 7;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, w - 64, h - 64);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e7d6a8';
    ctx.font = '600 31px "Noto Serif SC", "Songti SC", SimSun, serif';
    ctx.fillText('M I D N I G H T   S E A   L I N E', w / 2, 82);
    ctx.font = '700 104px "Noto Serif SC", "Songti SC", SimSun, serif';
    ctx.fillText('海上驿站', w / 2, 187);
    ctx.font = '500 42px Georgia, "Times New Roman", serif';
    ctx.fillText('SEA STATION', w / 2, 264);

    ctx.strokeStyle = 'rgba(226, 197, 137, .55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 309);
    ctx.lineTo(w - 96, 309);
    ctx.stroke();

    const cx = 232;
    const cy = 432;
    const radius = 82;
    ctx.fillStyle = '#0a1c1c';
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 12, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#d2ad67';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU - Math.PI / 2;
      const inner = radius - (i % 3 === 0 ? 15 : 9);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * (radius - 3), cy + Math.sin(a) * (radius - 3));
      ctx.stroke();
    }
    const seconds = now.getSeconds();
    const minutes = now.getMinutes() + seconds / 60;
    const hours = now.getHours() % 12 + minutes / 60;
    const hands = [
      [hours / 12 * TAU - Math.PI / 2, 40, 7],
      [minutes / 60 * TAU - Math.PI / 2, 59, 5],
      [seconds / 60 * TAU - Math.PI / 2, 65, 2],
    ];
    for (const [angle, length, width] of hands) {
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * length, cy + Math.sin(angle) * length);
      ctx.stroke();
    }
    ctx.fillStyle = '#d2ad67';
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, TAU);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#9fb9a7';
    ctx.font = '500 25px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText('LOCAL TIME', 372, 390);
    ctx.fillStyle = '#f1dfb4';
    ctx.font = '500 61px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText(clock, 368, 450);
    ctx.fillStyle = '#d2ad67';
    ctx.font = '600 30px "Noto Sans SC", "PingFang SC", sans-serif';
    ctx.fillText(countdown, 372, 510);

    ctx.save();
    roundedRect(ctx, 60, 574, w - 120, 112, 5);
    ctx.fillStyle = 'rgba(4, 15, 16, .58)';
    ctx.fill();
    ctx.clip();
    ctx.font = '500 31px "Noto Sans SC", "PingFang SC", sans-serif';
    ctx.fillStyle = '#e6d7b2';
    const message = messages[Math.floor(time / 6) % messages.length];
    const tickerWidth = Math.max(w, ctx.measureText(message).width + 120);
    const tickerX = w - ((time * 42) % tickerWidth);
    ctx.fillText(`${message}   ·   ${message}`, tickerX, 635);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fb0a0';
    ctx.font = '500 22px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText('PLATFORM 01   /   NIGHT SERVICE', w / 2, h - 72);
    texture.needsUpdate = true;
  }

  update(0, { status: 'approach', dwellRemaining: 0, timeToArrival: 10 });
  return { texture, mesh: plane, update };
}

/** High-DPI 2D instrument panel; waveform history is bounded and reused. */
export function createDashboard(canvas, manifest) {
  const ctx = canvas.getContext('2d');
  const cssWidth = 310;
  const cssHeight = 176;
  let dpr = 1;
  const samples = new Float32Array(128);
  let sampleClock = 0;
  let lastStatus = '';

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });

  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function update(time, dt, state) {
    sampleClock += dt;
    if (sampleClock >= 1 / 30) {
      sampleClock %= 1 / 30;
      samples.copyWithin(0, 1);
      const proximity = state.proximity;
      samples[samples.length - 1] = proximity * (
        Math.sin(time * 5.2) * .52 + Math.sin(time * 11.7 + 1.3) * .25 + (Math.random() - .5) * .2
      );
    }

    ctx.clearRect(0, 0, cssWidth, cssHeight);
    ctx.fillStyle = 'rgba(4, 14, 22, .30)';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d4ad68';
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText('01 / SEA RESPONSE', 16, 17);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9cabb2';
    ctx.fillText(`${Math.round(state.proximity * 100)}%`, 294, 17);

    line(16, 84, 294, 84, 'rgba(156, 171, 178, .16)');
    for (let x = 16; x <= 294; x += 46) line(x, 30, x, 84, 'rgba(156, 171, 178, .07)');
    ctx.strokeStyle = '#8fc9c3';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const x = 16 + i / (samples.length - 1) * 278;
      const y = 57 - samples[i] * 39;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    line(16, 96, 294, 96, 'rgba(212, 173, 104, .36)');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d4ad68';
    ctx.fillText('02 / TRAIN POSITION', 16, 111);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9cabb2';
    ctx.fillText(`${state.positionX.toFixed(1)} m`, 294, 111);

    const trackLeft = 16;
    const trackWidth = 278;
    line(trackLeft, 140, trackLeft + trackWidth, 140, 'rgba(233, 229, 215, .28)', 2);
    const platformX = trackLeft + trackWidth * .5;
    line(platformX - 28, 130, platformX + 28, 130, '#d4ad68', 4);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d4ad68';
    ctx.font = '8px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText('STATION', platformX, 122);

    const progress = THREE.MathUtils.clamp((state.positionX - state.travelMin) / (state.travelMax - state.travelMin), 0, 1);
    const trainX = trackLeft + progress * trackWidth;
    const direction = state.direction >= 0 ? 1 : -1;
    ctx.fillStyle = '#f0c47d';
    ctx.beginPath();
    ctx.moveTo(trainX + direction * 7, 140);
    ctx.lineTo(trainX - direction * 5, 135);
    ctx.lineTo(trainX - direction * 5, 145);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#80949d';
    ctx.font = '8px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillText('WEST / 雾海', trackLeft, 161);
    ctx.textAlign = 'right';
    ctx.fillText('EAST / 群岛', trackLeft + trackWidth, 161);

    if (state.status !== lastStatus) {
      lastStatus = state.status;
      canvas.setAttribute('aria-label', `海面涟漪示波图；列车当前${state.statusLabel}，位置 ${state.positionX.toFixed(1)} 米，朝${direction > 0 ? '东' : '西'}。`);
    }
  }

  return { update, resize };
}
