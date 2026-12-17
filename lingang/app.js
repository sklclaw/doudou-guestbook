import { places, arrivalGuide } from './places.js';
const SITE = window.__SITE_CONFIG__;

// Icons provided by lucide UMD (loaded via script tag)
const L = typeof self !== 'undefined' ? self.lucide : {};
const iconSet = {ArrowUpRight: L.ArrowUpRight, ArrowLeft: L.ArrowLeft, ArrowRight: L.ArrowRight, BookOpen: L.BookOpen, Camera: L.Camera, Landmark: L.Landmark, Plus: L.Plus, Minus: L.Minus, MoveUpRight: L.MoveUpRight, Maximize: L.Maximize, X: L.X, Info: L.Info, Footprints: L.Footprints, RotateCcw: L.RotateCcw, Mouse: L.Mouse, Navigation: L.Navigation, MapPin: L.MapPin, Route: L.Route, Coffee: L.Coffee, Trees: L.Trees, Leaf: L.Leaf, ShoppingBag: L.ShoppingBag, Waves: L.Waves, Play: L.Play, Pause: L.Pause};
const createIcons = L.createIcons || (() => {});
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const refreshIcons = () => createIcons({icons: iconSet, attrs: {'stroke-width': 1.6}});
let scene;
let selected = null;
const gray = new URLSearchParams(location.search).get('gray') === '1';
const app = document.querySelector('#app');
app.innerHTML = `
  <header class="site-header">
    <a class="brand" href="./" aria-label="上海路书首页"><span class="brand-symbol">${icon('route')}</span><span>上海路书<small>SHANGHAI, ON FOOT.</small></span></a>
    <div class="edition"><span class="edition-dot"></span> 城市漫游计划 <span class="edition-divider">/</span> ${SITE.edition}</div>
    <details class="series-switcher" id="series-switcher"><summary>路书系列 <span>▾</span></summary><div class="series-menu"><a href="../xinchang/"><span>01</span>新场古镇<small>打开 ↗</small></a><a href="../disney/"><span>02</span>迪士尼<small>打开 ↗</small></a><a href="../lingang/" class="current"><span>03</span>临港新城<small>当前</small></a><a href="../lujiazui/"><span>04</span>小陆家嘴<small>打开 ↗</small></a><a href="../shibo-qiantan/"><span>05</span>世博前滩<small>打开 ↗</small></a><a href="../hengfu-xintiandi/"><span>06</span>衡复新天地<small>打开 ↗</small></a><a href="../longhua-westbund/"><span>07</span>龙华西岸<small>打开 ↗</small></a></div></details>
    <button class="about-button" id="about">关于这份路书 ${icon('arrow-up-right')}</button>
  </header>
  <main class="experience">
    <section class="map-stage" aria-label="交互式三维街区">
      <div id="map"></div>
      <div id="map-status" class="map-status" role="status"><span class="loading-dot"></span> 正在展开这片街区…</div>
      <div class="scene-caption"><span class="scene-dot"></span><span>${SITE.caption}</span><small>3D STREETSCAPE</small></div>
      <svg class="marker-leaders" aria-hidden="true">${places.map(p=>`<line data-leader="${p.id}"/>`).join('')}</svg>
      <div id="markers" class="markers">${places.map(p => `<button class="map-marker marker-${p.id}" data-stop="${p.id}" aria-label="在地图上探索${p.name}"><span class="marker-badge">${p.number}</span><span class="marker-label">${p.short}</span></button>`).join('')}</div>
      <div id="street-labels" class="street-labels" aria-hidden="true">${SITE.labels.map(l=>`<span data-position="${l.position}">${l.name}<small>${l.english}</small></span>`).join('')}</div>
      <div class="map-tools" role="group" aria-label="地图控制"><button class="compass" id="north" aria-label="朝北查看" title="朝北查看"><span>N</span>${icon('navigation')}</button><div class="zoom-tools"><button id="zoom-in" aria-label="放大地图" title="放大">${icon('plus')}</button><button id="zoom-out" aria-label="缩小地图" title="缩小">${icon('minus')}</button></div><button id="reset" aria-label="回到路线全景" title="回到全景">${icon('maximize')}</button></div>
      <div class="map-hint">${icon('mouse')}<span class="desktop-hint">拖动旋转 <b>·</b> 滚轮缩放 <b>·</b> 点击建筑探索</span><span class="mobile-hint">单指旋转 · 双指缩放 · 点击探索</span></div>
      <div class="map-scale"><span></span><small>风格化建筑示意</small></div>
    </section>
    <aside class="story-panel" aria-label="散步路线与地点介绍">
      <section id="overview" class="overview">
        <p class="eyebrow">${SITE.eyebrow}</p>
        <h1>${SITE.headline}<span class="title-dot">。</span></h1>
        <div class="route-name">${SITE.routeName}</div>
        <p class="intro-copy">${SITE.intro}</p>
        <div class="route-facts"><div><strong id="distance">约 ${SITE.distance}</strong><span>公里主线</span></div><div><strong>${places.length}</strong><span>个停靠点</span></div><div><strong>${SITE.duration}</strong><span>${SITE.durationLabel}</span></div></div>
        <button class="start-button" id="start">${icon('footprints')} ${SITE.start} ${icon('arrow-up-right')}</button>
        <details class="arrival-guide"><summary>${icon('navigation')} 怎么到达 · 地铁与步行 ${icon('plus')}</summary>${arrivalGuide}</details>
        <div class="route-list-heading"><span>沿途，值得停一停</span><small>THE ITINERARY</small></div>
        <nav class="stop-list" aria-label="沿途地点">${places.map(p => `<button class="stop-button" data-stop="${p.id}"><span class="stop-number">${p.number}</span><span class="stop-copy"><strong>${p.name}</strong><small>${p.category} · 语音解说</small></span>${icon(p.icon)}</button>`).join('')}</nav>
        <p class="start-note">${SITE.note}</p>
      </section>
      <section id="detail" class="detail" hidden aria-label="地点详情"></section>
    </aside>
  </main>
  <footer class="site-footer"><span class="footer-note">用脚步，收藏一座城。</span><span class="footer-location">SHANGHAI <b>${SITE.coords}</b></span><div class="map-attribution">路线与建筑为风格化示意 · 非精确测绘</div></footer>
  <div class="sr-only" id="announcement" aria-live="polite"></div>
  <dialog id="credits" aria-labelledby="credits-title"><div class="dialog-top"><span class="eyebrow">BEHIND THE WALK</span><button class="icon-button" id="close-credits" aria-label="关闭关于路书">${icon('x')}</button></div><h2 id="credits-title">${SITE.dialogTitle}</h2><p>${SITE.dialogIntro}</p><h3>关于这片街区</h3><p>${SITE.mapNote}</p><p><a href="./data/streets.json" target="_blank" rel="noopener">查看本路线地理数据</a></p><h3>资料参考</h3><p>${SITE.sourceNote}</p><h3>交通参考</h3>${arrivalGuide}</dialog>
`;

const overview = document.querySelector('#overview');
const detail = document.querySelector('#detail');
const panel = document.querySelector('.story-panel');

let currentAudio = null;
const SERIES_LINKS = [["xinchang-ancient-town", "新场古镇", "../xinchang/"],["shanghai-disney", "迪士尼", "../disney/"],["shanghai-lingang", "临港新城", "../lingang/"],["shanghai-lujiazui", "小陆家嘴", "../lujiazui/"],["shibo-qiantan", "世博前滩", "../shibo-qiantan/"],["hengfu-xintiandi", "衡复新天地", "../hengfu-xintiandi/"],["longhua-westbund", "龙华西岸", "../longhua-westbund/"]];
function stopAudio() {
  if (!currentAudio) return;
  currentAudio.pause();
  const toggle = document.querySelector('#audio-toggle');
  if (toggle) toggle.innerHTML = `${icon('play')}<span><strong>听这一站</strong><small>中文解说 · 边走边听</small></span>`;
}
function audioCard(place) {
  return `<div class="audio-card"><button id="audio-toggle" aria-label="播放${place.name}中文解说">${icon('play')}<span><strong>听这一站</strong><small>中文解说 · 边走边听</small></span><em>语音</em></button><div class="audio-progress"><input id="audio-seek" type="range" min="0" max="100" value="0" aria-label="解说播放进度"><span id="audio-time">0:00</span></div><audio id="stop-audio" preload="none" src="./assets/audio/${place.id}.mp3"></audio></div>`;
}
function bindAudio(place) {
  stopAudio();
  const audio = document.querySelector('#stop-audio');
  if (!audio) return;
  currentAudio = audio;
  const toggle = document.querySelector('#audio-toggle');
  const seek = document.querySelector('#audio-seek');
  const time = document.querySelector('#audio-time');
  const format = value => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
  toggle.addEventListener('click', () => {
    if (audio.paused) audio.play().catch(() => { toggle.querySelector('small').textContent = '点击重试播放'; });
    else audio.pause();
  });
  audio.addEventListener('play', () => { toggle.innerHTML = `${icon('pause')}<span><strong>暂停解说</strong><small>正在播放 · ${place.short}</small></span><em>播放中</em>`; refreshIcons(); });
  audio.addEventListener('pause', () => { toggle.innerHTML = `${icon('play')}<span><strong>继续收听</strong><small>中文解说 · ${place.short}</small></span><em>语音</em>`; refreshIcons(); });
  audio.addEventListener('loadedmetadata', () => { seek.max = audio.duration || 100; time.textContent = format(audio.currentTime); });
  audio.addEventListener('timeupdate', () => { if (audio.duration) seek.value = audio.currentTime / audio.duration * 100; time.textContent = format(audio.currentTime); });
  audio.addEventListener('ended', () => { toggle.innerHTML = `${icon('play')}<span><strong>再听一遍</strong><small>中文解说 · ${place.short}</small></span><em>语音</em>`; refreshIcons(); });
  audio.addEventListener('error', () => { toggle.querySelector('small').textContent = '音频加载失败，请刷新重试'; });
  seek.addEventListener('input', () => { if (audio.duration) audio.currentTime = Number(seek.value) / 100 * audio.duration; });
}
function showMapPopup(id, button) {
  document.querySelector('.map-popup')?.remove();
  const place = places.find(p => p.id === id);
  const stage = document.querySelector('.map-stage');
  const popup = document.createElement('div');
  popup.className = 'map-popup';
  popup.innerHTML = `<button class="popup-close" aria-label="关闭地点卡片">×</button><span class="popup-index">STOP ${place.number} / ${String(places.length).padStart(2,'0')}</span><h3>${place.name}</h3><p>${place.category}</p><button class="popup-open">阅读这一站 <span>↗</span></button>`;
  stage.append(popup);
  const sr = stage.getBoundingClientRect(), br = button.getBoundingClientRect();
  const left = Math.max(12, Math.min(sr.width - popup.offsetWidth - 12, br.left - sr.left + br.width / 2 - popup.offsetWidth / 2));
  let top = br.top - sr.top - popup.offsetHeight - 18;
  if (top < 64) top = br.bottom - sr.top + 18;
  popup.style.left = `${left}px`; popup.style.top = `${Math.min(sr.height - popup.offsetHeight - 72, top)}px`;
  popup.querySelector('.popup-close').addEventListener('click', e => { e.stopPropagation(); popup.remove(); });
  popup.querySelector('.popup-open').addEventListener('click', e => { e.stopPropagation(); popup.remove(); selectStop(id); });
  popup.addEventListener('click', e => e.stopPropagation());
}

function selectStop(id) {
  const place = places.find(p => p.id === id);
  if (!place) return;
  selected = id;
  document.querySelector('#map-status').hidden = true;
  overview.hidden = true; detail.hidden = false;
  document.body.dataset.selected = id;
  document.querySelector('.scene-caption > span:nth-child(2)').textContent=id==='finish'?'行程收尾 · 散步继续':'聚焦地标 · 周边建筑淡显';
  detail.innerHTML = `<div class="detail-top"><button class="text-button" id="back-overview">${icon('arrow-left')} 路线总览</button><span class="stop-counter">${place.number} <span>/ ${String(places.length).padStart(2,'0')}</span></span></div><div class="detail-scroll"><p class="eyebrow">${place.english}</p><h2 tabindex="-1">${place.name}</h2><p class="address">${icon('map-pin')}${place.address}</p><div class="building-facts"><span><strong>${place.factLabel || '看点'}</strong>${place.fact}</span><span><strong>区域</strong>${place.area || SITE.area}</span><span><strong>类型</strong>${place.category}</span></div>${audioCard(place)}<h3 class="detail-lead">${place.lead}</h3><p>${place.description}</p>${place.content}<a class="source-link" href="${place.source}" target="_blank" rel="noopener">${place.sourceLabel} ${icon('arrow-up-right')}</a></div><div class="detail-bottom">${place.previous?`<button class="icon-button" id="previous-stop" aria-label="上一站：${places.find(p=>p.id===place.previous).short}">${icon('arrow-left')}</button>`:''}<button class="start-button" id="next-stop">${place.next && place.next !== 'finish' ? `<span>下一站 <b>${places.find(p => p.id === place.next).short}</b></span>${icon('arrow-right')}` : `<span>回到路线总览</span>${icon('rotate-ccw')}`}</button></div>`;
  document.querySelector('#back-overview').addEventListener('click', showOverview);
  document.querySelector('#next-stop').addEventListener('click', () => place.next && place.next !== 'finish' ? selectStop(place.next) : showOverview());
  document.querySelector('#previous-stop')?.addEventListener('click',()=>selectStop(place.previous));
  document.querySelector('#announcement').textContent = `第 ${Number(place.number)} 站，${place.name}`;
  document.querySelectorAll('[data-stop]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.stop === id)));
  panel.scrollTop = 0;
  refreshIcons();
  bindAudio(place);
  if (flatMapState) { const b=flatMapState.data.buildings.find(b=>b.id===flatMapState.data.landmarks?.[id]?.buildingId) || flatMapState.data.buildings.find(b=>Math.abs(b.center[0]-place.position[0])<.1&&Math.abs(b.center[1]-place.position[2])<.1); if(b){flatMapState.center=[b.center[0],b.center[1]];flatMapState.zoom=Math.max(2.1,Math.min(3.2,2.35+b.height/110));} updateFlatMap(); }
  scene?.focus(id);
  detail.querySelector('h2').focus({preventScroll: true});
}
function showOverview() {
  stopAudio();
  selected = null;
  overview.hidden = false; detail.hidden = true;
  delete document.body.dataset.selected;
  document.querySelector('.scene-caption > span:nth-child(2)').textContent=SITE.caption;
  document.querySelectorAll('[data-stop]').forEach(button => button.setAttribute('aria-pressed', 'false'));
  panel.scrollTop = 0;
  if (flatMapState) updateFlatMap();
  if (flatMapState) { flatMapState.angle = -Math.PI / 4; flatMapState.zoom = 1; flatMapState.center=[...flatMapState.homeCenter]; updateFlatMap(); }
  scene?.overview();
  document.querySelector('#announcement').textContent = '已回到路线总览';
  document.querySelector('#start').focus({preventScroll:true});
}
document.querySelectorAll('[data-stop]').forEach(button => button.addEventListener('click', event => { if (button.classList.contains('map-marker')) { event.stopPropagation(); showMapPopup(button.dataset.stop, button); } else selectStop(button.dataset.stop); }));
document.addEventListener('click', () => document.querySelector('.map-popup')?.remove());
addEventListener('resize', () => document.querySelector('.map-popup')?.remove());
document.querySelector('#start').addEventListener('click', () => selectStop(places[0].id));
document.querySelector('#reset').addEventListener('click', showOverview);
  document.querySelector('#zoom-in').addEventListener('click', () => {
    if (flatMapState) { flatMapState.zoom = Math.min(4, flatMapState.zoom * 1.3); flatMapState.canvas.dispatchEvent(new Event('redraw')); }
    else scene?.zoom(0.8);
  });
  document.querySelector('#zoom-out').addEventListener('click', () => {
    if (flatMapState) { flatMapState.zoom = Math.max(1, flatMapState.zoom / 1.3); flatMapState.canvas.dispatchEvent(new Event('redraw')); }
    else scene?.zoom(1.25);
  });
document.querySelector('#north').addEventListener('click', () => { if (flatMapState) { flatMapState.angle = -Math.PI / 4; updateFlatMap(); } else scene?.north(); });
const dialog = document.querySelector('#credits');
dialog.querySelector('h2 + p').textContent=SITE.dialogIntro;
dialog.querySelector('h3 + p').textContent=SITE.mapNote;
dialog.insertAdjacentHTML('beforeend',`<h3>建筑资料参考</h3><ul class="source-list">${SITE.sources.map(x=>`<li><a href="${x.url}" target="_blank" rel="noopener">${x.name} ↗</a></li>`).join('')}</ul><h3>交通参考</h3>${arrivalGuide}`);
document.querySelector('#about').addEventListener('click', () => dialog.showModal());
document.querySelector('#close-credits').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', e => {const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();});
refreshIcons();
document.querySelectorAll('.map-tools button').forEach(b => {b.disabled = true;});

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch { return false; }
}

let flatMapState = null;
function initializeFlatMap(data) {
  const map = document.querySelector('#map');
  map.querySelector('.flat-map')?.remove();
  const canvas = document.createElement('canvas');
  canvas.className = 'flat-map isometric-map';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${SITE.shortName}轻量三维地图，可拖动旋转，点击编号探索地点`);
  map.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const xs = data.buildings.flatMap(b => b.polygon.map(p => p[0]));
  const ys = data.buildings.flatMap(b => b.polygon.map(p => p[1]));
  const center = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  flatMapState = {canvas, ctx, data, center, homeCenter: [...center], redraw: () => drawIsometricMap(), angle: -Math.PI / 4, zoom: 1, scale: 1, width: 0, height: 0, drag: null};
  const status = document.querySelector('#map-status');
  status.hidden = false; status.classList.remove('map-error');
  status.textContent = '轻量 3D 模式 · 拖动旋转街区';
  status.style.pointerEvents = 'none';
  setTimeout(() => { status.hidden = true; }, 1600);
  document.querySelector('#markers').hidden = false;
  document.querySelector('#street-labels').hidden = true;
  document.querySelector('.marker-leaders').style.display = 'none';
  document.querySelector('.map-hint span').textContent = '拖动旋转 · 点击编号探索 · ＋ / － 缩放';
  document.querySelectorAll('.map-tools button').forEach(b => { b.disabled = false; });
  document.querySelector('#distance').textContent = `约 ${(data.routeLength / 1000).toFixed(1)}`;
  canvas.addEventListener('redraw', drawIsometricMap);
  const project = (x, z, y = 0) => {
    const st = flatMapState, dx = x - st.center[0], dz = z - st.center[1];
    const rx = dx * Math.cos(st.angle) - dz * Math.sin(st.angle);
    const rz = dx * Math.sin(st.angle) + dz * Math.cos(st.angle);
    return [st.width / 2 + (rx - rz) * .866 * st.scale * st.zoom,
      st.height / 2 + (rx + rz) * .5 * st.scale * st.zoom - y * .9 * st.scale * st.zoom];
  };
  const resize = () => {
    const rect = map.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    flatMapState.width = rect.width; flatMapState.height = rect.height;
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    canvas.style.width = `${rect.width}px`; canvas.style.height = `${rect.height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const radius = Math.max(...xs.map(x => Math.hypot(x - center[0], center[1])), ...ys.map(y => Math.hypot(center[0], y - center[1])));
    flatMapState.scale = Math.min(rect.width / (radius * 2.5), rect.height / (radius * 1.7 + 45));
    drawIsometricMap();
  };
  function drawIsometricMap() {
    const st = flatMapState;
    if (!st || !st.width) return;
    const {ctx: c, width: w, height: h} = st;
    c.clearRect(0, 0, w, h);
    const theme = st.data.theme || {}; const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, theme.bgTop || '#f4ecdd'); bg.addColorStop(1, theme.bgBottom || '#e8dcc7');
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.save(); c.globalAlpha = .34; c.strokeStyle = theme.grid || '#d8cbb6'; c.lineWidth = 1;
    for (let i = -900; i <= 900; i += 60) {
      let a = project(i, -700), b = project(i, 700); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke();
      a = project(-700, i); b = project(700, i); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke();
    }
    c.restore();
    const line = (pts, color, lineWidth, dash = []) => {
      c.beginPath(); pts.forEach((p, i) => { const q = project(p[0], p[1]); i ? c.lineTo(...q) : c.moveTo(...q); });
      c.strokeStyle = color; c.lineWidth = lineWidth * Math.sqrt(st.zoom); c.lineJoin = 'round'; c.lineCap = 'round'; c.setLineDash(dash); c.stroke(); c.setLineDash([]);
    };
    (st.data.water || []).forEach(poly => {
      c.beginPath(); poly.forEach((p,i) => { const q=project(p[0],p[1]); i?c.lineTo(...q):c.moveTo(...q); }); c.closePath();
      c.fillStyle = theme.water || '#a9c7c4'; c.globalAlpha=.85; c.fill(); c.globalAlpha=1;
      c.strokeStyle = theme.waterLine || '#8fb3b0'; c.lineWidth=1; c.stroke();
    });
    (st.data.green || []).forEach(poly => {
      c.beginPath(); poly.forEach((p,i) => { const q=project(p[0],p[1]); i?c.lineTo(...q):c.moveTo(...q); }); c.closePath();
      c.fillStyle='#a9ba91'; c.globalAlpha=.72; c.fill(); c.globalAlpha=1;
    });
    st.data.roads.forEach(r => line(r.points, theme.road || '#fbf4e8', 9));
    line(st.data.route, theme.road || '#fbf4e8', 8); line(st.data.route, theme.route || '#a34f32', 3, [7, 4]);
    const accent = b => {
      const [x, ground] = project(b.center[0], b.center[1], 0);
      const [, top] = project(b.center[0], b.center[1], b.height);
      const u = st.scale * st.zoom, h = Math.max(14, (ground - top) * 1.16), w = Math.max(20, u * Math.min(38, Math.max(...b.polygon.map(p => Math.hypot(p[0]-b.center[0], p[1]-b.center[1]))) * 1.65));
      const poly = (pts, fill, stroke = null, lw = 1) => { c.beginPath(); pts.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p)); c.closePath(); c.fillStyle=fill; c.fill(); if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke();} };
      const line = (a,b,color,lw=1) => { c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=lw;c.stroke(); };
      const circle = (cx,cy,r,fill,stroke=null) => { c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=1.2;c.stroke();} };
      if (b.style === 'bridge') {
        const bw=w*1.15,bh=Math.max(20,h*1.8),y=ground-bh;
        poly([[x-bw/2,y],[x+bw/2,y],[x+bw/2,ground],[x-bw/2,ground]],'#c9b99d','#8f7d63');
        c.fillStyle=theme.bgBottom||'#e8dcc7';c.fillRect(x-bw*.3,ground-bh*.42,bw*.6,bh*.42);
        c.beginPath();c.arc(x,ground-bh*.42,bw*.3,Math.PI,0);c.fill();
        line([x-bw*.58,y-3],[x+bw*.58,y-3],'#7f6c54',3);
        for(let i=-2;i<=2;i++)line([x+i*bw*.22,y-3],[x+i*bw*.22,y-10],'#7f6c54',1.5);
        line([x-bw*.58,y-10],[x+bw*.58,y-10],'#7f6c54',2);
      } else if (b.style === 'temple' || b.style === 'museum') {
        const rw=w*1.25,ry=top-h*.12;
        poly([[x-rw/2,ry+8],[x-rw*.36,ry],[x,ry-h*.18],[x+rw*.36,ry],[x+rw/2,ry+8],[x+rw*.3,ry+15],[x-rw*.3,ry+15]],'#6f5544','#4f3b2f');
        line([x-rw*.42,ry+9],[x+rw*.42,ry+9],'#b88b57',2);
        if(b.style==='temple')poly([[x-rw*.32,ry-h*.05],[x,ry-h*.28],[x+rw*.32,ry-h*.05]],'#7d5b43','#4f3b2f');
      } else if (b.style === 'mansion') {
        const rw=w*1.2,rh=h*.55;
        poly([[x-rw/2,top],[x+rw/2,top],[x+rw/2,top+rh],[x-rw/2,top+rh]],'#9b7454','#6f5039');
        poly([[x-rw*.32,top+rh*.18],[x+rw*.32,top+rh*.18],[x+rw*.32,top+rh*.82],[x-rw*.32,top+rh*.82]],theme.bgBottom||'#e8dcc7','#6f5039');
        line([x-rw*.55,top+2],[x+rw*.55,top+2],'#4f3b2f',3);
      } else if (b.style === 'pawnshop') {
        const aw=w*.42,ah=h*.72;
        c.fillStyle='#5b4637';c.fillRect(x-aw/2,ground-ah,aw,ah);
        c.beginPath();c.arc(x,ground-ah,aw/2,Math.PI,0);c.fill();
        c.fillStyle=theme.bgBottom||'#e8dcc7';c.fillRect(x-aw*.32,ground-ah*.55,aw*.64,ah*.55);
        c.beginPath();c.arc(x,ground-ah*.55,aw*.32,Math.PI,0);c.fill();
        line([x-aw*.7,ground-ah-5],[x+aw*.7,ground-ah-5],'#9b7454',3);
      } else if (b.style === 'tower' || b.style === 'teahouse') {
        for(let i=0;i<3;i++){
          const yy=top+h*(.12+i*.25),ww=w*(1-i*.18);
          const tierW=ww*(1-i*.16);poly([[x-tierW/2,yy+7],[x-tierW*.32,yy],[x,yy-h*.08],[x+tierW*.32,yy],[x+tierW/2,yy+7]],'#6f5544','#4f3b2f');line([x-tierW*.55,yy+8],[x+tierW*.55,yy+8],'#b99a72',1.4);
        }
        if(b.style==='teahouse'){c.fillStyle='#f0dfbd';c.fillRect(x+w*.28,top+h*.42,w*.32,h*.2);c.fillStyle='#7d4c35';c.font=`${Math.max(8,u*5)}px sans-serif`;c.textAlign='center';c.fillText('茶',x+w*.44,top+h*.56);}
      } else if (b.style === 'pearl') {
        line([x,ground],[x,top-h*.08],'#e9e1d2',Math.max(2,u*1.4));
        line([x-w*.22,ground],[x,ground-h*.38],'#d8cfc0',Math.max(1,u*.8));line([x+w*.22,ground],[x,ground-h*.38],'#d8cfc0',Math.max(1,u*.8));
        circle(x,ground-h*.2,Math.max(6,u*8),'#c95d79','#f4d7df');circle(x,ground-h*.56,Math.max(5,u*6.5),'#d7748e','#f4d7df');circle(x,ground-h*.75,Math.max(3,u*4),'#c95d79');
        for(const yy of [.28,.36,.43,.64,.69,.82])circle(x,ground-h*yy,Math.max(1.5,u*1.6),'#d7748e');
      } else if (b.style === 'twist') {
        c.beginPath();
        for(let i=0;i<=80;i++){const t=i/80,a=t*Math.PI*5,r=w*.34*(1-t*.55),px=x+Math.cos(a)*r,py=ground-h*t+Math.sin(a)*r*.22;i?c.lineTo(px,py):c.moveTo(px,py);}
        c.strokeStyle='rgba(238,247,246,.72)';c.lineWidth=Math.max(1,u*.9);c.stroke();
        line([x,top-h*.12],[x,top-h*.28],'#dce8e7',Math.max(1,u*.8));
      } else if (b.style === 'opener') {
        const hw=w*.32,hh=h*.1,oy=top+h*.06;
        poly([[x-hw,oy],[x+hw,oy],[x+hw*.72,oy+hh],[x-hw*.72,oy+hh]],theme.bgBottom||'#d6e0e2','#7d939b');
      } else if (b.style === 'jinmao') {
        for(let i=1;i<=7;i++)line([x-w*(.42-i*.025),ground-h*i/8],[x+w*(.42-i*.025),ground-h*i/8],'rgba(238,242,235,.65)',Math.max(1,u*.65));
        line([x,top-h*.08],[x,top-h*.28],'#d8e0dc',Math.max(1,u*.9));
      } else if (b.style === 'castle') {
        const bw=w*.9,bh=h*.9;
        poly([[x-bw/2,ground],[x-bw/2,ground-bh*.62],[x+bw/2,ground-bh*.62],[x+bw/2,ground]],'#e6c7b5','#a8756c');
        for(const [dx,scale] of [[-.46,.5],[-.3,.58],[-.14,.66],[.14,.66],[.3,.58],[.46,.5],[-.38,.72],[.38,.72],[0,1]]){
          const tw=w*.16*scale,th=h*(dx===0?.98:.62+scale*.08),tx=x+dx*w,ty=ground-th;
          c.fillStyle='#f0d9c8';c.fillRect(tx-tw/2,ty,tw,th);
          poly([[tx-tw*.75,ty],[tx,ty-th*.28],[tx+tw*.75,ty]],dx===0?'#4f7fa5':'#c7678d','#fff0e6');
        }
      } else if (b.style === 'maritime') {
        const rw=w*1.15;
        poly([[x-rw/2,top+h*.18],[x-rw*.18,top-h*.3],[x+rw*.12,top+h*.18]],'#f2eee2','#9ba9a5');
        poly([[x+rw*.02,top+h*.18],[x+rw*.38,top-h*.12],[x+rw*.5,top+h*.18]],'#dce5e1','#9ba9a5');
        line([x-rw*.5,top+h*.2],[x+rw*.52,top+h*.2],'#7d939b',2);
      } else if (b.style === 'astronomy') {
        c.beginPath();c.ellipse(x,top+h*.18,w*.46,h*.18,0,Math.PI,0);c.fillStyle='#dce8e5';c.fill();c.strokeStyle='#8da6a3';c.stroke();
        c.beginPath();c.ellipse(x,top+h*.12,w*.58,h*.13,-.28,0,Math.PI*2);c.strokeStyle='#b07b55';c.lineWidth=Math.max(2,u*1.4);c.stroke();
        circle(x,top-h*.02,Math.max(3,u*2.6),'#6f8f8c');c.beginPath();c.ellipse(x-w*.35,top+h*.18,u*5,u*8,-.25,0,Math.PI*2);c.strokeStyle='#f2eee2';c.lineWidth=Math.max(2,u*1.5);c.stroke();
      } else if (b.style === 'spaceship') {
        const rw=w*1.68, ry=top+h*.1;
        c.beginPath();c.ellipse(x,ry,rw*.58,h*.21,0,0,Math.PI*2);c.fillStyle='#c8d2d2';c.fill();c.strokeStyle='#7d9093';c.lineWidth=1.4;c.stroke();
        c.beginPath();c.ellipse(x,ry+3,rw*.51,h*.15,0,0,Math.PI);c.fillStyle='#8ea1a4';c.fill();
        c.beginPath();c.ellipse(x,ry-3,rw*.54,h*.13,0,0,Math.PI*2);c.strokeStyle='#506a70';c.lineWidth=Math.max(2,u*1.2);c.stroke();
        for(const dx of [-.32,0,.32])line([x+rw*dx,ry+h*.12],[x+rw*dx,ground],'#7d8988',2);
        line([x-rw*.58,ry+h*.03],[x+rw*.58,ry+h*.03],'#eef3ef',1.4);
      } else if (b.style === 'pagoda') {
        const tiers=7,th=h/tiers;
        for(let i=0;i<tiers;i++){
          const yy=ground-i*th,ww=w*1.24*(1-i*.075),bodyH=th*.6;
          c.fillStyle=i%2?'#b86b46':'#c47b52';c.fillRect(x-ww*.3,yy-bodyH,ww*.6,bodyH);
          c.fillStyle='#5e4938';c.fillRect(x-ww*.12,yy-bodyH*.72,ww*.24,bodyH*.42);
          poly([[x-ww*.68,yy-bodyH*.82],[x-ww*.48,yy-bodyH*1.08],[x,yy-bodyH*1.28],[x+ww*.48,yy-bodyH*1.08],[x+ww*.68,yy-bodyH*.82],[x+ww*.46,yy-bodyH*.68],[x-ww*.46,yy-bodyH*.68]],'#5c4b3c','#3f352c');
          line([x-ww*.58,yy-bodyH*.79],[x+ww*.58,yy-bodyH*.79],'#c49a62',1.1);
        }
        line([x,top-h*.08],[x,top-h*.3],'#c7a24f',2);circle(x,top-h*.32,Math.max(2,u*1.5),'#d6b45c');
      } else if (b.style === 'crown') {
        poly([[x-w*.62,top-h*.08],[x+w*.62,top-h*.08],[x+w*.36,ground],[x-w*.36,ground]],'#b74735','#7e2e25');
        for(let i=1;i<5;i++){const yy=top-h*.08+h*i/5;line([x-w*(.62-i*.052),yy],[x+w*(.62-i*.052),yy],'rgba(247,221,184,.62)',1);}
        for(const dx of [-.4,-.2,0,.2,.4])line([x+w*dx,top-h*.06],[x+w*dx*.55,ground],'rgba(247,221,184,.38)',1);
      } else if (b.style === 'greenhouse') {
        for(const dx of [-.3,0,.3]){
          const gx=x+w*dx,gw=w*.25,gy=top+h*.38;
          c.beginPath();c.ellipse(gx,gy,gw,h*.27,0,Math.PI,Math.PI*2);c.closePath();c.fillStyle='#b7d0c8';c.fill();c.strokeStyle='#f1f3df';c.lineWidth=1.4;c.stroke();
          for(const f of [-.5,0,.5])line([gx+gw*f,gy],[gx+gw*f,gy-Math.sqrt(Math.max(0,1-f*f))*h*.27],'rgba(244,247,229,.72)',.8);
        }
        line([x-w*.58,top+h*.4],[x+w*.58,top+h*.4],'#879d90',2);
      } else if (b.style === 'opera') {
        poly([[x-w*.58,ground],[x-w*.4,top+h*.25],[x-w*.12,top-h*.12],[x+w*.18,top+h*.02],[x+w*.46,top+h*.22],[x+w*.58,ground]],'#d9d6c9','#9e9f93');
        for(let i=0;i<5;i++)line([x-w*(.42-i*.06),top+h*(.22+i*.04)],[x+w*(.36-i*.05),ground-h*i*.04],'rgba(255,255,244,.78)',1.2);
        c.fillStyle='#6f8582';c.fillRect(x-w*.36,ground-h*.25,w*.72,h*.2);
      } else if (b.style === 'sports') {
        c.beginPath();c.ellipse(x,ground-h*.34,w*.66,h*.34,0,0,Math.PI*2);c.fillStyle='#d9ddd5';c.fill();c.strokeStyle='#98a49d';c.lineWidth=1.5;c.stroke();
        c.beginPath();c.ellipse(x,ground-h*.3,w*.48,h*.22,0,0,Math.PI*2);c.fillStyle='#7f9991';c.fill();c.strokeStyle='#edf0e4';c.lineWidth=1.2;c.stroke();
        c.beginPath();c.ellipse(x,ground-h*.28,w*.27,h*.11,0,0,Math.PI*2);c.fillStyle='#a9bf9a';c.fill();
      } else if (b.style === 'taikoo') {
        for(let i=0;i<3;i++){const bw=w*.28,bx=x+(i-1)*w*.32,by=ground-h*(.42+(i===1?.12:0));c.fillStyle='#b98b68';c.fillRect(bx-bw/2,by,bw,h*.42);poly([[bx-bw*.58,by],[bx,by-h*.18],[bx+bw*.58,by]],'#7d6853','#5f5143');}
      } else if (b.style === 'blackstone') {
        c.fillStyle='#9b9b8f';c.fillRect(x-w*.48,top,w*.96,h*.9);
        for(let i=0;i<4;i++)line([x-w*.5,top+h*(.18+i*.18)],[x+w*.5,top+h*(.18+i*.18)],'#d7d0ba',1.3);
        for(let i=0;i<5;i++){c.fillStyle='#566761';c.fillRect(x-w*.38+i*w*.19,top+h*.24,w*.1,h*.12);c.fillRect(x-w*.38+i*w*.19,top+h*.48,w*.1,h*.12);}
        poly([[x-w*.52,top],[x,top-h*.2],[x+w*.52,top]],'#777d73','#5d645d');
      } else if (b.style === 'musiccastle') {
        c.fillStyle='#b87555';c.fillRect(x-w*.48,top+h*.32,w*.96,h*.58);
        poly([[x-w*.55,top+h*.34],[x,top+h*.08],[x+w*.55,top+h*.34]],'#6e5140','#4e3b30');
        c.fillStyle='#c18a64';c.fillRect(x-w*.14,top-h*.12,w*.28,h*.56);poly([[x-w*.2,top-h*.1],[x,top-h*.32],[x+w*.2,top-h*.1]],'#6e5140');
        circle(x,top+h*.04,Math.max(2,u*2),'#f1dfae','#7d6545');
      } else if (b.style === 'wukang') {
        poly([[x-w*.5,top],[x+w*.42,top],[x+w*.58,top+h*.35],[x,ground],[x-w*.58,top+h*.42]],'#b6aa92','#807662');
        for(let i=1;i<5;i++)line([x-w*(.48-i*.02),top+h*i*.15],[x+w*(.4-i*.025),top+h*i*.15],'rgba(245,237,213,.72)',1);
      } else if (b.style === 'villa') {
        c.fillStyle='#c79573';c.fillRect(x-w*.4,top+h*.34,w*.8,h*.54);poly([[x-w*.5,top+h*.36],[x,top+h*.02],[x+w*.5,top+h*.36]],'#805b46','#5d4335');
        c.fillStyle='#657a71';c.fillRect(x-w*.24,top+h*.5,w*.16,h*.18);c.fillRect(x+w*.08,top+h*.5,w*.16,h*.18);
      } else if (b.style === 'shikumen' || b.style === 'site') {
        const bw=w*1.15,by=ground;
        c.fillStyle='#a9957b';c.fillRect(x-bw*.48,top+h*.28,bw*.28,h*.62);c.fillRect(x+bw*.2,top+h*.28,bw*.28,h*.62);
        poly([[x-bw*.52,top+h*.3],[x-bw*.34,top+h*.08],[x-bw*.2,top+h*.3]],'#655344','#4d4036');poly([[x+bw*.2,top+h*.3],[x+bw*.34,top+h*.08],[x+bw*.48,top+h*.3]],'#655344','#4d4036');
        c.fillStyle='#9b876d';c.fillRect(x-bw*.18,top+h*.38,bw*.36,h*.52);c.beginPath();c.arc(x,top+h*.58,bw*.14,Math.PI,0);c.fillStyle='#5f5142';c.fill();
      } else if (b.style === 'dome') {
        c.fillStyle='#9fa9a3';c.fillRect(x-w*.46,top+h*.42,w*.92,h*.45);
        c.beginPath();c.ellipse(x,top+h*.42,w*.48,h*.34,0,Math.PI,Math.PI*2);c.fillStyle='#bcc6bf';c.fill();c.strokeStyle='#edf0e5';c.lineWidth=1.4;c.stroke();
        for(const dx of [-.28,0,.28])line([x+w*dx,top+h*.42],[x+w*dx,top+h*.42-Math.sqrt(Math.max(0,1-(dx/.48)**2))*h*.34],'rgba(245,247,235,.8)',1);
      } else if (b.style === 'tanks') {
        for(let i=0;i<3;i++){const tx=x+(i-1)*w*.32,ty=top+h*.18+i%2*h*.12;c.fillStyle='#aab2ab';c.fillRect(tx-w*.13,ty,w*.26,h*.48);c.beginPath();c.ellipse(tx,ty,w*.13,h*.08,0,0,Math.PI*2);c.fillStyle='#d5dad1';c.fill();c.strokeStyle='#7d8981';c.stroke();}
      } else if (b.style === 'artcenter') {
        c.fillStyle='#a69b88';c.fillRect(x-w*.52,top+h*.3,w*1.04,h*.55);
        for(let i=0;i<3;i++)poly([[x-w*(.5-i*.02),top+h*.32],[x+w*(.18+i*.16),top+h*.08],[x+w*(.34+i*.16),top+h*.32]],'#7e8279','#62685f');
        c.fillStyle='#667b76';c.fillRect(x-w*.38,ground-h*.3,w*.76,h*.2);
      } else if (b.style === 'windmill') {
        for(let i=0;i<3;i++){const a=i*Math.PI*2/3,mx=x+Math.cos(a)*w*.22,my=top+h*.34+Math.sin(a)*h*.12;poly([[mx-w*.2,my],[mx+w*.2,my-h*.08],[mx+w*.2,my+h*.35],[mx-w*.2,my+h*.43]],'#aebdb7','#7d8e88');}
        circle(x,top+h*.35,Math.max(3,u*3),'#dce3db','#7d8e88');
      } else if (b.style === 'longmuseum') {
        c.fillStyle='#a6a79d';c.fillRect(x-w*.55,top+h*.25,w*1.1,h*.6);
        for(let i=0;i<5;i++){const ax=x-w*.42+i*w*.21;c.beginPath();c.arc(ax,ground-h*.18,w*.075,Math.PI,0);c.strokeStyle='#e7e5d8';c.lineWidth=2;c.stroke();}
        line([x-w*.58,top+h*.24],[x+w*.58,top+h*.24],'#e7e5d8',2);
      } else if (b.style === 'star') {
        poly([[x-w*.5,ground],[x-w*.42,top+h*.18],[x,top-h*.06],[x+w*.44,top+h*.16],[x+w*.52,ground]],'#8e9188','#686e66');
        for(let i=0;i<5;i++)line([x-w*.34+i*w*.17,top+h*.24],[x-w*.34+i*w*.17,ground],'rgba(238,240,226,.72)',1.2);
      } else if (b.style === 'park') {
        c.fillStyle='#91a87c';c.fillRect(x-w*.58,top+h*.38,w*1.16,h*.5);
        for(let i=0;i<7;i++){const tx=x-w*.46+(i%4)*w*.3,ty=top+h*.3+Math.floor(i/4)*h*.22;circle(tx,ty,Math.max(3,u*2.4),'#6f8d61','#56714e');line([tx,ty+2],[tx,ground-h*.08],'#7d6248',1.2);}
        c.fillStyle='#d4c3a2';c.fillRect(x-w*.14,ground-h*.32,w*.28,h*.2);poly([[x-w*.2,ground-h*.32],[x,ground-h*.46],[x+w*.2,ground-h*.32]],'#6d5a45');
      } else if (b.style === 'pavilion') {
        poly([[x-w*.55,ground],[x-w*.45,top+h*.38],[x+w*.45,top+h*.38],[x+w*.55,ground]],'#c7b28e','#8f7b60');
        poly([[x-w*.65,top+h*.4],[x,top+h*.02],[x+w*.65,top+h*.4],[x+w*.45,top+h*.5],[x-w*.45,top+h*.5]],'#6d5a45','#4f4133');
      } else if (b.style === 'glass') {
        for(let i=0;i<5;i++)line([x-w*.4,top+h*(.16+i*.15)],[x+w*.4,top+h*(.16+i*.15)],'rgba(238,247,244,.72)',1);
        line([x-w*.42,top],[x+w*.42,top],'#dce8e3',2);
      }
    };
    const drawVariant = b => {
      const line = (a,b,color,lw=1) => { c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle=color; c.lineWidth=lw; c.stroke(); };
      const [x, ground] = project(b.center[0], b.center[1], 0), [, top] = project(b.center[0], b.center[1], b.height);
      const u = st.scale * st.zoom, h = Math.max(10, ground-top), w = Math.max(16, u*22);
      if (b.variant === 'rowhouse') {
        c.beginPath(); c.moveTo(x-w*.55,top+h*.12); c.lineTo(x,top-h*.18); c.lineTo(x+w*.55,top+h*.12); c.closePath(); c.fillStyle='#9b6f55'; c.fill();
        for(let i=0;i<3;i++) line([x-w*.42,top+h*(.25+i*.2)],[x+w*.42,top+h*(.25+i*.2)],'rgba(247,239,216,.7)',1);
      } else if (b.variant === 'terrace') {
        for(let i=0;i<3;i++) line([x-w*(.48-i*.08),top+h*(.18+i*.24)],[x+w*(.48-i*.08),top+h*(.18+i*.24)],'rgba(247,239,216,.72)',1.2);
        c.fillStyle='rgba(247,239,216,.32)'; c.fillRect(x-w*.32,top,w*.64,h*.18);
      } else if (b.variant === 'tower') {
        for(let i=-2;i<=2;i++) line([x+i*w*.16,top],[x+i*w*.16,ground],'rgba(238,246,241,.45)',1);
        c.fillStyle='#dce6df'; c.fillRect(x-w*.42,top-h*.06,w*.84,Math.max(2,h*.06));
      } else if (b.variant === 'industrial' || b.variant === 'warehouse') {
        for(let i=0;i<3;i++){ c.beginPath(); c.moveTo(x-w*.5+i*w*.3,top+h*.16); c.lineTo(x-w*.32+i*w*.3,top-h*.08); c.lineTo(x-w*.14+i*w*.3,top+h*.16); c.closePath(); c.fillStyle='#8f9993'; c.fill(); }
      } else if (b.variant === 'shop') {
        c.fillStyle='#b45f4b'; c.fillRect(x-w*.48,top+h*.3,w*.96,Math.max(3,h*.12));
        c.fillStyle='#6f8580'; c.fillRect(x-w*.36,top+h*.48,w*.72,h*.24);
      } else if (b.variant === 'courtyard') {
        c.fillStyle='#91a77d'; c.fillRect(x-w*.26,top+h*.18,w*.52,h*.28);
      }
    };
    const structures = [...st.data.buildings.map(b => ({b, depth: b.center[0] * Math.sin(st.angle) + b.center[1] * Math.cos(st.angle), stop: places.find(p => String(p.position[0]) === String(b.center[0]) && String(p.position[2]) === String(b.center[1]))?.id})), ...(st.data.trees||[]).map((t,i)=>({b:{id:`tree-${i}`,center:[t[0],t[1]],height:8*t[2],polygon:[],style:'tree',_tree:t},depth:t[0]*Math.sin(st.angle)+t[1]*Math.cos(st.angle)}))];
    structures.sort((a, b) => a.depth - b.depth);
    for (const {b, stop} of structures) {
      if (b._tree) {
        const [x, ground] = project(b.center[0], b.center[1], 0), scale = b._tree[2] * st.scale * st.zoom * 1.28;
        c.beginPath(); c.ellipse(x+scale*2.4,ground+scale*.6,scale*4.2,scale*1.45,0,0,Math.PI*2); c.fillStyle='rgba(61,78,49,.14)'; c.fill();
        c.beginPath(); c.moveTo(x,ground); c.lineTo(x,ground-scale*7.4); c.strokeStyle='#7d6248'; c.lineWidth=Math.max(1,scale*.7); c.stroke();
        const colors=['#5f8055','#759362','#91a972'];
        for(let i=0;i<3;i++){ c.beginPath(); c.arc(x+(i-1)*scale*2.15,ground-scale*(7.3+(i===1?1.7:0)),scale*(3.55+(i===1?.65:0)),0,Math.PI*2); c.fillStyle=colors[i]; c.fill(); }
        continue;
      }
      const active = selected === stop, landmark = !!stop;
      const base = b.polygon.map(p => project(p[0], p[1], 0));
      const top = b.polygon.map(p => project(p[0], p[1], b.height));
      c.beginPath(); base.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath();
      c.fillStyle = 'rgba(76,53,39,.12)'; c.fill();
      for (let i = 0; i < base.length - 1; i++) {
        const shade = Math.abs(Math.sin(st.angle + i * Math.PI / 2));
        c.beginPath(); c.moveTo(...base[i]); c.lineTo(...base[i + 1]); c.lineTo(...top[i + 1]); c.lineTo(...top[i]); c.closePath();
        const urban = {brick:'#b98b70',wood:'#c2a77e',grayBrick:'#b6b8ae',glass:'#a9bcb9',park:'#91a684'}[b.style] || {rowhouse:'#c7a17d',terrace:'#d0b996',tower:'#9fb5b1',industrial:'#a8ada5',warehouse:'#b5aa95',shop:'#c78f79',courtyard:'#d9c49e'}[b.variant] || (shade > .5 ? (theme.sideA || '#c8b79d') : (theme.sideB || '#b5a185'));
        c.fillStyle = active ? '#8f412b' : landmark ? (theme.landmarkSide || '#b39a78') : urban; c.fill();
        c.strokeStyle = active ? '#7d3724' : '#a89070'; c.lineWidth = .6; c.stroke();
      }
      c.beginPath(); top.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath();
      const urbanTop = {brick:'#d7b298',wood:'#dcc6a5',grayBrick:'#d0d2c8',glass:'#c4d4d0',park:'#b0c29e'}[b.style] || {rowhouse:'#dec0a1',terrace:'#e1d0ae',tower:'#c6d7d2',industrial:'#c4c8c0',warehouse:'#d1c5ae',shop:'#e3b49f',courtyard:'#ead8b8'}[b.variant] || (theme.top || '#ded1bc');
      c.fillStyle = active ? '#c56b49' : landmark ? (theme.landmarkTop || '#dfcfb4') : urbanTop; c.fill();
      c.strokeStyle = active ? '#8f412b' : '#b39d7e'; c.lineWidth = active ? 1.5 : .7; c.stroke();
      if (b.style) accent(b);
      if (!landmark && b.variant) drawVariant(b);
      if (b.height > 5) {
        const a = top[0], d = top[2]; c.beginPath(); c.moveTo(...a); c.lineTo((a[0] + d[0]) / 2, (a[1] + d[1]) / 2); c.lineTo(...d);
        c.strokeStyle = 'rgba(96,70,46,.25)'; c.lineWidth = .7; c.stroke();
      }
    }
    const markerEls = [...document.querySelectorAll('.map-marker')];
    const occupied = [];
    markerEls.forEach((element, i) => {
      const p = places[i], anchor = project(p.position[0], p.position[2], p.position[1] + 7);
      element.hidden = !!selected && p.id !== selected;
      if (st.width < 600 && !selected) {
        const cols = Math.min(4, markerEls.length), rows = Math.ceil(markerEls.length / cols);
        const x = 34 + (i % cols) * (st.width - 68) / Math.max(1, cols - 1);
        const y = st.height - 118 - (rows - 1 - Math.floor(i / cols)) * 52;
        element.style.left = `${x}px`; element.style.top = `${y}px`; element.classList.remove('active'); return;
      }
      const half = element.offsetWidth / 2, mh = element.offsetHeight;
      const mx = Math.max(half + 12, Math.min(st.width - half - 12, anchor[0]));
      let my = Math.max(mh + 96, Math.min(st.height - 100, anchor[1]));
      const fits = (x,y) => !occupied.some(r => x + half + 5 > r.left && x - half - 5 < r.right && y > r.top && y - mh < r.bottom);
      if (!fits(mx,my)) {
        let placed = false;
        markerSearch: for (let step=0; step<=10; step++) for (const dx of [0,-58,58,-116,116,-174,174]) for (const dy of [0,-51,51,-102,102,-153,153]) {
          if (!step && !dx && !dy) continue;
          const x = mx + dx, y = my + dy;
          if (x >= half + 10 && x <= st.width - half - 10 && y >= mh + 84 && y <= st.height - 84 && fits(x,y)) {
            element.style.left = `${x}px`; element.style.top = `${y}px`;
            occupied.push({left:x-half,right:x+half,top:y-mh,bottom:y});
            element.classList.toggle('active', p.id === selected); placed = true; break markerSearch;
          }
        }
        if (placed) return;
      }
      occupied.push({left:mx-half,right:mx+half,top:my-mh,bottom:my});
      element.style.left = `${mx}px`; element.style.top = `${my}px`;
      element.classList.toggle('active', p.id === selected);
    });
  }
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    flatMapState.drag = {x: e.clientX, angle: flatMapState.angle, moved: false};
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', e => {
    const st = flatMapState; if (!st.drag) return;
    const dx = e.clientX - st.drag.x;
    if (Math.abs(dx) > 3) st.drag.moved = true;
    st.angle = st.drag.angle + dx * .008; drawIsometricMap();
  });
  const endDrag = e => {
    const st = flatMapState; if (!st.drag) return;
    if (!st.drag.moved) {
      const rect = canvas.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
      let nearest = null, distance = 26;
      places.forEach(p => {
        const rx = p.position[0] - st.center[0], rz = p.position[2] - st.center[1];
        const px = rx * Math.cos(st.angle) - rz * Math.sin(st.angle), pz = rx * Math.sin(st.angle) + rz * Math.cos(st.angle);
        const q = [st.width / 2 + (px - pz) * .866 * st.scale * st.zoom, st.height / 2 + (px + pz) * .5 * st.scale * st.zoom - (p.position[1] + 7) * .9 * st.scale * st.zoom];
        const d = Math.hypot(q[0] - x, q[1] - y); if (d < distance) { distance = d; nearest = p.id; }
      });
      if (nearest) selectStop(nearest);
    }
    st.drag = null; canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { flatMapState.drag = null; canvas.classList.remove('dragging'); });
  new ResizeObserver(resize).observe(map);
  requestAnimationFrame(resize);
}
function updateFlatMap() {
  if (!flatMapState) return;
  flatMapState.canvas.dispatchEvent(new Event('redraw'));
}

async function initializeMap() {
let data;
try {
  const response = await fetch('./data/streets.json');
  if (!response.ok) throw new Error('Map data is unavailable');
  data = await response.json();
  if (!supportsWebGL()) { initializeFlatMap(data); return; }
  const {WalkScene} = await import('./scene.js');
  scene = new WalkScene(document.querySelector('#map'), data, {gray, onSelect: selectStop});
  if (import.meta.env?.DEV) window.walkScene = scene;
  document.querySelector('#map-status').hidden = true;
  document.querySelectorAll('.map-tools button').forEach(b => {b.disabled = false;});
  document.querySelector('#distance').textContent = `约 ${(data.routeLength / 1000).toFixed(1)}`;
  if (gray) document.body.classList.add('gray-mode');
  if (selected) scene.focus(selected, false);
  const markerElements = [...document.querySelectorAll('.map-marker')];
  const labels = [...document.querySelectorAll('[data-position]')];
  const compassArrow = document.querySelector('.compass svg');
  scene.onFrame = () => {
    const occupied=[];
    markerElements.forEach((element, i) => {
      const p = scene.project(scene.anchorFor(places[i].id));
      element.hidden = !p.visible || (!!selected && selected !== places[i].id);
      const leader=document.querySelector(`[data-leader="${places[i].id}"]`);
      leader.style.display=element.hidden?'none':'';
      if(element.hidden)return;
      const halfWidth = element.offsetWidth / 2;
      const height=element.offsetHeight, width=scene.container.clientWidth, bottom=scene.container.clientHeight-40;
      let x=Math.max(halfWidth+14,Math.min(width-halfWidth-60,p.x)),y=Math.max(height+58,Math.min(bottom,p.y));
      const fits=(x,y)=>!occupied.some(r=>x+halfWidth+5>r.left&&x-halfWidth-5<r.right&&y>r.top-6&&y-height<r.bottom+6);
      if(!selected&&!fits(x,y)) {
        let found=false;
        for(let distance=1;distance<12&&!found;distance++)for(const sign of [-1,1]) {
          const cy=y+sign*distance*(height+7);
          if(cy>=height+58&&cy<=bottom&&fits(x,cy)){y=cy;found=true;break;}
        }
        if(!found)for(const cx of [halfWidth+14,width-halfWidth-60])for(let cy=height+58;cy<=bottom;cy+=height+7){if(fits(cx,cy)){x=cx;y=cy;found=true;break;}if(found)break;}
      }
      occupied.push({left:x-halfWidth,right:x+halfWidth,top:y-height,bottom:y});
      element.style.left = `${x}px`; element.style.top = `${y}px`;
      leader.setAttribute('x1',p.x);leader.setAttribute('y1',p.y);leader.setAttribute('x2',x);leader.setAttribute('y2',y-3);
    });
    labels.forEach(element => {
      const p = scene.project(element.dataset.position.split(',').map(Number));
      element.style.left = `${p.x}px`; element.style.top = `${p.y}px`; element.hidden = !p.visible || !!selected;
    });
    compassArrow.style.transform = `rotate(${-scene.controls.getAzimuthalAngle() * 180 / Math.PI - 45}deg)`;
    const d = scene.camera.position.distanceTo(scene.controls.target);
    document.querySelector('#zoom-in').disabled = d <= scene.controls.minDistance + 0.5;
    document.querySelector('#zoom-out').disabled = d >= scene.controls.maxDistance - 0.5;
  };
  scene.onError = message => {
    const status = document.querySelector('#map-status'); status.hidden = false; status.classList.add('map-error'); status.textContent = message;
    document.querySelectorAll('.map-tools button').forEach(b => {b.disabled = true;});
    document.querySelector('#markers').hidden = true;
    document.querySelector('.marker-leaders').style.display='none';
  };
} catch (error) {
  if (data) initializeFlatMap(data);
  else {
    const status = document.querySelector('#map-status');
    status.classList.add('map-error'); status.textContent = '地图暂时无法加载。你仍可点击地点阅读路书，刷新页面可重试。';
  }
  console.warn('3D view unavailable:', error.message);
}
}
initializeMap();
