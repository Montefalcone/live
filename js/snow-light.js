// A few snow crystals catch warm light where the visitor moves across the paper.
const field = document.querySelector('.snow-light');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let lastTime = -Infinity;
let lastX = -Infinity;
let lastY = -Infinity;

function lightSnow(event, count) {
  if (!event.isPrimary || motion.matches || document.hidden ||
      !document.documentElement.classList.contains('christmas') ||
      event.target.closest('.viewer, button, a, summary, dialog') ||
      !field || typeof field.animate !== 'function') return;

  for (let i = 0; i < count; i++) {
    if (field.childElementCount >= 18) field.firstElementChild.remove();
    const dot = document.createElement('i');
    const angle = Math.random() * Math.PI * 2;
    const distance = 6 + Math.random() * 18;
    dot.style.left = (event.clientX + Math.cos(angle) * distance) + 'px';
    dot.style.top = (event.clientY + Math.sin(angle) * distance) + 'px';
    field.append(dot);
    const drift = Math.cos(angle) * 7;
    const light = dot.animate([
      { opacity: 0, transform: 'scale(.5)' },
      { opacity: .8, transform: 'scale(1)', offset: .24 },
      { opacity: 0, transform: 'translate(' + drift + 'px,-10px) scale(.5)' }
    ], { duration: 680 + Math.random() * 220, easing: 'ease-out' });
    light.onfinish = light.oncancel = () => dot.remove();
  }
}

document.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch' || event.timeStamp - lastTime < 95 ||
      Math.hypot(event.clientX - lastX, event.clientY - lastY) < 14) return;
  lastTime = event.timeStamp;
  lastX = event.clientX;
  lastY = event.clientY;
  lightSnow(event, 2);
}, { passive: true });

document.addEventListener('pointerdown', event => {
  if (event.button === 0) lightSnow(event, 5);
}, { passive: true });
