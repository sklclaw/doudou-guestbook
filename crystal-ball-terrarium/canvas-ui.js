import * as THREE from "three";

const MODE_LABELS = {
  day: { zh: "白昼晴空", en: "CLEAR DAY" },
  aurora: { zh: "极光之夜", en: "AURORA NIGHT" },
  storm: { zh: "暴风雪", en: "SNOW STORM" },
};

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function createPlaqueTexture({ width = 1024, height = 256 } = {}) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  function update({ time = new Date(), mode = "aurora", worldName = "Aetherwild" } = {}) {
    const label = MODE_LABELS[mode] || MODE_LABELS.aurora;
    const clock = time.toLocaleTimeString("zh-CN", { hour12: false });
    ctx.clearRect(0, 0, width, height);

    const metal = ctx.createLinearGradient(0, 0, width, height);
    metal.addColorStop(0, "#21180f");
    metal.addColorStop(0.42, "#49351d");
    metal.addColorStop(0.58, "#2a1e12");
    metal.addColorStop(1, "#17110c");
    ctx.fillStyle = metal;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#c39a5b";
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, width - 28, height - 28);
    ctx.strokeStyle = "rgba(227, 196, 137, 0.42)";
    ctx.lineWidth = 2;
    ctx.strokeRect(27, 27, width - 54, height - 54);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    for (let i = 0; i < 4; i += 1) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(-width / 2 + 42, -height / 2 + 42);
      ctx.lineTo(-width / 2 + 76, -height / 2 + 42);
      ctx.lineTo(-width / 2 + 42, -height / 2 + 76);
      ctx.stroke();
    }
    ctx.restore();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f0dfbb";
    ctx.font = `600 ${Math.round(height * 0.34)}px "Cormorant Garamond", serif`;
    ctx.fillText(worldName, width / 2, height * 0.39);

    ctx.fillStyle = "#c9ad78";
    ctx.font = `500 ${Math.round(height * 0.115)}px "Geist Mono", monospace`;
    ctx.fillText(`${label.en}  ·  ${clock}`, width / 2, height * 0.70);

    ctx.fillStyle = "#8f7350";
    ctx.font = `400 ${Math.round(height * 0.065)}px "Geist Mono", monospace`;
    ctx.fillText("AETHER · SILVA · LUMEN", width / 2, height * 0.85);

    texture.needsUpdate = true;
  }

  update();
  return { canvas, texture, update, dispose: () => texture.dispose() };
}

export function createSkyTexture({ width = 2048, height = 1024 } = {}) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  const random = seededRandom(1707);
  const stars = Array.from({ length: 520 }, () => ({
    x: random() * width,
    y: random() * height * 0.72,
    radius: 0.35 + random() * 1.35,
    alpha: 0.25 + random() * 0.75,
    phase: random() * Math.PI * 2,
  }));

  function update(mode = "aurora") {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    if (mode === "day") {
      sky.addColorStop(0, "#173b56");
      sky.addColorStop(0.48, "#5f91a6");
      sky.addColorStop(0.72, "#d8bd83");
      sky.addColorStop(1, "#3a3327");
    } else if (mode === "storm") {
      sky.addColorStop(0, "#111a21");
      sky.addColorStop(0.55, "#35434c");
      sky.addColorStop(1, "#69747a");
    } else {
      sky.addColorStop(0, "#030b14");
      sky.addColorStop(0.52, "#0a2230");
      sky.addColorStop(0.78, "#153d43");
      sky.addColorStop(1, "#07131b");
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    if (mode === "day") {
      const sun = ctx.createRadialGradient(width * 0.72, height * 0.30, 0, width * 0.72, height * 0.30, width * 0.12);
      sun.addColorStop(0, "rgba(255, 239, 190, 0.95)");
      sun.addColorStop(0.12, "rgba(255, 220, 150, 0.55)");
      sun.addColorStop(1, "rgba(255, 210, 130, 0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, width, height);
    }

    if (mode !== "day") {
      for (const star of stars) {
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(210, 236, 242, ${star.alpha * (mode === "storm" ? 0.18 : 0.9)})`;
        ctx.fill();
      }
    }

    if (mode === "aurora") {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let ribbon = 0; ribbon < 5; ribbon += 1) {
        const baseY = height * (0.25 + ribbon * 0.045);
        const gradient = ctx.createLinearGradient(0, baseY - 90, 0, baseY + 150);
        gradient.addColorStop(0, "rgba(70, 220, 180, 0)");
        gradient.addColorStop(0.42, ribbon % 2 ? "rgba(80, 210, 190, 0.20)" : "rgba(110, 235, 175, 0.26)");
        gradient.addColorStop(0.68, "rgba(50, 160, 190, 0.10)");
        gradient.addColorStop(1, "rgba(30, 120, 160, 0)");
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(-100, baseY + 50);
        for (let x = -100; x <= width + 100; x += 32) {
          const y = baseY + Math.sin(x * 0.006 + ribbon * 1.7) * 52 + Math.sin(x * 0.017 + ribbon) * 18;
          ctx.lineTo(x, y);
        }
        for (let x = width + 100; x >= -100; x -= 32) {
          const y = baseY + 95 + Math.sin(x * 0.006 + ribbon * 1.7) * 62;
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    if (mode === "storm") {
      ctx.save();
      ctx.globalAlpha = 0.24;
      for (let i = 0; i < 90; i += 1) {
        const x = random() * width;
        const y = random() * height;
        const radius = 60 + random() * 180;
        const cloud = ctx.createRadialGradient(x, y, 0, x, y, radius);
        cloud.addColorStop(0, "rgba(190, 205, 210, 0.42)");
        cloud.addColorStop(1, "rgba(120, 140, 150, 0)");
        ctx.fillStyle = cloud;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      ctx.restore();
    }

    texture.needsUpdate = true;
  }

  update("aurora");
  return { canvas, texture, update, dispose: () => texture.dispose() };
}

export function createCloudTexture({ width = 1024, height = 512 } = {}) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  const random = seededRandom(441);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 120; i += 1) {
    const x = random() * width;
    const y = random() * height;
    const radius = 18 + random() * 80;
    const cloud = ctx.createRadialGradient(x, y, 0, x, y, radius);
    cloud.addColorStop(0, `rgba(255,255,255,${0.08 + random() * 0.18})`);
    cloud.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = cloud;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  texture.needsUpdate = true;
  return { canvas, texture, dispose: () => texture.dispose() };
}

export function createHUD(canvas) {
  const ctx = canvas.getContext("2d");
  const trails = [];
  let width = 1;
  let height = 1;
  let dpr = 1;
  let focusAmount = 0;
  let focusLabel = "";
  let impulse = 0;
  let lastTime = 0;

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function addTrail(x, y, strength = 0.4) {
    trails.push({ x, y, strength, life: 1 });
    if (trails.length > 48) trails.shift();
  }

  function pulse(strength = 1) {
    impulse = Math.max(impulse, strength);
  }

  function setFocus(amount, label = "") {
    focusAmount = amount;
    focusLabel = label;
  }

  function render(time, state = {}) {
    const dt = Math.min(0.05, Math.max(0, time - lastTime));
    lastTime = time;
    focusAmount = Math.max(0, focusAmount - dt * 0.55);
    if (focusAmount === 0) focusLabel = "";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * (width < 720 ? 0.44 : 0.47);
    const radius = Math.min(width, height) * (width < 720 ? 0.39 : 0.355);
    const rotation = time * 0.018;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(196, 160, 100, 0.20)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 96; i += 1) {
      const angle = (i / 96) * Math.PI * 2 - Math.PI / 2;
      const major = i % 8 === 0;
      const inner = radius - (major ? 13 : 6);
      const outer = radius + (major ? 5 : 1);
      ctx.strokeStyle = major ? "rgba(214, 181, 124, 0.46)" : "rgba(196, 160, 100, 0.20)";
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
      ctx.stroke();
    }

    ctx.rotate(rotation);
    for (let i = 0; i < 12; i += 1) {
      ctx.rotate(Math.PI / 6);
      ctx.strokeStyle = "rgba(196, 160, 100, 0.26)";
      ctx.beginPath();
      ctx.moveTo(0, -radius - 18);
      ctx.lineTo(4, -radius - 11);
      ctx.lineTo(0, -radius - 4);
      ctx.lineTo(-4, -radius - 11);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.font = '500 10px "Geist Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(214, 181, 124, 0.58)";
    const cardinals = [
      ["N", 0, -radius - 30], ["E", radius + 30, 0],
      ["S", 0, radius + 30], ["W", -radius - 30, 0],
    ];
    for (const [label, x, y] of cardinals) ctx.fillText(label, cx + x, cy + y);
    ctx.restore();

    if (focusAmount > 0.01) {
      const ringRadius = 38 + (1 - focusAmount) * 44;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = `rgba(231, 199, 143, ${0.68 * focusAmount})`;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i += 1) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius, -0.28, 0.28);
        ctx.stroke();
      }
      ctx.rotate(-rotation * 2);
      ctx.setLineDash([2, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (focusLabel) {
        ctx.font = '500 10px "Geist Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillStyle = `rgba(240, 223, 187, ${0.86 * focusAmount})`;
        ctx.fillText(focusLabel.toUpperCase(), 0, ringRadius + 28);
      }
      ctx.restore();
    }

    for (let i = trails.length - 1; i >= 0; i -= 1) {
      const trail = trails[i];
      trail.life -= dt * 1.5;
      if (trail.life <= 0) {
        trails.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(trail.x, trail.y, 1.2 + trail.strength * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(226, 190, 126, ${trail.life * 0.42 * trail.strength})`;
      ctx.fill();
    }

    if (impulse > 0.01) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = `rgba(226, 190, 126, ${impulse * 0.32})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, radius * (0.42 + (1 - impulse) * 0.55), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      impulse = Math.max(0, impulse - dt * 0.85);
    }

    if (state.mode && width > 900) {
      ctx.save();
      ctx.font = '400 10px "Geist Mono", monospace';
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(196, 160, 100, 0.46)";
      ctx.fillText(`${MODE_LABELS[state.mode]?.en || state.mode} / FIELD STABLE`, width - 40, height - 42);
      ctx.restore();
    }
  }

  resize();
  window.addEventListener("resize", resize);
  return {
    resize,
    render,
    addTrail,
    pulse,
    setFocus,
    dispose: () => window.removeEventListener("resize", resize),
  };
}
