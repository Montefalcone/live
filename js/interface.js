import { installFullscreen, mobileDevice } from './fullscreen.js?v=2.56';

// Request inline playback for the composite player. Browser-owned PiP can
// override this request, so also leave it through each supported API.
export function preventPictureInPicture(video, doc = video?.ownerDocument) {
  if (!video || !doc) return () => {};
  video.setAttribute('disablepictureinpicture', '');
  video.removeAttribute('autopictureinpicture');
  try { video.disablePictureInPicture = true; video.autoPictureInPicture = false; } catch { /* Read-only implementations. */ }
  let exiting = false, destroyed = false;
  async function leave() {
    if (destroyed || exiting) return;
    exiting = true;
    try {
      if (doc.pictureInPictureElement === video && typeof doc.exitPictureInPicture === 'function') {
        try { await doc.exitPictureInPicture(); } catch { /* Browser/user policy can refuse. */ }
      }
      if (!destroyed && video.webkitPresentationMode === 'picture-in-picture' && typeof video.webkitSetPresentationMode === 'function') {
        try { video.webkitSetPresentationMode('inline'); } catch { /* Native presentation remains browser-owned. */ }
      }
    } finally { exiting = false; }
  }
  video.addEventListener('enterpictureinpicture', leave);
  video.addEventListener('webkitpresentationmodechanged', leave);
  doc.addEventListener('visibilitychange', leave);
  void leave();
  return () => {
    destroyed = true;
    video.removeEventListener('enterpictureinpicture', leave);
    video.removeEventListener('webkitpresentationmodechanged', leave);
    doc.removeEventListener('visibilitychange', leave);
  };
}

// Best effort inside the page only: browser/OS zoom and native video fullscreen
// cannot be secured by page JavaScript. Privacy masks belong in the source video.
export function limitPlayerZoom(viewer) {
  if (!viewer) return;
  const prevent = event => { if (event.cancelable) event.preventDefault(); };
  const options = { passive: false, capture: true };
  viewer.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) prevent(event);
  }, options);
  for (const name of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
    viewer.addEventListener(name, prevent, options);
  }
  for (const name of ['touchstart', 'touchmove']) {
    viewer.addEventListener(name, event => {
      if (event.touches.length > 1) prevent(event);
    }, options);
  }
}

export function enhanceDisclosure(details, reducedMotion) {
  const doc = details.ownerDocument;
  const summary = details.querySelector('summary');
  const copy = details.querySelector('.about-copy');
  const village = details.parentElement;
  const card = doc.getElementById('makeCard');
  const moving = [doc.querySelector('.intro'), doc.getElementById('playerSlot'), village].filter(Boolean);
  let targetOpen = details.open;
  const running = new Set();

  function stop() {
    for (const effect of running) {
      effect.onfinish = null;
      effect.cancel();
    }
    running.clear();
  }

  function apply(open) {
    details.open = open;
    details.dataset.expanded = String(open);
    summary.setAttribute('aria-expanded', String(open));
  }

  function settle() {
    stop();
    apply(targetOpen);
  }

  function animate(element, frames, duration, done) {
    const effect = element.animate(frames, {
      duration, easing: 'cubic-bezier(.22,.74,.28,1)', fill: 'backwards'
    });
    running.add(effect);
    effect.onfinish = () => {
      if (running.delete(effect)) done?.();
    };
  }

  // Read two layouts per tap. Interpolate only transforms and opacity so the
  // video, toolbar and privacy canvas resize together without per-frame reflow.
  function move(open) {
    const before = moving.map(el => el.getBoundingClientRect());
    const cardOffset = card?.offsetTop;
    stop();
    apply(open);
    const after = moving.map(el => el.getBoundingClientRect());
    const movedCard = card && cardOffset !== card.offsetTop;
    const duration = open ? 235 : 200;
    moving.forEach((el, i) => {
      const a = before[i], b = after[i];
      if (!a.width || !b.width || !a.height || !b.height) return;
      const dx = a.left - b.left, dy = a.top - b.top;
      const sx = el === village ? 1 : a.width / b.width;
      const sy = el === village ? 1 : a.height / b.height;
      if (!dx && !dy && sx === 1 && sy === 1) return;
      animate(el, [
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')' },
        { transform: 'none' }
      ], duration);
    });
    if (open) animate(copy, [
      { opacity: 0, transform: 'translateY(-5px)' },
      { opacity: 1, transform: 'none' }
    ], duration);
    if (movedCard) animate(card, [{opacity: 0}, {opacity: 1}], duration);
  }

  function setOpen(open, withMotion = true) {
    targetOpen = open;
    if (!withMotion || reducedMotion.matches || typeof copy.animate !== 'function') {
      settle();
      return;
    }
    try {
      if (open === details.open) {
        // A second tap during the outgoing fade restores the existing text.
        settle();
      } else if (open) {
        move(true);
      } else {
        const opacity = doc.defaultView.getComputedStyle(copy).opacity;
        // Hold any interrupted movement at its current visual position.
        for (const effect of running) effect.pause();
        animate(copy, [{opacity}, {opacity: 0}], 70, () => {
          try { move(false); } catch { settle(); }
        });
      }
    } catch { settle(); }
  }

  summary.addEventListener('click', event => {
    event.preventDefault();
    setOpen(!targetOpen);
  });
  const interrupt = () => { if (running.size) settle(); };
  doc.defaultView.addEventListener('resize', interrupt);
  doc.addEventListener('fullscreenchange', interrupt);
  doc.getElementById('player')?.addEventListener('viewerexpand', interrupt);
  doc.getElementById('fullscreenButton')?.addEventListener('click', interrupt);
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', interrupt);
  else if (reducedMotion.addListener) reducedMotion.addListener(interrupt);
  // On handsets a tall open description would push the landscape page below
  // the fold on exit. Remember the user's choice separately in each orientation.
  const view = doc.defaultView;
  if (view.matchMedia) {
    const wide = view.matchMedia('(orientation: landscape)');
    const touch = view.matchMedia('(pointer: coarse)');
    let portraitOpen = wide.matches ? view.matchMedia('(max-height: 900px)').matches : targetOpen;
    let landscapeOpen = wide.matches && targetOpen;
    const turn = () => {
      if (!mobileDevice(view.navigator, touch.matches)) return;
      if (wide.matches) {
        portraitOpen = targetOpen;
        setOpen(landscapeOpen, false);
      } else {
        landscapeOpen = targetOpen;
        setOpen(portraitOpen, false);
      }
    };
    if (wide.addEventListener) wide.addEventListener('change', turn);
    else wide.addListener(turn);
  }
  // The parser already chose the mobile state. Never close and replay it.
  apply(targetOpen);
  return { setOpen, settle };
}

export function createLandscapeController({ orientation, isFullscreen, isMobile }) {
  let generation = 0;
  let requested = false;
  let pending = false;
  function unlock() {
    try { orientation?.unlock?.(); } catch { /* The platform may refuse. */ }
  }
  return {
    async enter() {
      if (pending || !isMobile() || !isFullscreen() || typeof orientation?.lock !== 'function') return false;
      const token = ++generation;
      pending = true;
      requested = true;
      try {
        await orientation.lock('landscape');
        if (token !== generation || !isFullscreen()) {
          if (!isFullscreen()) unlock();
          return false;
        }
        return true;
      } catch {
        if (token === generation) requested = false;
        return false;
      } finally {
        if (token === generation) pending = false;
      }
    },
    exit() {
      generation++;
      pending = false;
      if (requested) unlock();
      requested = false;
    },
  };
}

if (typeof document !== 'undefined') {
  preventPictureInPicture(document.getElementById('liveVideo'), document);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  limitPlayerZoom(document.getElementById('player'));
  const details = document.getElementById('aboutVillage');
  if (details) enhanceDisclosure(details, reducedMotion);
  installFullscreen(createLandscapeController);
}
// Preserve the current protected picture through a brief stall. Longer stalls
// get an explicit message; initial loading still uses the corrected poster.
export function playbackPresentation(state, details = {}) {
  const buffering = state === 'buffering';
  const livePicture = state === 'playing' || buffering;
  return {
    showPreview: !livePicture,
    showMessage: state !== 'playing' && !(buffering && details.phase === 'brief'),
    keepPrivacy: livePicture,
    showSpinner: state === 'loading' || (buffering && details.phase !== 'brief'),
  };
}
