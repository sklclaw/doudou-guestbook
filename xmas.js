(function () {
  'use strict';

  function inSeason() {
    var now = new Date();
    return (now.getMonth() === 11 && now.getDate() >= 20) ||
      (now.getMonth() === 0 && now.getDate() < 2);
  }

  function enabledByUrlOrDate() {
    var match = /(?:^|[?&])xmas=([01])(?:&|$)/.exec(window.location.search);
    if (match) return match[1] === '1';
    return inSeason();
  }

  if (!enabledByUrlOrDate()) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var body = document.body;
  var off = false;
  try {
    off = window.localStorage.getItem('gb-xmas-off') === '1';
  } catch (error) {
    off = false;
  }

  var ribbon = document.createElement('div');
  ribbon.className = 'xmas-ribbon';
  ribbon.setAttribute('aria-hidden', 'true');
  body.insertBefore(ribbon, body.firstChild);

  var hero = document.querySelector('.pass-one');
  var isHome = body.getAttribute('data-page') === 'home' || !!hero;
  if (isHome && hero) {
    var badge = document.createElement('div');
    badge.className = 'xmas-badge';
    badge.textContent = '🎄 圣诞版 · 12.20–1.2';
    hero.appendChild(badge);
  }

  var canvas = document.createElement('canvas');
  canvas.className = 'xmas-snow';
  canvas.setAttribute('aria-hidden', 'true');
  body.appendChild(canvas);

  var button = document.createElement('button');
  button.type = 'button';
  button.className = 'xmas-toggle';
  body.appendChild(button);

  var ctx = canvas.getContext('2d');
  var width = 0;
  var height = 0;
  var flakes = [];
  var running = false;
  var frameId = 0;
  var last = 0;
  var clock = 0;
  var needsResize = false;

  function makeFlake() {
    var near = Math.random() < 0.1;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      r: near ? 3.4 + Math.random() * 0.6 : 1.5 + Math.random() * 1.8,
      speed: near ? 42 + Math.random() * 30 : 14 + Math.random() * 22,
      opacity: 0.35 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
      drift: 0.35 + Math.random() * 0.55,
      twinkle: 0.8 + Math.random(),
      near: near
    };
  }

  function clearCanvas() {
    ctx.clearRect(0, 0, width, height);
  }

  function resize() {
    if (document.hidden) {
      needsResize = true;
      return;
    }
    width = window.innerWidth;
    height = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var area = width * height;
    var count = area < 360000 ? 40 : (area < 1000000 ? 60 : 80);
    flakes = [];
    for (var i = 0; i < count; i++) flakes.push(makeFlake());
    needsResize = false;
    if (off) clearCanvas();
  }

  function paint(time) {
    if (!running) return;
    var dt = Math.max(0, Math.min((time - last) / 1000, 0.05));
    last = time;
    clock += dt;
    ctx.clearRect(0, 0, width, height);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.speed * dt;
      f.x += Math.sin(clock * f.drift + f.phase) * 10 * dt;
      if (f.y > height + 8) f.y = -8;
      if (f.x < -8) f.x = width + 8;
      else if (f.x > width + 8) f.x = -8;
      ctx.globalAlpha = f.opacity * (0.78 + 0.22 * Math.sin(clock * f.twinkle + f.phase));
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      if (f.near) {
        var glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 2.2);
        glow.addColorStop(0, 'rgba(255,255,255,1)');
        glow.addColorStop(0.45, 'rgba(255,255,255,0.7)');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.arc(f.x, f.y, f.r * 1.6, 0, Math.PI * 2);
      } else {
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    frameId = window.requestAnimationFrame(paint);
  }

  function stop(clear) {
    running = false;
    if (frameId) window.cancelAnimationFrame(frameId);
    frameId = 0;
    if (clear) clearCanvas();
  }

  function start() {
    if (off || running || document.hidden) return;
    running = true;
    last = window.performance.now();
    frameId = window.requestAnimationFrame(paint);
  }

  function applyState() {
    if (off) body.classList.add('xmas-off');
    else body.classList.remove('xmas-off');
    button.textContent = off ? '☃' : '❄';
    button.setAttribute('aria-label', off ? '开启圣诞特效' : '暂停圣诞特效');
    if (off) stop(true);
    else start();
  }

  button.addEventListener('click', function () {
    off = !off;
    try {
      if (off) window.localStorage.setItem('gb-xmas-off', '1');
      else window.localStorage.removeItem('gb-xmas-off');
    } catch (error) {}
    applyState();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(false);
    else {
      if (needsResize) resize();
      start();
    }
  });

  window.addEventListener('resize', resize);
  resize();
  applyState();
})();
