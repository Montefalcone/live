// The ambient sway runs on a separate child. Mouse impulses always decay to
// zero relative to that moving child, so ending a sweep cannot cause a snap.
export function swingFrames(angle, speed) {
  const count = 64;
  return Array.from({length:count + 1}, (_, i) => {
    const t = i / count;
    const wave = angle * Math.cos(4 * Math.PI * t) + speed * Math.sin(4 * Math.PI * t);
    const degrees = wave * Math.exp(-3.1 * t) * (1 - t * t);
    return {transform:'rotate(' + degrees.toFixed(3) + 'deg)'};
  });
}

export function installLanterns(root) {
  if (!root || !window.Element.prototype.animate) return;
  const theme = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const compact = matchMedia('(max-height:500px)');
  const lamps = Array.from(root.querySelectorAll('.star-anchor'), anchor => ({
    anchor, drop:anchor.querySelector('.star-push'), inside:false
  }));
  let previous, active = false;
  function measure() {
    previous = null;
    for (const lamp of lamps) {
      const r = lamp.anchor.getBoundingClientRect();
      lamp.x = r.left + r.width / 2;
      lamp.y = r.bottom;
      lamp.top = r.top;
      lamp.length = r.height;
      lamp.range = Math.max(12, Math.min(34, r.width * .22));
      lamp.inside = false;
    }
  }

  function nudge(lamp, direction, strength) {
    // When the mouse returns, start at the current angle of the fading impulse.
    let angle = 0;
    if (lamp.effect) {
      const t = lamp.effect.effect.getComputedTiming().progress;
      if (t != null) {
        const transform = getComputedStyle(lamp.drop).transform;
        if (transform !== 'none') {
          const m = new DOMMatrixReadOnly(transform);
          angle = Math.atan2(m.b, m.a) * 180 / Math.PI;
        }
      }
      lamp.effect.cancel();
    }
    const duration = 1280 + 92 * Math.sqrt(lamp.length);
    lamp.effect = lamp.drop.animate(swingFrames(angle, -direction * strength), {duration});
    lamp.effect.onfinish = event => {
      if (lamp.effect === event.target) lamp.effect = null;
    };
  }

  function reset() {
    previous = null;
    for (const lamp of lamps) lamp.inside = false;
  }
  function hover(event) {
    if (event.pointerType !== 'mouse' || event.buttons) return;
    if (event.target.closest?.('dialog, #player')) { reset(); return; }
    const {clientX:x,clientY:y,timeStamp:now} = event;
    const dx = previous && now - previous.now < 180 ? x - previous.x : 0;
    previous = {x,now};
    for (const lamp of lamps) {
      if (!lamp.length) continue;
      const range = y < lamp.y - lamp.range ? lamp.range * .52 : lamp.range;
      const inside = y > lamp.top && y < lamp.y + lamp.range && Math.abs(x - lamp.x) < range;
      if (inside && !lamp.inside) {
        const direction = Math.abs(dx) > .5 ? Math.sign(dx) : x > lamp.x ? -1 : 1;
        const leverage = Math.min(1, (y - lamp.top) / lamp.length);
        nudge(lamp, direction, (4.8 + Math.min(2.2, Math.abs(dx) * .17)) * (.52 + .48 * leverage));
      }
      lamp.inside = inside;
    }
  }

  function sync() {
    const show = theme.classList.contains('christmas') && !theme.classList.contains('viewer-open')
      && !document.hidden && !compact.matches && !reduce.matches;
    root.classList.toggle('resting', !show);
    const listen = show && mouse.matches;
    if (listen === active) return;
    active = listen;
    if (listen) {
      measure();
      window.addEventListener('resize',measure);
      document.addEventListener('pointermove',hover,{passive:true});
      document.addEventListener('pointerleave',reset);
    } else {
      window.removeEventListener('resize',measure);
      document.removeEventListener('pointermove',hover);
      document.removeEventListener('pointerleave',reset);
      for (const lamp of lamps) {
        lamp.effect?.cancel();
        lamp.effect = null;
      }
    }
  }
  for (const mq of [mouse,reduce,compact]) {
    if (mq.addEventListener) mq.addEventListener('change',sync);
    else mq.addListener(sync);
  }
  document.addEventListener('visibilitychange',sync);
  new MutationObserver(sync).observe(theme,{attributes:true,attributeFilter:['class']});
  sync();
}

if (typeof document !== 'undefined') installLanterns(document.querySelector('.winter-stars'));
