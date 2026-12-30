(() => {
  'use strict';

  const MIN_ZOOM = 50;
  const MAX_ZOOM = 300;
  const ZOOM_STEP = 25;

  function init() {
    const demos = Array.from(document.querySelectorAll('.method-item .method-demo'));
    if (!demos.length) return;

    const mobileQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 720px)')
      : null;
    const states = [];
    let activeFullscreen = null;

    const defaultZoom = () => 100;
    const nativeFullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
    const isNativeFullscreen = demo => nativeFullscreenElement() === demo;

    function createButton(className, text) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `demo-stage-button ${className}`;
      button.textContent = text;
      return button;
    }

    function focusWithoutScroll(element) {
      if (!element || !element.isConnected) return;
      try {
        element.focus({ preventScroll: true });
      } catch (error) {
        element.focus();
      }
    }

    function restoreScroll(position) {
      if (!position) return;
      try {
        window.scrollTo({ left: position.x, top: position.y, behavior: 'instant' });
      } catch (error) {
        window.scrollTo(position.x, position.y);
      }
    }

    function updateScrollRegion(state) {
      if (!state.card.open || state.card.hidden || !state.demo.getClientRects().length) return;
      const visual = state.visual;
      const overflowing = visual.scrollWidth > visual.clientWidth + 1
        || visual.scrollHeight > visual.clientHeight + 1;
      state.demo.classList.toggle('demo-stage-overflowing', overflowing);
      if (overflowing) {
        visual.tabIndex = 0;
        visual.setAttribute('role', 'region');
        visual.setAttribute('aria-label', `${state.title}：缩放原理图，可使用方向键滚动`);
      } else {
        visual.removeAttribute('tabindex');
        visual.removeAttribute('role');
        visual.removeAttribute('aria-label');
      }
    }

    function renderZoom(state, announce) {
      const zoom = state.zoom;
      const resetZoom = defaultZoom();
      state.demo.style.setProperty('--demo-stage-zoom', `${zoom}%`);
      state.demo.dataset.demoStageZoom = String(zoom);
      state.svg.style.width = `${zoom}%`;
      state.svg.style.minWidth = mobileQuery && mobileQuery.matches ? `${5.2 * zoom}px` : '0px';

      state.zoomOut.disabled = zoom <= MIN_ZOOM;
      state.zoomIn.disabled = zoom >= MAX_ZOOM;
      state.zoomOut.setAttribute('aria-label', `缩小${state.title}原理图，当前${zoom}%`);
      state.zoomIn.setAttribute('aria-label', `放大${state.title}原理图，当前${zoom}%`);
      state.zoomReset.textContent = `${zoom}%`;
      state.zoomReset.title = `重置为默认缩放 ${resetZoom}%`;
      state.zoomReset.setAttribute('aria-label', `当前缩放${zoom}%，点击重置为默认${resetZoom}%`);
      if (announce) state.status.textContent = `${state.title}图示已缩放至${zoom}%`;
      requestAnimationFrame(() => updateScrollRegion(state));
    }

    function setZoom(state, value, customized, announce) {
      const visual = state.visual;
      const centerRatio = visual.scrollWidth > 0
        ? (visual.scrollLeft + visual.clientWidth / 2) / visual.scrollWidth
        : 0;
      state.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
      state.customized = customized;
      renderZoom(state, announce);
      requestAnimationFrame(() => {
        visual.scrollLeft = Math.max(0, centerRatio * visual.scrollWidth - visual.clientWidth / 2);
        updateScrollRegion(state);
      });
    }

    function createControls(state) {
      const controls = document.createElement('div');
      controls.className = 'demo-stage-controls';
      controls.setAttribute('role', 'group');
      controls.setAttribute('aria-label', `${state.title}图示缩放与全屏`);

      state.zoomOut = createButton('demo-stage-zoom-out', '−');
      state.zoomOut.title = '缩小';
      state.zoomReset = createButton('demo-stage-reset', `${state.zoom}%`);
      state.zoomIn = createButton('demo-stage-zoom-in', '+');
      state.zoomIn.title = '放大';
      state.fullscreenButton = createButton('demo-stage-fullscreen-toggle', '⛶');
      state.fullscreenButton.setAttribute('aria-pressed', 'false');
      state.fullscreenButton.setAttribute('aria-controls', state.demo.id);
      state.closeButton = createButton('demo-stage-close', '×');
      state.closeButton.title = '关闭全屏（Escape）';
      state.closeButton.setAttribute('aria-label', `关闭${state.title}全屏演示`);
      state.closeButton.hidden = true;

      controls.append(state.zoomOut, state.zoomReset, state.zoomIn, state.fullscreenButton);
      state.demoTop.insertBefore(controls, state.playToggle || null);
      state.demoTop.insertBefore(state.closeButton, state.playToggle ? state.playToggle.nextSibling : null);

      state.zoomOut.addEventListener('click', () => setZoom(state, state.zoom - ZOOM_STEP, true, true));
      state.zoomIn.addEventListener('click', () => setZoom(state, state.zoom + ZOOM_STEP, true, true));
      state.zoomReset.addEventListener('click', () => setZoom(state, defaultZoom(), false, true));
      state.fullscreenButton.addEventListener('click', () => {
        if (state.active) exitFullscreen(state);
        else enterFullscreen(state);
      });
      state.closeButton.addEventListener('click', () => exitFullscreen(state));
    }

    function renderFullscreen(state) {
      const label = state.active
        ? `退出${state.title}全屏演示`
        : `全屏查看${state.title}原理图`;
      state.fullscreenButton.setAttribute('aria-pressed', String(state.active));
      state.fullscreenButton.setAttribute('aria-label', label);
      state.fullscreenButton.title = state.active ? '退出全屏（Escape）' : '全屏查看';
      state.closeButton.hidden = !state.active;
    }

    function lockFallback(state) {
      if (state.fallbackLocked) return;
      state.fallbackLocked = true;
      state.bodyStyles = {};
      ['position', 'top', 'left', 'right', 'width', 'overflow', 'paddingRight'].forEach(property => {
        state.bodyStyles[property] = document.body.style[property];
      });
      state.htmlOverflow = document.documentElement.style.overflow;
      state.previousRole = state.demo.getAttribute('role');
      state.previousAriaModal = state.demo.getAttribute('aria-modal');

      const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
      const bodyPadding = Number.parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
      document.body.style.position = 'fixed';
      document.body.style.top = `-${state.scroll.y}px`;
      document.body.style.left = `-${state.scroll.x}px`;
      document.body.style.right = 'auto';
      document.body.style.width = '100%';
      document.body.style.overflow = 'hidden';
      if (scrollbarWidth) document.body.style.paddingRight = `${bodyPadding + scrollbarWidth}px`;
      document.documentElement.style.overflow = 'hidden';
      state.demo.setAttribute('role', 'dialog');
      state.demo.setAttribute('aria-modal', 'true');
    }

    function unlockFallback(state) {
      if (!state.fallbackLocked) return;
      Object.entries(state.bodyStyles).forEach(([property, value]) => {
        document.body.style[property] = value;
      });
      document.documentElement.style.overflow = state.htmlOverflow;
      if (state.previousRole === null) state.demo.removeAttribute('role');
      else state.demo.setAttribute('role', state.previousRole);
      if (state.previousAriaModal === null) state.demo.removeAttribute('aria-modal');
      else state.demo.setAttribute('aria-modal', state.previousAriaModal);
      state.fallbackLocked = false;
      state.bodyStyles = null;
    }

    function activateFullscreen(state, mode) {
      if (state.active && state.mode === mode) return;
      if (state.fallbackLocked) unlockFallback(state);
      state.active = true;
      state.mode = mode;
      state.requestPending = false;
      activeFullscreen = state;
      state.demo.classList.add('demo-stage-fullscreen');
      state.demo.classList.toggle('demo-stage-fallback', mode === 'fallback');
      if (mode === 'fallback') lockFallback(state);
      renderFullscreen(state);
      state.status.textContent = `${state.title}演示已全屏，按Escape关闭`;
      document.dispatchEvent(new CustomEvent('demo-stage-fullscreen-change', { detail: { demo: state.demo, active: true } }));
      requestAnimationFrame(() => {
        updateScrollRegion(state);
        focusWithoutScroll(state.closeButton);
      });
    }

    function deactivateFullscreen(state) {
      if (!state.active) return;
      const wasFallback = state.mode === 'fallback';
      const returnFocus = state.returnFocus;
      const returnScroll = state.scroll;
      state.active = false;
      state.mode = null;
      state.returnFocus = null;
      state.scroll = null;
      state.demo.classList.remove('demo-stage-fullscreen', 'demo-stage-fallback');
      if (wasFallback) unlockFallback(state);
      if (activeFullscreen === state) activeFullscreen = null;
      if (state.preFullscreen) {
        const previous = state.preFullscreen;
        state.preFullscreen = null;
        setZoom(state, previous.zoom, previous.customized, false);
      }
      renderFullscreen(state);
      state.status.textContent = `${state.title}演示已退出全屏`;
      document.dispatchEvent(new CustomEvent('demo-stage-fullscreen-change', { detail: { demo: state.demo, active: false } }));
      requestAnimationFrame(() => {
        const focusTarget = returnFocus && returnFocus.isConnected && returnFocus.getClientRects().length
          ? returnFocus
          : state.card.querySelector('summary');
        focusWithoutScroll(focusTarget);
        restoreScroll(returnScroll);
        updateScrollRegion(state);
      });
    }

    function enterFallback(state) {
      if (!state.active) activateFullscreen(state, 'fallback');
    }

    async function enterFullscreen(state) {
      if (state.active || state.requestPending || activeFullscreen) return;
      state.returnFocus = document.activeElement;
      state.scroll = { x: window.scrollX, y: window.scrollY };
      state.preFullscreen = { zoom: state.zoom, customized: state.customized };
      setZoom(state, 100, false, false);

      const request = state.demo.requestFullscreen || state.demo.webkitRequestFullscreen;
      const enabled = document.fullscreenEnabled !== false && document.webkitFullscreenEnabled !== false;
      if (typeof request !== 'function' || !enabled) {
        enterFallback(state);
        return;
      }

      state.requestPending = true;
      try {
        const result = request.call(state.demo);
        if (result && typeof result.then === 'function') {
          await result;
          state.requestPending = false;
          if (isNativeFullscreen(state.demo)) activateFullscreen(state, 'native');
          else enterFallback(state);
        } else {
          state.requestPending = false;
          if (isNativeFullscreen(state.demo)) activateFullscreen(state, 'native');
        }
      } catch (error) {
        state.requestPending = false;
        enterFallback(state);
      }
    }

    function exitFullscreen(state) {
      if (!state.active) return Promise.resolve();
      if (state.mode === 'native' && isNativeFullscreen(state.demo)) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof exit === 'function') {
          try {
            return Promise.resolve(exit.call(document)).then(() => {
              if (state.active) deactivateFullscreen(state);
            }).catch(() => {
              if (state.active) deactivateFullscreen(state);
            });
          } catch (error) {
            deactivateFullscreen(state);
            return Promise.resolve();
          }
        }
      }
      deactivateFullscreen(state);
      return Promise.resolve();
    }

    function handleFullscreenChange() {
      const nativeState = states.find(state => isNativeFullscreen(state.demo));
      if (nativeState) {
        activateFullscreen(nativeState, 'native');
      } else if (activeFullscreen && activeFullscreen.mode === 'native') {
        deactivateFullscreen(activeFullscreen);
      }
    }

    function handleKeydown(event) {
      const state = activeFullscreen;
      if (!state) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        exitFullscreen(state);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(state.demo.querySelectorAll(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      )).filter(element => !element.closest('[hidden]') && element.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const focused = document.activeElement;
      if (event.shiftKey && (focused === first || !state.demo.contains(focused))) {
        event.preventDefault();
        focusWithoutScroll(last);
      } else if (!event.shiftKey && (focused === last || !state.demo.contains(focused))) {
        event.preventDefault();
        focusWithoutScroll(first);
      }
    }

    demos.forEach((demo, index) => {
      const card = demo.closest('.method-item');
      const demoTop = demo.querySelector('.demo-top');
      const visual = demo.querySelector('.tech-visual');
      const svg = visual && visual.querySelector('svg');
      if (!card || !demoTop || !visual || !svg || demo.dataset.demoStageBound === 'true') return;

      demo.dataset.demoStageBound = 'true';
      if (!demo.id) {
        const baseId = `demo-stage-${index + 1}`;
        let uniqueId = baseId;
        let suffix = 2;
        while (document.getElementById(uniqueId)) uniqueId = `${baseId}-${suffix++}`;
        demo.id = uniqueId;
      }

      const state = {
        card,
        demo,
        demoTop,
        visual,
        svg,
        playToggle: demo.querySelector('.demo-toggle'),
        title: card.querySelector('.method-title')?.textContent.trim() || `方法 ${index + 1}`,
        zoom: defaultZoom(),
        customized: false,
        active: false,
        mode: null,
        requestPending: false,
        fallbackLocked: false,
        returnFocus: null,
        scroll: null
      };
      state.status = document.createElement('span');
      state.status.className = 'demo-stage-status';
      state.status.setAttribute('aria-live', 'polite');
      state.status.setAttribute('aria-atomic', 'true');
      demo.appendChild(state.status);

      svg.querySelectorAll('animateMotion').forEach(animation => {
        if (animation.parentElement) animation.parentElement.classList.add('demo-stage-motion-particle');
      });
      createControls(state);
      states.push(state);
      renderZoom(state, false);
      renderFullscreen(state);

      card.addEventListener('toggle', () => {
        if (!card.open && state.active) exitFullscreen(state);
        if (card.open) requestAnimationFrame(() => updateScrollRegion(state));
      });
    });

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('keydown', handleKeydown);
    window.addEventListener('resize', () => {
      requestAnimationFrame(() => states.forEach(updateScrollRegion));
    });

    if (mobileQuery) {
      const handleMobileChange = () => {
        states.forEach(state => {
          if (!state.customized) setZoom(state, defaultZoom(), false, false);
        });
      };
      if (typeof mobileQuery.addEventListener === 'function') {
        mobileQuery.addEventListener('change', handleMobileChange);
      } else if (typeof mobileQuery.addListener === 'function') {
        mobileQuery.addListener(handleMobileChange);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
