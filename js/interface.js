import { installFullscreen, mobileDevice } from './fullscreen.js?v=2.58';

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

// Only cancel zoom gestures delivered to the document. Browser UI and
// system magnification remain available. Normal panning and taps stay native.
export function limitPageZoom(root) {
  const prevent = event => { if (event.cancelable) event.preventDefault(); };
  const options = { passive:false, capture:true };
  root.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) prevent(event);
  }, options);
  root.addEventListener('keydown', event => {
    if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.isComposing) return;
    if (['+', '=', '-', '−'].includes(event.key) ||
        ['NumpadAdd', 'NumpadSubtract'].includes(event.code)) prevent(event);
  }, options);
  for (const name of ['gesturestart', 'gesturechange', 'gestureend']) {
    root.addEventListener(name, prevent, options);
  }
  for (const name of ['touchstart', 'touchmove']) {
    root.addEventListener(name, event => {
      if (event.touches.length > 1) prevent(event);
    }, options);
  }
  root.addEventListener('dblclick', event => {
    if (!event.target?.closest?.('input, textarea, [contenteditable]')) prevent(event);
  }, options);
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

  const windowEl = details.querySelector('.about-reveal');
  const duration = 280;

  function stop() {
    for (const effect of running) {
      effect.onfinish = effect.oncancel = null;
      effect.cancel();
    }
    running.clear();
  }

  function apply(open, closing = false) {
    details.open = open || closing;
    details.dataset.expanded = String(open);
    summary.setAttribute('aria-expanded', String(open));
  }

  function settle() {
    stop();
    delete details.dataset.moving;
    apply(targetOpen);
  }

  function animate(element, from, to = 'none') {
    const effect = element.animate([{transform:from}, {transform:to}], {
      duration, easing:'cubic-bezier(.22, 1, .36, 1)', fill:'both'
    });
    running.add(effect);
    effect.oncancel = () => { if (running.has(effect)) settle(); };
    return effect;
  }

  // Capture the current screen positions before changing the layout once.
  // This includes unfinished motion on a quick second tap.
  function move(open) {
    const before = moving.map(el => el.getBoundingClientRect());
    const fromCard = card?.getBoundingClientRect();
    let progress = details.open ? 1 : 0;
    if (running.size) {
      const content = copy.getBoundingClientRect();
      const edge = windowEl.getBoundingClientRect();
      if (content.height) progress = Math.max(0, Math.min(1, 1 - (content.top - edge.top) / content.height));
    }
    stop();
    details.dataset.moving = "true";
    apply(open, !open);
    const after = moving.map(el => el.getBoundingClientRect());
    const toCard = card?.getBoundingClientRect();
    const dy = value => 'translateY(' + value + '%)';
    moving.forEach((el, i) => {
      const a = before[i], b = after[i];
      if (!a.width || !b.width || !a.height || !b.height) return;
      const x = a.left - b.left, y = a.top - b.top;
      const sx = el === village ? 1 : a.width / b.width;
      const sy = el === village ? 1 : a.height / b.height;
      if (x || y || sx !== 1 || sy !== 1) {
        animate(el, 'translate(' + x + 'px,' + y + 'px) scale(' + sx + ',' + sy + ')');
      }
    });
    if (fromCard && toCard && toCard.width) {
      const i = moving.indexOf(village);
      const delta = (fromCard.top - before[i].top) - (toCard.top - after[i].top);
      if (delta) animate(card, 'translateY(' + delta + 'px)');
    }
    const start = (1 - progress) * 100;
    animate(copy, dy(start), dy(open ? 0 : 100));
    const last = animate(windowEl, dy(open ? -start : 100 - start), dy(0));
    last.onfinish = () => { if (running.has(last)) settle(); };
  }

  function setOpen(open, withMotion = true) {
    targetOpen = open;
    if (!withMotion || reducedMotion.matches || !windowEl || typeof copy.animate !== 'function') {
      settle();
      return;
    }
    if (!running.size && open === details.open) return;
    try { move(open); } catch { settle(); }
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

if (typeof document !== 'undefined') {
  preventPictureInPicture(document.getElementById('liveVideo'), document);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  limitPageZoom(document);
  const details = document.getElementById('aboutVillage');
  if (details) enhanceDisclosure(details, reducedMotion);
  installFullscreen();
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
