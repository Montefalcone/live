// The card uses the supplied still only. No live video or network upload.
const byId = id => document.getElementById(id);
const trigger = byId('makeCard');
const dialog = byId('cardDialog');
const preview = byId('cardArt');
const display = preview.getContext('2d');
const canvas = document.createElement('canvas');
canvas.width = preview.width;
canvas.height = preview.height;
const signature = byId('cardSignature');
const notice = byId('cardNotice');
const tools = byId('cardTools');
const save = byId('saveCard');
const share = byId('shareCard');
const photo = new Image();
const ctx = canvas.getContext('2d');
const paper = document.createElement('canvas');
paper.width = canvas.width;
paper.height = canvas.height;
const art = paper.getContext('2d');
const gold = '#ffdb95', ivory = '#fff6e3';
const face = '"Bricolage Grotesque", sans-serif';
const font = (size, weight) => weight + ' ' + size + 'px ' + face;
const ratio = canvas.width / 1080;
const loading = 'Preparazione della cartolina…';
let ready = false, session = 0;

function line(c, x1, y1, x2, y2, color, width = 1.6) {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function star(c, x, y, radius, color = gold) {
  c.save();
  c.translate(x, y);
  c.fillStyle = color;
  c.beginPath();
  for (let i=0; i<8; i++) {
    c.rotate(Math.PI/4);
    c.moveTo(0, i%2 ? -radius : -.52*radius);
    c.lineTo(-radius*.1, 0);
    c.lineTo(radius*.1, 0);
  }
  c.fill();
  c.restore();
}

function lettering(c, text, y, size, weight, color, spacing, maxWidth) {
  c.save();
  c.textAlign = 'center';
  c.font = font(size, weight);
  c.fillStyle = color;
  c.letterSpacing = spacing + 'px';
  c.fillText(text, 540, y, maxWidth);
  c.restore();
}

function winterSky(c) {
  const gradient = c.createRadialGradient(485, 330, 32, 500, 530, 920);
  gradient.addColorStop(0, '#9d2638');
  gradient.addColorStop(.54, '#73132a');
  gradient.addColorStop(1, '#470c21');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 1080, 1350);

  // Deterministic flecks stay in place as the signature changes.
  let seed = 127;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i=0; i<240; i++) {
    const x = rand()*1080, y = rand()*1350;
    if ((y>120 && y<368 && x>76 && x<1004) || (y>980 && y<1220 && x>95 && x<985)) continue;
    c.fillStyle = 'rgba(255,230,182,' + (.18+rand()*.45) + ')';
    c.beginPath();
    c.arc(x, y, .9+rand()*1.7, 0, 2*Math.PI);
    c.fill();
  }

  for (const x of [0,1080]) {
    const dir = x ? -1 : 1;
    for (const [offset, height, size] of [[48,146,16],[114,75,27],[202,32,12]]) {
      const px = x + dir*offset;
      line(c, px, 0, px, height, '#f4c884aa');
      star(c, px, height, size);
    }
  }
  star(c,540,87,46);
  for (const side of [-1,1]) {
    star(c,540+side*64,87,12);
    line(c,540+side*93,87,540+side*190,87,'#eeb977a8');
  }
  lettering(c,'Buon Natale',265,153,490,ivory,-5,940);
  lettering(c,'da Montefalcone di Val Fortore',341,49,390,gold,-.3,925);
}

function landscape(c) {
  // Layered silhouettes along the lower edge leave room for two lines.
  for (const [curve,fill,rim] of [
    ['M0 1144 C180 1178 326 1308 623 1262 S944 1154 1080 1169','#8f263b','#d88d66'],
    ['M0 1245 C323 1164 626 1380 1080 1197','#661229','#eca96d'],
    ['M0 1220 C314 1380 741 1206 1080 1296','#440c21','#d88358']
  ]) {
    const path = new Path2D(curve+' V1360 H0 Z');
    c.fillStyle = fill; c.fill(path);
    c.lineWidth = 2; c.strokeStyle = rim; c.stroke(path);
  }
  for (const side of [0,1]) {
    c.save();
    if (side) { c.translate(1080,0); c.scale(-1,1); }
    for (const [x,y,h] of [[9,1350,188],[52,1350,side ? 267 : 246],[107,1350,169],[149,1350,123],[202,1350,80]]) {
      c.save();
      c.translate(x,y);
      c.scale(h/100,h/100);
      c.fillStyle = '#380c1c';
      c.fillRect(-1.35,-92,2.7,92);
      for (let i=0;i<7;i++) {
        const half=5+i*2.85, top=-100+i*11;
        c.beginPath(); c.moveTo(0,top);
        c.lineTo(-half,top+14+i*2.2); c.lineTo(0,top+12+i*1.6);
        c.lineTo(half,top+14+i*2.2); c.fill();
      }
      c.restore();
    }
    c.restore();
  }
}

function compose() {
  art.setTransform(ratio,0,0,ratio,0,0);
  winterSky(art);
  const height = 1080 * photo.naturalHeight / photo.naturalWidth;
  art.imageSmoothingQuality = 'high';
  art.drawImage(photo,0,408,1080,height);
  for (const y of [408,408+height]) line(art,0,y,1080,y,gold,3);
  landscape(art);
}

function draw() {
  ctx.setTransform(1,0,0,1,0,0);
  ctx.drawImage(paper,0,0);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  const name = signature.value.trim();
  const y = name ? 1058 : 1100;
  lettering(ctx,'PIAZZA MEDAGLIA D’ORO',y,30,500,gold,4,675);
  for (const x of [150,930]) {
    line(ctx,x,y-11,x+(x<540 ? 94 : -94),y-11,'#ebc07aaf');
  }
  if (!name) {
    star(ctx,540,1182,37);
    star(ctx,482,1182,9); star(ctx,598,1182,9);
    return;
  }
  ctx.font = font(68,440);
  const fit = Math.min(68, Math.floor(68*814/ctx.measureText(name).width));
  if (fit >= 40) {
    lettering(ctx,name,1168,fit,440,ivory,0,814);
  } else {
    const words = name.split(/\s+/);
    const letters = Array.from(name);
    let lines = [letters.slice(0, Math.ceil(letters.length/2)).join(''),letters.slice(Math.ceil(letters.length/2)).join('')];
    let best = Infinity;
    for (let i=1;i<words.length;i++) {
      const parts = [words.slice(0,i).join(' '), words.slice(i).join(' ')];
      const width = Math.max(...parts.map(p => ctx.measureText(p).width));
      if (width < best && width < 1480) { best = width; lines = parts; }
    }
    lines.forEach((text,i) => lettering(ctx,text,1130+i*59,50,440,ivory,0,742));
  }
}

// Downsample once at the display resolution for a crisp small preview.
function renderPreview() {
  if (!ready || !dialog.open || tools.hidden) return;
  const w = Math.min(canvas.width, Math.round(preview.clientWidth * window.devicePixelRatio));
  if (!w) return;
  if (preview.width !== w) {
    preview.width = w;
    preview.height = Math.round(w * 1.25);
  }
  display.imageSmoothingQuality = 'high';
  display.drawImage(canvas,0,0,preview.width,preview.height);
}

function message(text) {
  notice.textContent = text;
  notice.hidden = !text;
}

async function openCard() {
  const current = ++session;
  dialog.showModal();
  try {
    if (!ready) {
      if (!photo.src) photo.src = trigger.dataset.still || './assets/images/cartolina-tramonto.webp';
      const [faces] = await Promise.all([document.fonts.load('490 48px "Bricolage Grotesque"'),photo.decode()]);
      if (!dialog.open || session !== current) return;
      if (!faces.length) throw new Error('Font non disponibile');
      compose();
      ready = true;
    }
    draw();
    message('');
    tools.hidden = false;
    renderPreview();
  } catch {
    if (session !== current) return;
    photo.removeAttribute('src');
    message('Cartolina non disponibile. Chiudi e riprova.');
  }
}

// Encode only on demand. Keep the system share invocation inside the user tap.
function jpeg() {
  draw();
  const url = canvas.toDataURL('image/jpeg',.95);
  if (!url.startsWith('data:image/jpeg;base64,')) throw new Error('JPEG non disponibile');
  return url;
}

async function sharePhoto() {
  const current = session;
  const fallback = 'Questo browser non può condividere la foto direttamente. Premi Salva e condividi il file dal dispositivo.';
  message('');
  if (!navigator.share || !navigator.canShare || typeof File === 'undefined') {
    message(fallback);
    return;
  }
  try {
    const data = atob(jpeg().split(',')[1]);
    const bytes = new Uint8Array(data.length);
    for (let i=0;i<data.length;i++) bytes[i] = data.charCodeAt(i);
    const file = new File([bytes],save.download,{type:'image/jpeg'});
    const payload = { files:[file] };
    if (!navigator.canShare(payload)) { message(fallback); return; }
    share.disabled = true;
    await navigator.share(payload);
  } catch (error) {
    if (session === current && error.name !== 'AbortError') {
      message('Condivisione non riuscita. Riprova oppure premi Salva e condividi il file dal dispositivo.');
    }
  } finally {
    if (session === current) share.disabled = false;
  }
}

if (ctx && art && display && dialog.showModal) {
  trigger.hidden = false;
  trigger.addEventListener('click', openCard);
  window.addEventListener('resize', renderPreview);
  signature.addEventListener('input', () => { message(''); draw(); renderPreview(); });
  share.addEventListener('click', sharePhoto);
  save.href = '#';
  save.addEventListener('click', event => {
    try {
      message('');
      save.href = jpeg();
    } catch {
      event.preventDefault();
      message('Salvataggio non riuscito. Riprova in un altro browser.');
    }
  });
  dialog.addEventListener('close', () => {
    ++session;
    save.href = '#';
    share.disabled = false;
    signature.value = '';
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    display.clearRect(0,0,preview.width,preview.height);
    tools.hidden = true;
    message(loading);
  });
}
