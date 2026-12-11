// Only animate the team during a pass. Changing tabs or enabling reduced motion cancels the flight.
const flight = document.querySelector('.flight');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const theme = document.documentElement;
const interval = 78000;
let timer;

function enabled() {
  return !document.hidden && !motion.matches && theme.classList.contains('christmas');
}

function start() {
  if (!enabled()) return;
  flight.style.setProperty('--flight-header', document.querySelector('.site-header').offsetHeight + 'px');
  const seconds = Math.min(16, Math.max(10, window.innerWidth / 100 + 6));
  flight.style.setProperty('--duration', seconds + 's');
  flight.classList.add('is-flying');
  timer = setTimeout(() => {
    flight.classList.remove('is-flying');
    timer = setTimeout(start, interval - seconds * 1000);
  }, seconds * 1000);
}

function sync() {
  clearTimeout(timer);
  flight.classList.remove('is-flying');
  if (enabled()) timer = setTimeout(start, 3000);
}

if (flight) {
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
  new MutationObserver(sync).observe(theme, { attributes: true, attributeFilter: ['class'] });
  sync();
}
