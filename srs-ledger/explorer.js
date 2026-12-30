(() => {
  'use strict';

  function init() {
    const grid = document.getElementById('atlas-grid');
    if (!grid || grid.dataset.explorerBound === 'true') return;
    grid.dataset.explorerBound = 'true';

    const cards = Array.from(grid.querySelectorAll('details.tech-card.method-item'));
    const filterButtons = Array.from(document.querySelectorAll('.filter-btn[data-filter]'));
    const filterCount = document.getElementById('filter-count');
    const motionToggle = document.getElementById('motion-toggle');
    const motionStatus = document.getElementById('motion-status');
    const expandToggle = document.getElementById('expand-all');
    const announcement = document.getElementById('explorer-announcement');
    const motionQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    const filters = new Set(['all', 'retention', 'load', 'effort']);
    let motionPaused = motionQuery ? motionQuery.matches : false;
    let pageVisible = !document.hidden;
    let resizeTimer = null;

    const methods = cards.map(card => {
      card.open = false;
      return {
        card,
        summary: card.querySelector('summary.method-summary'),
        title: card.querySelector('.method-title')?.textContent.trim() || '本方法',
        demo: card.querySelector('.method-demo'),
        svg: card.querySelector('.tech-visual svg'),
        demoToggle: card.querySelector('.demo-toggle'),
        paused: false,
        inView: true,
        playing: null
      };
    });
    const methodByDemo = new Map(methods.filter(m => m.demo).map(m => [m.demo, m]));
    const visibleMethods = () => methods.filter(m => !m.card.hidden);
    const isFullscreen = method => {
      const fullscreen = document.fullscreenElement || document.webkitFullscreenElement
        || document.querySelector('.demo-stage-fullscreen');
      return fullscreen === method.demo;
    };
    const canPlay = method => method.card.open && !method.card.hidden && !motionPaused
      && !method.paused && pageVisible && (method.inView || isFullscreen(method));

    function setSvgPlaying(method, playing) {
      if (!method.svg || method.playing === playing) return;
      if (playing && typeof method.svg.unpauseAnimations === 'function') {
        method.svg.unpauseAnimations();
      } else if (!playing && typeof method.svg.pauseAnimations === 'function') {
        method.svg.pauseAnimations();
      }
      method.playing = playing;
    }

    function renderMethod(method) {
      const { card, summary, demoToggle } = method;
      const open = card.open;
      if (summary) summary.setAttribute('aria-expanded', String(open));
      setSvgPlaying(method, canPlay(method));

      if (demoToggle) {
        demoToggle.disabled = motionPaused || !open || card.hidden;
        if (motionPaused) {
          demoToggle.textContent = '全局暂停中';
          demoToggle.setAttribute('aria-label', '全局动画已暂停');
        } else if (method.paused) {
          demoToggle.textContent = '▶ 播放本方法';
          demoToggle.setAttribute('aria-label', `播放${method.title}动画`);
        } else {
          demoToggle.textContent = 'Ⅱ 暂停本方法';
          demoToggle.setAttribute('aria-label', `暂停${method.title}动画`);
        }
      }
    }

    function renderExpandToggle() {
      if (!expandToggle) return;
      const visible = visibleMethods();
      const allOpen = visible.length > 0 && visible.every(m => m.card.open);
      expandToggle.disabled = visible.length === 0;
      expandToggle.textContent = allOpen ? '收起全部' : '展开全部';
      expandToggle.setAttribute('aria-label', allOpen ? '收起当前筛选的全部方法' : '展开当前筛选的全部方法');
    }

    function renderGlobalMotion() {
      document.body.classList.toggle('motion-paused', motionPaused);
      if (motionToggle) {
        motionToggle.setAttribute('aria-pressed', String(motionPaused));
        motionToggle.textContent = motionPaused ? '▶ 播放动画' : 'Ⅱ 暂停动画';
      }
      if (motionStatus) {
        const anyOpen = methods.some(m => m.card.open && !m.card.hidden);
        const anyPlaying = methods.some(canPlay);
        motionStatus.textContent = motionPaused
          ? '原理动画已暂停'
          : !anyOpen
            ? '当前无展开动画'
            : anyPlaying ? '原理动画播放中' : '展开动画已暂停';
      }
    }

    function enhanceScrollRegions(method) {
      if (!method.card.open || method.card.hidden) return;
      requestAnimationFrame(() => {
        const regions = method.card.querySelectorAll('.katex-display, .table-scroll, .tech-visual');
        regions.forEach(region => {
          const overflowing = region.scrollWidth > region.clientWidth + 1;
          if (overflowing) {
            region.tabIndex = 0;
            region.setAttribute('role', 'region');
            region.setAttribute('aria-label', `${method.title}：横向滚动查看完整${region.classList.contains('table-scroll') ? '表格' : region.classList.contains('tech-visual') ? '原理图' : '公式'}`);
          } else {
            region.removeAttribute('tabindex');
            if (region.classList.contains('katex-display') || region.classList.contains('tech-visual')) {
              region.removeAttribute('role');
              region.removeAttribute('aria-label');
            }
          }
        });
      });
    }

    function renderAll() {
      renderGlobalMotion();
      methods.forEach(renderMethod);
      renderExpandToggle();
    }

    methods.forEach(method => {
      if (method.summary) {
        method.summary.addEventListener('keydown', event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            method.card.open = !method.card.open;
          }
        });
      }
      method.card.addEventListener('toggle', () => {
        renderMethod(method);
        renderGlobalMotion();
        renderExpandToggle();
        enhanceScrollRegions(method);
        if (method.card.open && method.demo) {
          const visual = method.demo.querySelector('.tech-visual');
          if (visual) visual.scrollLeft = 0;
          const demoTop = method.demo.getBoundingClientRect().top;
          const threshold = window.matchMedia('(max-width: 860px)').matches ? 0.35 : 0.25;
          if (demoTop > window.innerHeight * threshold) {
            method.demo.scrollIntoView({ block: 'start', behavior: 'auto' });
          }
        }
      });
      if (method.demoToggle) {
        method.demoToggle.addEventListener('click', () => {
          method.paused = !method.paused;
          renderMethod(method);
          renderGlobalMotion();
        });
      }
    });

    function applyFilter(filter) {
      if (!filters.has(filter)) return;
      filterButtons.forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
      });
      methods.forEach(({ card }) => {
        const tags = (card.dataset.tags || '').split(/\s+/);
        card.hidden = !(filter === 'all' || tags.includes(filter));
      });
      if (filterCount) filterCount.textContent = `显示 ${visibleMethods().length} / ${methods.length}`;
      if (announcement) announcement.textContent = `筛选完成，当前显示 ${visibleMethods().length} 个方法`;
      renderAll();
      visibleMethods().forEach(enhanceScrollRegions);
    }

    filterButtons.forEach(button => {
      button.addEventListener('click', () => applyFilter(button.dataset.filter));
    });

    if (expandToggle) {
      expandToggle.addEventListener('click', () => {
        const visible = visibleMethods();
        const shouldOpen = !visible.every(m => m.card.open);
        visible.forEach(m => { m.card.open = shouldOpen; });
        if (announcement) announcement.textContent = `已${shouldOpen ? '展开' : '收起'}当前 ${visible.length} 个方法`;
        renderAll();
        visible.forEach(enhanceScrollRegions);
      });
    }

    if (motionToggle) {
      motionToggle.addEventListener('click', () => {
        motionPaused = !motionPaused;
        renderAll();
      });
    }

    document.addEventListener('visibilitychange', () => {
      pageVisible = !document.hidden;
      renderAll();
    });
    document.addEventListener('fullscreenchange', renderAll);
    document.addEventListener('webkitfullscreenchange', renderAll);
    document.addEventListener('demo-stage-fullscreen-change', renderAll);

    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => visibleMethods().forEach(enhanceScrollRegions), 120);
    });

    if (motionQuery) {
      const handleMotionPreference = event => {
        if (event.matches) {
          motionPaused = true;
          renderAll();
        }
      };
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', handleMotionPreference);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(handleMotionPreference);
      }
    }

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          const method = methodByDemo.get(entry.target);
          if (!method) return;
          method.inView = entry.isIntersecting;
          renderMethod(method);
        });
        renderGlobalMotion();
      }, { rootMargin: '200px 0px' });
      methods.forEach(m => { if (m.demo) observer.observe(m.demo); });
    }

    applyFilter('all');
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
