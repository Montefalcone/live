// The inline video, privacy canvas and controls always stay in the same DOM subtree.
export function mobileDevice(nav, coarse) {
  return coarse || nav.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) ||
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

// Landscape is always immersive on mobile. In portrait only a deliberate
// tap can start a session. A trip through landscape clears that intent.
export function presentation({mobile, wide, native, supported, manualOverlay = false, portraitRequest = false}) {
  const sideways = mobile && wide;
  return {
    sideways,
    overlay: !native && (sideways || manualOverlay),
    exitNative: mobile && !wide && native && !portraitRequest,
    button: !sideways || native || supported,
  };
}

export function installFullscreen() {
  const get = id => document.getElementById(id);
  const viewer = get('player');
  const stage = get('playerStage');
  const surface = get('videoSurface');
  const video = get('liveVideo');
  const toggle = get('fullscreenButton');
  const wide = matchMedia('(orientation: landscape)');
  const mobile = mobileDevice(navigator, matchMedia('(pointer: coarse)').matches);
  document.documentElement.classList.toggle('handheld', mobile);
  const viewport = window.visualViewport;
  const nativeElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const native = () => nativeElement() === viewer;
  const fallback = () => viewer.classList.contains('is-fullscreen-fallback');
  const full = () => viewer.classList.contains('is-fullscreen');
  const request = viewer.requestFullscreen || viewer.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  const supported = () => Boolean(request && exit && !rejected &&
    (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true));
  let portraitRequest = false, manualOverlay = false;
  let busy = false, rejected = false, sideways = false;
  let wakeTimer, frame, restoreFocus, suspended;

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
    if (!full() || !mobile || !wide.matches || stage.dataset.state !== 'playing') return;
    wakeTimer = setTimeout(() => {
      if (full() && stage.dataset.state === 'playing') viewer.classList.add('controls-asleep');
    }, 2900);
  }

  // Preserve the postcard draft in memory during rotation, including when
  // the user rotates a second time before the dialog's close event arrives.
  function pauseDialog() {
    const dialog = document.querySelector('dialog[open]');
    if (!dialog) return;
    const value = get('cardSignature').value;
    suspended = {dialog, value, closed:false};
    const draft = suspended;
    dialog.addEventListener('close', () => {
      draft.closed = true;
      resumeDialog();
    }, {once:true});
    dialog.close();
  }

  function resumeDialog() {
    if (!suspended?.closed || wide.matches || native() || document.querySelector('dialog[open]')) return;
    const {dialog,value} = suspended;
    suspended = null;
    if (dialog.id === 'cardDialog') {
      get('cardSignature').value = value;
      get('makeCard').click();
    } else dialog.showModal();
  }

  function sync() {
    if (mobile && wide.matches) {
      portraitRequest = false;
      manualOverlay = false;
    } else if (!busy && !native() && !manualOverlay) {
      portraitRequest = false;
    }
    const mode = presentation({mobile,wide:wide.matches,native:native(),supported:supported(),
      manualOverlay,portraitRequest});
    const entering = mode.sideways && !sideways;
    sideways = mode.sideways;
    const on = native() || mode.overlay;
    const changed = full() !== on;
    if (sideways) pauseDialog();
    if (changed && on) {
      viewer.dispatchEvent(new Event('viewerexpand'));
      restoreFocus = document.activeElement;
    }
    viewer.classList.toggle('is-fullscreen-fallback', mode.overlay);
    viewer.classList.toggle('is-fullscreen', on);
    viewer.classList.toggle('touch-wide', sideways);
    document.documentElement.classList.toggle('viewer-open', on);
    if (changed) {
      for (const selector of ['.site-header','.intro','.village','.skip-link']) {
        document.querySelector(selector)?.toggleAttribute('inert', on);
      }
    }
    const collapse = native() || manualOverlay;
    const label = collapse ? 'Esci da schermo intero' : 'Schermo intero';
    toggle.hidden = !mode.button;
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    toggle.querySelector('use').setAttribute('href', collapse ? '#i-collapse' : '#i-expand');
    fit();
    wake();
    if (changed && on && !viewer.contains(document.activeElement)) viewer.focus({preventScroll:true});
    if (changed && !on) {
      if (restoreFocus && restoreFocus !== document.body) restoreFocus.focus({preventScroll:true});
      restoreFocus = null;
    }
    if (mode.exitNative && !busy) void leaveNative();
    if (!on) resumeDialog();
    if (entering && !busy && !suspended && !document.hidden && !nativeElement() &&
        supported() && navigator.userActivation?.isActive) void enterNative(true);
  }

  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(sync);
  }

  async function leaveNative() {
    if (!native() || !exit || busy) return;
    busy = true;
    try { await exit.call(document); } catch { /* The browser owns this transition. */ }
    finally {
      busy = false;
      if (!native()) sync();
    }
  }

  async function enterNative(automatic = false) {
    if (busy) return;
    portraitRequest = mobile && !wide.matches && !automatic;
    busy = true;
    try {
      if (supported()) {
        // Request the wrapper, never the uncomposited video.
        await request.call(viewer);
      } else manualOverlay = !mobile || portraitRequest;
    } catch {
      if (!automatic) rejected = true;
      manualOverlay = !mobile || portraitRequest;
    } finally {
      busy = false;
      sync();
    }
  }

  toggle.addEventListener('click', () => {
    if (busy) return;
    if (native()) void leaveNative();
    else if (manualOverlay) { manualOverlay = false; sync(); }
    else void enterNative();
  });
  for (const type of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(type, sync);
  for (const type of ['resize','orientationchange','pageshow']) window.addEventListener(type, schedule);
  viewport?.addEventListener('resize', schedule);
  if (wide.addEventListener) wide.addEventListener('change', sync);
  else wide.addListener(sync);
  document.addEventListener('visibilitychange', schedule);
  for (const type of ['loadedmetadata','resize']) video.addEventListener(type, fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
  new MutationObserver(wake).observe(stage, {attributes:true, attributeFilter:['data-state']});
  for (const type of ['pointerdown','pointermove','focusin','keydown']) viewer.addEventListener(type, wake, {passive:true});
  document.addEventListener('keydown', event => {
    if (!full() || native()) return;
    if (event.key === 'Escape' && manualOverlay) {
      manualOverlay = false;
      sync();
    }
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
