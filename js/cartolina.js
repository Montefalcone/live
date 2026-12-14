// Only the fixed, masked Christmas photograph is used. Never sample the video.
const byId = id => document.getElementById(id);
const trigger = byId('makeCard');
const dialog = byId('cardDialog');
const canvas = byId('cardArt');
const ctx = canvas.getContext('2d');
const signature = byId('cardSignature');
const notice = byId('cardNotice');
const save = byId('saveCard');
const photo = new Image();
const gold = '#edca89', ivory = '#fff3da';

function star(x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = gold;
  ctx.beginPath();
  for (let i=0; i<4; i++) {
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(size*.08, -size*.08, size*.78, 0);
    ctx.lineTo(0, 0);
    ctx.rotate(Math.PI/2);
  }
  ctx.fill();
  ctx.restore();
}

function ornament(y) {
  ctx.strokeStyle = '#d9af6988';
  ctx.lineWidth = 2;
  for (const x of [292, 599]) {
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+189,y); ctx.stroke();
  }
  star(540,y,27); star(502,y,8); star(578,y,8);
}

function draw() {
  const gradient = ctx.createLinearGradient(0,0,350,1350);
  gradient.addColorStop(0,'#6a2330');
  gradient.addColorStop(.52,'#421524');
  gradient.addColorStop(1,'#29111f');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,1080,1350);
  ctx.strokeStyle = '#e9c27ca6';
  ctx.lineWidth = 2;
  ctx.strokeRect(34,34,1012,1282);
  for (const x of [34,1046]) for (const y of [34,1316]) star(x,y,17);
  ornament(110);
  ctx.textAlign = 'center';
  ctx.fillStyle = ivory;
  ctx.font = 'italic 140px Georgia, serif';
  ctx.fillText('Buon Natale',540,272,920);
  ctx.font = '500 29px Montserrat, sans-serif';
  ctx.fillStyle = gold;
  ctx.letterSpacing = '3px';
  ctx.fillText('DA MONTEFALCONE DI VAL FORTORE',540,354,925);
  ctx.letterSpacing = '0px';
  // Keep the entire square, omitting the timestamp in the sky.
  const h = Math.round(photo.naturalHeight * .91);
  const targetH = 932 * h / photo.naturalWidth;
  ctx.drawImage(photo,0,photo.naturalHeight-h,photo.naturalWidth,h,74,428,932,targetH);
  ctx.strokeStyle = '#e9c27caa';
  ctx.strokeRect(65,419,950,targetH+18);
  ctx.font = 'italic 42px Georgia, serif';
  ctx.fillText('Piazza Medaglia d’Oro',540,992);
  const name = signature.value.trim();
  ornament(name ? 1070 : 1100);
  if (name) {
    ctx.fillStyle = ivory;
    ctx.font = 'italic 72px Georgia, serif';
    const size = Math.min(72, Math.floor(72*895 / ctx.measureText(name).width));
    ctx.font = 'italic '+size+'px Georgia, serif';
    ctx.fillText(name,540,1210,900);
  } else {
    ctx.font = '500 24px Montserrat, sans-serif';
    ctx.letterSpacing = '5px';
    ctx.fillText('FORTORE  ·  CAMPANIA',540,1220);
    ctx.letterSpacing = '0px';
  }
}

async function openCard() {
  dialog.showModal();
  try {
    if (!photo.src) photo.src = trigger.dataset.still
      ? byId(trigger.dataset.still).src
      : './assets/images/cartolina-piazza.webp';
    await Promise.all([photo.decode(), document.fonts.load('500 29px Montserrat')]);
    if (!dialog.open) return;
    draw();
    notice.hidden = true;
    byId('cardTools').hidden = false;
  } catch {
    photo.removeAttribute('src');
    notice.hidden = false;
    notice.textContent = 'Foto non disponibile. Riapri la cartolina per riprovare.';
  }
}

if (ctx && dialog.showModal) {
  trigger.hidden = false;
  trigger.addEventListener('click', openCard);
  signature.addEventListener('input', draw);
  save.href = '#';
  save.addEventListener('click', event => {
    try {
      draw();
      save.href = canvas.toDataURL('image/jpeg',.95);
    } catch {
      event.preventDefault();
      notice.hidden = false;
      notice.textContent = 'Non è stato possibile salvare la cartolina in questo browser.';
    }
  });
  dialog.addEventListener('close', () => {
    save.href = '#';
    signature.value = '';
    byId('cardTools').hidden = true;
    notice.hidden = false;
    notice.textContent = 'Preparazione della cartolina…';
  });
}
