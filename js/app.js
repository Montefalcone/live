import { playbackPresentation } from './interface.js?v=2.58';
import { CAMERA, SHARE_URL } from './config.js?v=2.30';
import { createPrivacyLayer } from './privacy.js?v=2.47';
import { PRIVACY_CALIBRATION } from './privacy-calibration.js?v=2.45';
import { LivePlayer } from './player.js?v=2.50';

const $ = id => document.getElementById(id);
const video = $('liveVideo');
const viewer = $('player');
let nativeFullscreen = false;
let toastTimer;
let privacy = null;

const messages = {
  idle: ['PRONTO', 'Webcam pronta', 'Avvia la webcam per guardare la diretta.', 'Guarda la diretta'],
  loading: ['COLLEGAMENTO', 'Collegamento alla webcam…', 'Stiamo collegando la webcam.', null],
  playing: ['LIVE', '', '', null],
  buffering: ['ATTENDI', 'La diretta sta riprendendo.', 'La connessione sta recuperando il video.', null],
  paused: ['IN PAUSA', 'Diretta in pausa', '', 'Riprendi la diretta'],
  suspended: ['SOSPESA', 'Riproduzione sospesa', 'La diretta riprende quando torni su questa scheda.', null],
  offline: ['NON DISPONIBILE', 'Webcam non disponibile', 'Il collegamento alla webcam non è disponibile.', 'Riprova ora'],
  gesture: ['PRONTO', 'Webcam pronta', 'Tocca il pulsante per avviare il video.', 'Guarda la diretta'],
  unsupported: ['NON SUPPORTATO', 'Questo browser non riproduce la diretta.', 'Prova con una versione aggiornata di Safari, Chrome, Edge o Firefox.', null],
};

function render(state, details = {}) {
  const [badge, title, text, action] = messages[state] || messages.offline;
  const presentation = playbackPresentation(state, details);
  $('playerStage').dataset.state = state;
  // Decoded HLS frames can show source masks before the cosmetic layer starts.
  // Keep the corrected poster above them until playback is actually advancing.
  $('playerStage').dataset.preview = String(presentation.showPreview);
  $('statusBadge').dataset.state = state;
  $('statusLabel').textContent = badge;
  $('messageTitle').textContent = title;
  $('messageText').textContent = details.reason === 'network'
    ? 'La connessione Internet è assente. La riproduzione riprenderà quando tornerà disponibile.'
    : details.retryIn ? `${text} Nuovo tentativo tra ${details.retryIn} secondi.` : text;
  $('messageText').hidden = !$('messageText').textContent;
  $('mainActionText').textContent = action || 'Riprova';
  const actionHadFocus = document.activeElement === $('mainAction');
  $('mainAction').hidden = !action;
  $('playerMessage').hidden = !presentation.showMessage;
  $('loadingRing').hidden = !presentation.showSpinner;
  const active = ['loading', 'playing', 'buffering', 'suspended', 'offline'].includes(state);
  $('playIcon').setAttribute('href', active ? '#i-pause' : '#i-play');
  $('playButton').setAttribute('aria-label', active ? 'Metti in pausa' : 'Avvia la diretta');
  $('playButton').title = active ? 'Metti in pausa' : 'Avvia la diretta';
  $('liveButton').dataset.live = String(state === 'playing');
  $('playerAnnouncement').textContent = state === 'playing' ? 'Webcam in diretta.' : `${title} ${$('messageText').textContent}`;
  privacy?.setActive(presentation.keepPrivacy);
  if (actionHadFocus && !action) $('playButton').focus({ preventScroll: true });
}

const player = new LivePlayer({ video, url: CAMERA.streamUrl, Hls: window.Hls, onState: render });
// Local, bounded diagnostic snapshot: nothing is uploaded automatically.
window.webcamDiagnostics = () => ({...player.getDiagnostics(), privacy:privacy?.getDiagnostics()??null});
video.controls = false;
video.poster = CAMERA.poster;
$('playerPreview').src = CAMERA.poster;
video.muted = true;
if (CAMERA.privacyAdaptive) {
  try { privacy = createPrivacyLayer({ video, canvas: $('privacyArtwork'), config: PRIVACY_CALIBRATION }); }
  catch { $('privacyArtwork').hidden = true; }
}
$('playerToolbar').hidden = false;
render('idle');

$('mainAction').addEventListener('click', () => player.start());
$('playButton').addEventListener('click', () => player.wanted ? player.pause() : player.start());
$('liveButton').addEventListener('click', () => player.reconnect());
video.addEventListener('loadedmetadata', () => {
  if (video.videoHeight) $('qualityLabel').textContent = `${video.videoHeight}p · Originale`;
});

function visiblePlayback() {
  return nativeFullscreen || document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture';
}
function syncVisibility() { player.setHidden(document.hidden && !visiblePlayback()); }
document.addEventListener('visibilitychange', syncVisibility);
video.addEventListener('enterpictureinpicture', syncVisibility);
video.addEventListener('leavepictureinpicture', syncVisibility);
video.addEventListener('webkitpresentationmodechanged', syncVisibility);
window.addEventListener('online', () => player.setOnline(true));
window.addEventListener('offline', () => player.setOnline(false));
window.addEventListener('pagehide', () => player.setHidden(true));
window.addEventListener('pageshow', syncVisibility);

video.addEventListener('webkitbeginfullscreen', () => { nativeFullscreen = true; syncVisibility(); });
video.addEventListener('webkitendfullscreen', () => { nativeFullscreen = false; video.controls = false; syncVisibility(); });

function showToast(text) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}
$('shareButton').addEventListener('click', async () => {
  if (navigator.share) {
    try { await navigator.share({ title: 'Webcam Montefalcone di Val Fortore', url: SHARE_URL }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(SHARE_URL);
    showToast('Link della webcam copiato.');
  } catch {
    $('shareUrl').value = SHARE_URL;
    $('shareDialog').showModal();
    $('shareUrl').focus();
    $('shareUrl').select();
  }
});

const timeFormatter = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
const dateFormatter = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', weekday: 'short', day: 'numeric', month: 'long' });
function updateClock() {
  const now = new Date();
  $('localClock').textContent = timeFormatter.format(now);
  $('localClock').dateTime = now.toISOString();
  $('localDate').textContent = dateFormatter.format(now);
}
updateClock();
setInterval(updateClock, 15000);
player.setOnline(navigator.onLine !== false);
syncVisibility();
// Respect explicit browser data-saving requests. Otherwise try muted autoplay.
if (!navigator.connection?.saveData) player.start();
