(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ---------- Reveal on scroll ---------- */
  const revealObserver = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px" }) : null;
  $$(".reveal").forEach((el) => revealObserver ? revealObserver.observe(el) : el.classList.add("visible"));

  /* ---------- Scene data ---------- */
  const stops = {
    country: {
      index: "01",
      x: 430,
      kicker: "郊野 · 入城序曲",
      title: "春色从柳枝头开始",
      desc: "长卷从疏林薄雾展开：农舍、田畴、驮炭毛驴与踏春归人渐次出现，视线也由郊野缓缓移向都城。",
      evidence: "原画右段可见柳树、村舍、小桥、驴队与轿马，构成由乡入城的空间过渡。",
      inference: "晨雾浓度、柳叶色彩与环境声为艺术推演；画面并非对某一处郊野的精确测绘。"
    },
    river: {
      index: "02",
      x: 1130,
      kicker: "汴河 · 漕运命脉",
      title: "一条河养活一座城",
      desc: "汴河连接江淮漕运，是北宋都城的物资生命线。满载粮货的舟船、码头与往来行人，让城市运转起来。",
      evidence: "原画中段绘有大小舟船、码头、卸载货物的人群与沿岸仓储建筑。",
      inference: "船只行驶速度、水波与风声为场景化处理；具体航线与船型细节不作唯一认定。"
    },
    bridge: {
      index: "03",
      x: 2110,
      kicker: "画眼 · 虹桥",
      title: "一桥飞跨，百舸争渡",
      desc: "木拱桥横跨汴河，桥上人车拥挤，桥下大船正欲穿洞。船工撑篙、拉绳、放下桅杆，构成全卷最紧张的瞬间。",
      evidence: "虹桥以巨木纵横相贯形成拱形，桥下不设桥墩；《东京梦华录》以“无柱”“宛如飞虹”描述此类桥。",
      inference: "桥梁颜色、人物动作幅度与声音属于视觉复原；结构解释参考编木拱研究成果。"
    },
    city: {
      index: "04",
      x: 3520,
      kicker: "城门 · 街市",
      title: "城门之后，百业烟火",
      desc: "穿过城门，酒肆、茶坊、食摊、药铺与车马交织。不同身份的人在街边交易、交谈、等待，城市日常在此展开。",
      evidence: "原画左段可见城楼、街巷、店铺招牌、摊贩、车马与各色行人。",
      inference: "商铺字号、部分建筑色彩与街景声音为合理推演，不代表原画逐店逐屋的精确复制。"
    }
  };

  const stage = $("#sceneStage");
  const world = $("#sceneWorld");
  const infoPanel = $("#infoPanel");
  const zoomValue = $("#zoomValue");
  const tourToggle = $("#tourToggle");
  let baseScale = 1;
  let zoom = 1;
  let currentX = 0;
  let targetX = 0;
  let activeStop = "bridge";
  let dragging = false;
  let dragStartX = 0;
  let dragStartTarget = 0;
  let tourTimer = null;
  let tourIndex = 2;
  let hasInteracted = false;
  let lastTrigger = null;
  const sceneStatus = $("#sceneStatus");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stopOrder = ["country", "river", "bridge", "city"];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function metrics() {
    const scaledWidth = 4200 * baseScale * zoom;
    return {
      scaledWidth,
      maxX: Math.max(0, scaledWidth - stage.clientWidth),
      center: stage.clientWidth / 2
    };
  }

  function resizeScene() {
    baseScale = stage.clientHeight / 1100;
    const { maxX } = metrics();
    targetX = clamp(targetX, 0, maxX);
    currentX = clamp(currentX, 0, maxX);
    goToStop(activeStop, false);
  }

  function goToStop(id, openPanel = true) {
    const stop = stops[id];
    if (!stop) return;
    activeStop = id;
    if (openPanel) { hasInteracted = true; lastTrigger = document.activeElement; }
    const { maxX, center } = metrics();
    targetX = clamp(stop.x * baseScale * zoom - center, 0, maxX);
    if (openPanel) showInfo(id, true);
    updateActiveStop();
  }

  function updateActiveStop() {
    $$("[data-stop]").forEach((el) => {
      const active = el.dataset.stop === activeStop;
      el.classList.toggle("active", active);
      el.setAttribute("aria-pressed", String(active));
    });
    $$(".scene-nav [data-go]").forEach((el) => {
      const active = el.dataset.go === activeStop;
      el.classList.toggle("active", active);
      el.setAttribute("aria-pressed", String(active));
    });
  }

  function showInfo(id, moveFocus = false) {
    const data = stops[id];
    $("#infoIndex").textContent = data.index;
    $("#infoKicker").textContent = data.kicker;
    $("#infoTitle").textContent = data.title;
    $("#infoDesc").textContent = data.desc;
    $("#infoEvidence").textContent = data.evidence;
    $("#infoInference").textContent = data.inference;
    infoPanel.classList.add("open");
    infoPanel.removeAttribute("inert");
    infoPanel.setAttribute("aria-hidden", "false");
    stage.classList.add("panel-open");
    if (sceneStatus) sceneStatus.textContent = `已打开知识点：${data.title}`;
    if (moveFocus && lastTrigger?.matches("button")) {
      window.setTimeout(() => {
        if (infoPanel.classList.contains("open")) $("#infoClose").focus({ preventScroll: true });
      }, 0);
    }
  }

  function closeInfo() {
    const restore = infoPanel.contains(document.activeElement);
    infoPanel.classList.remove("open");
    infoPanel.setAttribute("aria-hidden", "true");
    infoPanel.setAttribute("inert", "");
    stage.classList.remove("panel-open");
    if (sceneStatus) sceneStatus.textContent = "知识点已关闭";
    if (restore && lastTrigger?.isConnected) lastTrigger.focus({ preventScroll: true });
  }

  function setZoom(nextZoom) {
    const { maxX, center } = metrics();
    const focusWorldX = (currentX + center) / (baseScale * zoom);
    zoom = clamp(nextZoom, 1, 1.8);
    const newMaxX = Math.max(0, 4200 * baseScale * zoom - stage.clientWidth);
    targetX = clamp(focusWorldX * baseScale * zoom - center, 0, newMaxX);
    currentX = clamp(currentX, 0, newMaxX);
    zoomValue.textContent = `${Math.round(zoom * 100)}%`;
    if (sceneStatus) sceneStatus.textContent = `缩放 ${Math.round(zoom * 100)}%`;
  }

  function animateScene() {
    currentX += (targetX - currentX) * 0.085;
    if (Math.abs(targetX - currentX) < 0.05) currentX = targetX;
    world.style.transform = `translate3d(${-currentX}px, 0, 0) scale(${baseScale * zoom})`;
    requestAnimationFrame(animateScene);
  }

  /* Pointer dragging */
  stage.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button, .info-panel, .zoom-controls")) return;
    dragging = true;
    hasInteracted = true;
    dragStartX = event.clientX;
    dragStartTarget = targetX;
    stage.setPointerCapture(event.pointerId);
  });

  stage.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragStartX;
    const { maxX } = metrics();
    targetX = clamp(dragStartTarget - dx, 0, maxX);
  });

  const endDrag = () => { dragging = false; };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("lostpointercapture", endDrag);

  stage.addEventListener("wheel", (event) => {
    if (event.target.closest(".info-panel")) return;
    event.preventDefault();
    hasInteracted = true;
    const { maxX } = metrics();
    targetX = clamp(targetX + event.deltaY + event.deltaX, 0, maxX);
  }, { passive: false });

  stage.addEventListener("keydown", (event) => {
    const { maxX } = metrics();
    if (event.key === "ArrowRight") targetX = clamp(targetX + 140, 0, maxX);
    else if (event.key === "ArrowLeft") targetX = clamp(targetX - 140, 0, maxX);
    else if (event.key === "+" || event.key === "=") setZoom(zoom + 0.15);
    else if (event.key === "-") setZoom(zoom - 0.15);
    else if (event.key === "Escape") closeInfo();
    else return;
    event.preventDefault();
  });

  $$("[data-stop]").forEach((button) => button.addEventListener("click", () => goToStop(button.dataset.stop)));
  $$(".scene-nav [data-go]").forEach((button) => button.addEventListener("click", () => goToStop(button.dataset.go)));
  $$(".scene-card-hit").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.go;
    stage.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    setTimeout(() => goToStop(id), reducedMotion ? 0 : 420);
  }));

  $("#zoomIn").addEventListener("click", () => setZoom(zoom + 0.15));
  $("#zoomOut").addEventListener("click", () => setZoom(zoom - 0.15));
  $("#infoClose").addEventListener("click", closeInfo);
  $("#sceneClose").addEventListener("click", closeInfo);

  /* Light mode */
  $$("[data-light]").forEach((button) => button.addEventListener("click", () => {
    const dusk = button.dataset.light === "dusk";
    stage.classList.toggle("dusk", dusk);
    $$("[data-light]").forEach((b) => { b.classList.toggle("active", b === button); b.setAttribute("aria-pressed", String(b === button)); });
  }));

  /* Fullscreen */
  $("#fullscreenBtn").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (stage.requestFullscreen) await stage.requestFullscreen();
    } catch (error) {
      console.warn("Fullscreen unavailable", error);
    }
  });
  document.addEventListener("fullscreenchange", () => setTimeout(resizeScene, 80));

  /* Auto tour */
  function stopTour() {
    if (tourTimer) clearInterval(tourTimer);
    tourTimer = null;
    tourToggle.setAttribute("aria-pressed", "false");
    tourToggle.textContent = "自动漫游";
  }

  function startTour() {
    tourToggle.setAttribute("aria-pressed", "true");
    tourToggle.textContent = "停止漫游";
    tourIndex = Math.max(0, stopOrder.indexOf(activeStop));
    goToStop(stopOrder[tourIndex]);
    tourTimer = setInterval(() => {
      tourIndex = (tourIndex + 1) % stopOrder.length;
      goToStop(stopOrder[tourIndex]);
    }, 5200);
  }

  tourToggle.addEventListener("click", () => tourTimer ? stopTour() : startTour());
  stage.addEventListener("pointerdown", () => { if (tourTimer) stopTour(); });
  stage.addEventListener("keydown", event => { if (tourTimer && ["ArrowLeft", "ArrowRight", "+", "=", "-"].includes(event.key)) stopTour(); });
  stage.addEventListener("wheel", () => { if (tourTimer) stopTour(); }, { passive: true });

  /* ---------- Ambient river sound (Web Audio, user initiated) ---------- */
  const soundToggle = $("#soundToggle");
  const soundLabel = $("#soundLabel");
  let audioContext = null;
  let ambientGain = null;
  let soundOn = false;

  function createAmbientSound() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    audioContext = new AudioCtx();
    const length = audioContext.sampleRate * 4;
    const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = audioContext.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 780;
    ambientGain = audioContext.createGain();
    ambientGain.gain.value = 0;
    source.connect(filter).connect(ambientGain).connect(audioContext.destination);
    source.start();
    return true;
  }

  soundToggle.addEventListener("click", async () => {
    if (!audioContext && !createAmbientSound()) {
      soundLabel.textContent = "浏览器不支持";
      return;
    }
    await audioContext.resume();
    soundOn = !soundOn;
    ambientGain.gain.cancelScheduledValues(audioContext.currentTime);
    ambientGain.gain.linearRampToValueAtTime(soundOn ? 0.16 : 0, audioContext.currentTime + 0.6);
    soundToggle.setAttribute("aria-pressed", String(soundOn));
    soundLabel.textContent = `环境声 · ${soundOn ? "开" : "关"}`;
  });

  /* ---------- Original scroll viewer ---------- */
  const originalViewer = $("#originalViewer");
  const originalImage = $("#originalImage");
  let originalWidth = 220;
  let originalDragging = false;
  let originalStartX = 0;
  let originalScrollLeft = 0;

  function applyOriginalWidth() {
    originalWidth = clamp(originalWidth, 120, 360);
    originalImage.style.width = `${originalWidth}%`;
  }

  $("#originalIn").addEventListener("click", () => { originalWidth += 30; applyOriginalWidth(); });
  $("#originalOut").addEventListener("click", () => { originalWidth -= 30; applyOriginalWidth(); });
  $("#originalReset").addEventListener("click", () => {
    originalWidth = window.innerWidth < 760 ? 280 : 220;
    applyOriginalWidth();
    originalViewer.scrollTo({ left: 0, behavior: reducedMotion ? "auto" : "smooth" });
  });

  originalViewer.addEventListener("pointerdown", (event) => {
    originalDragging = true;
    originalStartX = event.clientX;
    originalScrollLeft = originalViewer.scrollLeft;
    originalViewer.setPointerCapture(event.pointerId);
  });
  originalViewer.addEventListener("pointermove", (event) => {
    if (!originalDragging) return;
    originalViewer.scrollLeft = originalScrollLeft - (event.clientX - originalStartX);
  });
  const endOriginalDrag = () => { originalDragging = false; };
  originalViewer.addEventListener("pointerup", endOriginalDrag);
  originalViewer.addEventListener("pointercancel", endOriginalDrag);
  originalViewer.addEventListener("lostpointercapture", endOriginalDrag);

  /* ---------- Init ---------- */
  window.addEventListener("resize", resizeScene);
  if (window.innerWidth < 760) originalWidth = 280;
  applyOriginalWidth();
  resizeScene();
  updateActiveStop();
  requestAnimationFrame(animateScene);

  /* Open the bridge note shortly after entering the scene for first-time desktop visitors. */
  const sceneObserver = new IntersectionObserver((entries) => {
    if (window.innerWidth >= 900 && entries.some((entry) => entry.isIntersecting) && !hasInteracted) {
      setTimeout(() => {
        if (!hasInteracted && stage.getBoundingClientRect().top < window.innerHeight * 0.72) showInfo("bridge");
      }, 900);
      sceneObserver.disconnect();
    }
  }, { threshold: 0.35 });
  sceneObserver.observe(stage);
})();
