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
  const summary = details.querySelector('summary');
  let targetOpen = details.open;
  let animation = null;
  let generation = 0;

  function cancelAnimation() {
    if (!animation) return;
    animation.onfinish = null;
    animation.oncancel = null;
    animation.cancel();
    animation = null;
  }
  function finish(open) {
    generation++;
    cancelAnimation();
    targetOpen = open;
    details.open = open;
    details.style.height = '';
    details.style.overflow = '';
    summary.setAttribute('aria-expanded', String(open));
    details.dataset.expanded = String(open);
  }
  function setOpen(open, animate = true) {
    const start = details.getBoundingClientRect().height;
    cancelAnimation();
    const token = ++generation;
    targetOpen = open;
    if (!animate || reducedMotion.matches || typeof details.animate !== 'function') {
      finish(open);
      return;
    }
    // Measure the real target, including wrapped text and the desktop height cap.
    details.style.height = '';
    details.style.overflow = '';
    details.open = open;
    const end = details.getBoundingClientRect().height;
    details.open = true;
    summary.setAttribute('aria-expanded', String(open));
    details.dataset.expanded = String(open);
    details.style.height = `${start}px`;
    details.style.overflow = 'hidden';
    try {
      animation = details.animate(
        [{ height: `${start}px` }, { height: `${end}px` }],
        { duration: 280, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      );
      animation.onfinish = () => { if (token === generation) finish(open); };
      animation.oncancel = () => { if (token === generation) finish(open); };
    } catch { finish(open); }
  }
  summary.addEventListener('click', event => {
    event.preventDefault();
    setOpen(!targetOpen);
  });
  const settle = () => finish(targetOpen);
  // Rotation/resize must not leave a stale pixel height or override user choice.
  details.ownerDocument.defaultView.addEventListener('resize', settle);
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', settle);
  else if (reducedMotion.addListener) reducedMotion.addListener(settle);
  const initiallyOpen = targetOpen;
  finish(false);
  if (initiallyOpen) setOpen(true);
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
