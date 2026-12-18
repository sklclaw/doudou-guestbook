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

  var body = document.body;
  var motion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(motion && motion.matches);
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

  var festoon = document.createElement('div');
  festoon.className = 'xmas-festoon';
  festoon.setAttribute('aria-hidden', 'true');
  var dips = [1, 4, 7, 9, 10, 10, 9, 7, 4, 1, 3, 6];
  for (var li = 0; li < 12; li++) {
    var lamp = document.createElement('i');
    lamp.style.left = ((li + 0.5) / 12 * 100) + '%';
    lamp.style.top = dips[li] + 'px';
    lamp.style.animationDelay = (-li * 0.29) + 's';
    lamp.style.animationDuration = (2.8 + (li % 4) * 0.25) + 's';
    festoon.appendChild(lamp);
  }
  body.insertBefore(festoon, ribbon.nextSibling);

  var hero = document.querySelector('.pass-one');
  var isHome = body.getAttribute('data-page') === 'home' || !!hero;
  if (isHome && hero) {
    var badge = document.createElement('div');
    badge.className = 'xmas-badge';
    badge.textContent = '🎄 圣诞版 · 12.20–1.2';
    hero.appendChild(badge);

    var tree = document.createElement('div');
    tree.className = 'xmas-tree';
    tree.setAttribute('aria-hidden', 'true');
    var ornaments = [
      [76, 150, 5, '#B3282D'], [158, 139, 5, '#D6A84B'],
      [113, 188, 6, '#315A9B'], [181, 205, 5, '#B3282D'],
      [67, 232, 5, '#D6A84B'], [145, 246, 6, '#315A9B'],
      [193, 270, 5, '#D6A84B'], [103, 286, 5, '#B3282D']
    ];
    var lights = [
      [91, 116], [139, 105], [172, 151], [61, 178], [120, 166],
      [199, 225], [84, 258], [155, 274], [122, 225], [181, 293]
    ];
    var ornamentSvg = '';
    var lightSvg = '';
    var bandSvg = '';
    var greens = ['#1F5A3D', '#1C5639', '#195235', '#174E32', '#154A2F', '#13472C'];
    for (var bi = 0; bi < greens.length; bi++) {
      var y0 = 64 + bi * 22;
      var y1 = y0 + 22;
      var l0 = 120 - 89 * (y0 - 64) / 216;
      var r0 = 120 + 89 * (y0 - 64) / 216;
      var l1 = 120 - 89 * (y1 - 64) / 216;
      var r1 = 120 + 89 * (y1 - 64) / 216;
      bandSvg += '<polygon points="' + l0 + ',' + y0 + ' ' + r0 + ',' + y0 + ' ' +
        r1 + ',' + y1 + ' ' + l1 + ',' + y1 + '" fill="' + greens[bi] + '"/>';
    }
    for (var oi = 0; oi < ornaments.length; oi++) {
      var o = ornaments[oi];
      ornamentSvg += '<circle cx="' + o[0] + '" cy="' + o[1] + '" r="' + o[2] +
        '" fill="' + o[3] + '" stroke="#11150F" stroke-width="1.2"/>' +
        '<circle cx="' + (o[0] - 1.4) + '" cy="' + (o[1] - 1.5) +
        '" r="1" fill="#EEF1EA" opacity=".75"/>';
    }
    for (var ti = 0; ti < lights.length; ti++) {
      var p = lights[ti];
      lightSvg += '<circle class="xmas-tree-light" cx="' + p[0] + '" cy="' + p[1] +
        '" r="3.2" style="animation-delay:' + (-ti * 0.37) +
        's;animation-duration:' + (2.8 + (ti % 4) * 0.25) + 's"/>';
    }
    tree.innerHTML = '<svg viewBox="0 0 240 340" preserveAspectRatio="xMidYMax meet" focusable="false">' +
      '<ellipse cx="120" cy="323" rx="102" ry="13" fill="#EEF1EA"/>' +
      '<path d="M108 278h24v42h-24z" fill="#76513A"/>' +
      '<path d="M120 30l13 27 30 5-22 21 6 30-27-15-27 15 6-30-22-21 30-5z" fill="#D6A84B" stroke="#11150F" stroke-width="2"/>' +
      '<path d="M120 64L54 161l24-5-42 65 33-7-45 66h192l-45-66 33 7-42-65 24 5z" fill="#14532D" stroke="#11150F" stroke-width="2.5" stroke-linejoin="round"/>' +
      bandSvg +
      '<path d="M61 156l59-92 59 92M29 221l91-65 91 65M17 287l103-71 103 71" fill="none" stroke="#DCFF43" stroke-width="2" opacity=".32"/>' +
      ornamentSvg + lightSvg +
      '<path d="M28 302c18-12 37 7 55-2 20-10 31 8 51 0 22-9 39 7 78-2" fill="none" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" opacity=".92"/>' +
      '</svg>' +
      '<div class="xmas-gifts"><i class="xmas-gift xmas-gift-red"></i>' +
      '<i class="xmas-gift xmas-gift-green"></i><i class="xmas-gift xmas-gift-small"></i></div>';
    hero.appendChild(tree);
  }

  var guestbook = document.querySelector('.guestbook-hero');
  if (guestbook) {
    var wreath = document.createElement('div');
    wreath.className = 'xmas-wreath';
    wreath.setAttribute('aria-hidden', 'true');
    wreath.innerHTML = '<svg viewBox="0 0 72 72" focusable="false">' +
      '<circle cx="36" cy="39" r="24" fill="none" stroke="#14532D" stroke-width="10" stroke-dasharray="5 4"/>' +
      '<circle cx="36" cy="39" r="24" fill="none" stroke="#1F5A3D" stroke-width="5" stroke-dasharray="2 7"/>' +
      '<path d="M36 17L22 3l4 17zM36 17l14-14-4 17z" fill="#B3282D" stroke="#11150F" stroke-width="1.5"/>' +
      '<circle cx="36" cy="18" r="4" fill="#D6A84B"/>' +
      '<circle cx="19" cy="48" r="4" fill="#B3282D"/><circle cx="31" cy="59" r="4" fill="#B3282D"/>' +
      '<circle cx="50" cy="53" r="4" fill="#B3282D"/></svg>';
    guestbook.appendChild(wreath);
  }

  var canvas = null;
  var ctx = null;
  if (!reduced) {
    canvas = document.createElement('canvas');
    canvas.className = 'xmas-snow';
    canvas.setAttribute('aria-hidden', 'true');
    body.appendChild(canvas);
    ctx = canvas.getContext('2d');
  }

  var button = document.createElement('button');
  button.type = 'button';
  button.className = 'xmas-toggle';
  body.appendChild(button);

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
    if (ctx) ctx.clearRect(0, 0, width, height);
  }

  function resize() {
    if (!ctx || document.hidden) {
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
    if (!ctx || off || running || document.hidden) return;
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
