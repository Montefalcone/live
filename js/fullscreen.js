// The inline video, privacy canvas and controls always stay in the same DOM subtree.
export function mobileDevice(nav, coarse) {
  return coarse || nav.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) ||
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

export function installFullscreen(createLandscapeController) {
  const get = id => document.getElementById(id);
  const viewer = get('player');
  const stage = get('playerStage');
  const surface = get('videoSurface');
  const video = get('liveVideo');
  const toggle = get('fullscreenButton');
  const expand = get('nativeExpand');
  const wide = matchMedia('(orientation: landscape)');
  const coarse = matchMedia('(pointer: coarse)');
  const mobile = () => mobileDevice(navigator, coarse.matches);
  const viewport = window.visualViewport;
  const nativeElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const native = () => nativeElement() === viewer;
  const fallback = () => viewer.classList.contains('is-fullscreen-fallback');
  const full = () => native() || fallback();
  const request = viewer.requestFullscreen || viewer.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  const canExpand = () => request && exit &&
    (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true);
  const lock = createLandscapeController({orientation: screen.orientation, isMobile: mobile, isFullscreen: full});
  let dismissed = false, auto = false, busy = false, rejected = false;
  let wakeTimer, frame, lastWide, restoreFocus;

  function fit() {
    const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16/9;
    viewer.style.setProperty('--video-aspect', String(aspect));
    if (fallback() && viewport && viewport.scale === 1) {
      viewer.style.setProperty('--visible-height', viewport.height + 'px');
    } else viewer.style.removeProperty('--visible-height');
    if (!full()) {
      surface.style.width = surface.style.height = '100%';
      return;
    }
    const width = Math.min(stage.clientWidth, stage.clientHeight * aspect);
    if (!width) return;
    surface.style.width = width + 'px';
    surface.style.height = width / aspect + 'px';
  }

  function wake() {
    clearTimeout(wakeTimer);
    viewer.classList.remove('controls-asleep');
    if (!full() || !mobile() || !wide.matches || stage.dataset.state !== 'playing') return;
    wakeTimer = setTimeout(() => {
      if (full() && stage.dataset.state === 'playing') viewer.classList.add('controls-asleep');
    }, 2900);
  }

  function paint() {
    const on = full();
    viewer.classList.toggle('is-fullscreen', on);
    document.documentElement.classList.toggle('viewer-open', on);
    viewer.classList.toggle('touch-wide', on && mobile() && wide.matches);
    const label = on ? 'Esci da schermo intero' : 'Schermo intero';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    toggle.querySelector('use').setAttribute('href', on ? '#i-collapse' : '#i-expand');
    expand.hidden = !(auto && fallback() && !native() && !rejected && canExpand());
    if (!on) lock.exit();
    fit();
    wake();
  }

  function inPage(on) {
    if (fallback() !== on) {
      if (on) {
        // Settle an in-progress disclosure transform before using fixed positioning.
        viewer.dispatchEvent(new Event('viewerexpand'));
        restoreFocus = document.activeElement;
      }
      viewer.classList.toggle('is-fullscreen-fallback', on);
      for (const selector of ['.site-header','.intro','.village','.skip-link']) {
        document.querySelector(selector)?.toggleAttribute('inert', on);
      }
    }
    paint();
    if (on && !viewer.contains(document.activeElement)) viewer.focus({preventScroll:true});
    if (!on && !native() && restoreFocus && restoreFocus !== document.body) {
      restoreFocus.focus({preventScroll:true});
      restoreFocus = null;
    }
  }

  // Never lock auto-rotated views. A manual exit persists until the next portrait view.
  function sync() {
    const landscape = wide.matches;
    if (lastWide !== landscape) {
      lastWide = landscape;
      dismissed = false;
    }
    if (!mobile() || !landscape) {
      if (auto && !busy) {
        auto = false;
        inPage(false);
        if (native()) leaveNative();
      } else paint();
      return;
    }
    if (!busy && !dismissed && !full() && !nativeElement() && !document.hidden &&
        !document.querySelector('dialog[open]') && !video.webkitDisplayingFullscreen) {
      auto = true;
      inPage(true);
    } else paint();
  }

  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(sync);
  }

  function nativeChanged() {
    if (native()) {
      if (fallback()) inPage(false);
    } else if (viewer.classList.contains('is-fullscreen') && !fallback()) {
      auto = false;
      dismissed = wide.matches;
    }
    paint();
  }
  async function leaveNative() {
    if (!native() || !exit) return;
    try { await exit.call(document); } catch { /* The browser may have exited already. */ }
    nativeChanged();
  }

  async function leave() {
    dismissed = wide.matches;
    auto = false;
    if (native()) await leaveNative();
    else inPage(false);
  }

  // Only a deliberate tap can reliably request native element fullscreen.
  // Never hand the raw video to webkitEnterFullscreen: it loses the canvas.
  async function enter() {
    if (busy) return;
    busy = true;
    const wasAuto = auto;
    try {
      if (canExpand()) {
        try {
          await request.call(viewer);
          if (native()) {
            nativeChanged();
            if (!wasAuto && !wide.matches) void lock.enter();
            return;
          }
        } catch { /* Stay in the composite viewport on unsupported browsers. */ }
        rejected = true;
      }
      inPage(true);
      if (!wasAuto && !wide.matches) void lock.enter();
    } finally {
      busy = false;
      if (wasAuto && !wide.matches) sync();
    }
  }
  toggle.addEventListener('click', () => {
    if (!busy) void (full() ? leave() : enter());
  });
  expand.addEventListener('click', enter);
  for (const type of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(type, nativeChanged);
  for (const type of ['resize','orientationchange','pageshow']) window.addEventListener(type, schedule);
  viewport?.addEventListener('resize', schedule);
  if (wide.addEventListener) wide.addEventListener('change', sync);
  else wide.addListener(sync);
  window.addEventListener('pagehide', () => lock.exit());
  document.addEventListener('visibilitychange', schedule);
  for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close', schedule);
  for (const type of ['loadedmetadata','resize']) video.addEventListener(type, fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
  new MutationObserver(wake).observe(stage, {attributes:true, attributeFilter:['data-state']});
  for (const type of ['pointerdown','pointermove','focusin','keydown']) viewer.addEventListener(type, wake, {passive:true});
  document.addEventListener('keydown', event => {
    if (!fallback()) return;
    if (event.key === 'Escape') void leave();
    if (event.key !== 'Tab') return;
    wake();
    const buttons = [...viewer.querySelectorAll('button:enabled')].filter(el => el.getClientRects().length);
    if (!buttons.length) return;
    const first = buttons[0], last = buttons[buttons.length-1];
    if (!buttons.includes(document.activeElement) ||
        (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
  sync();
}
