import { playlistLoader } from './hls-timing.js?v=2.50';

const realClock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: id => clearTimeout(id),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: id => clearInterval(id),
};

const BUFFERING_DELAY_MS = 2000;
const BUFFERING_OVERLAY_MS = 6000;

/** Owns one playback session. Every async callback is tied to its generation. */
export class LivePlayer {
  constructor({ video, url, Hls, onState = () => {}, clock = realClock }) {
    this.video = video;
    this.url = url;
    this.Hls = Hls;
    this.onState = onState;
    this.clock = clock;
    this.state = 'idle';
    this.wanted = false;
    this.hidden = false;
    this.online = true;
    this.disposed = false;
    this.generation = 0;
    this.attempts = 0;
    this.hls = null;
    this.retryTimer = null;
    this.watchTimer = null;
    this.cleanups = [];
    this.diagnosticsStartedAt = new Date().toISOString();
    this.diagnostics = [];
    this.transport = null;
    this.playlist = null;
    this.lastSegment = null;
    this.bufferPhase = null;
  }

  _bufferAhead() {
    try {
      for (let i = 0; i < this.video.buffered.length; i++) {
        if (this.video.currentTime >= this.video.buffered.start(i) && this.video.currentTime <= this.video.buffered.end(i)) {
          return Math.round((this.video.buffered.end(i) - this.video.currentTime) * 1000) / 1000;
        }
      }
    } catch { /* Some native players expose no readable ranges during teardown. */ }
    return 0;
  }

  _record(event, details = {}) {
    this.diagnostics.push({ utc: new Date().toISOString(), atMs: Math.round(this.clock.now()), event,
      videoTime: Math.round((this.video.currentTime || 0) * 1000) / 1000,
      bufferAhead: this._bufferAhead(), readyState: this.video.readyState, ...details });
    if (this.diagnostics.length > 80) this.diagnostics.shift();
  }

  getDiagnostics() {
    const quality = this.video.getVideoPlaybackQuality?.();
    return { version: '2.50', transport: this.transport,
      playlist: this.playlist && { ...this.playlist },
      lastSegment: this.lastSegment && { ...this.lastSegment },
      droppedFrames: quality?.droppedVideoFrames ?? null, totalFrames: quality?.totalVideoFrames ?? null,
      startedAt: this.diagnosticsStartedAt, state: this.state,
      online: this.online, bufferAhead: this._bufferAhead(), events: this.diagnostics.map(entry => ({ ...entry })) };
  }

  start() {
    if (this.disposed) return;
    this.wanted = true;
    this.attempts = 0;
    this._open();
  }

  pause() {
    if (this.disposed) return;
    this.wanted = false;
    this._teardown();
    this._state('paused');
  }

  reconnect() { this.start(); }

  setHidden(hidden) {
    if (this.disposed || this.hidden === hidden) return;
    this.hidden = hidden;
    if (!this.wanted) return;
    if (hidden) {
      this._teardown();
      this._state('suspended');
    } else {
      this._open();
    }
  }

  setOnline(online) {
    if (this.disposed || this.online === online) return;
    this.online = online;
    if (!this.wanted) return;
    if (!online) {
      this._teardown();
      this._state('offline', { reason: 'network' });
    } else if (!this.hidden) {
      this.attempts = 0;
      this._open();
    }
  }

  destroy() {
    this.wanted = false;
    this.disposed = true;
    this._teardown();
  }

  _state(state, details = {}) {
    const changed = this.state !== state;
    const phaseChanged = state === 'buffering' && this.bufferPhase !== details.phase;
    this.bufferPhase = state === 'buffering' ? details.phase : null;
    this.state = state;
    if (changed || phaseChanged) this._record('state', { state, ...details });
    if (changed || Object.keys(details).length) this.onState(state, details);
  }

  _teardown() {
    this.generation++;
    this.clock.clearTimeout(this.retryTimer);
    this.clock.clearInterval(this.watchTimer);
    this.retryTimer = this.watchTimer = null;
    for (const remove of this.cleanups) remove();
    this.cleanups = [];
    if (this.hls) {
      const old = this.hls;
      this.hls = null;
      old.destroy();
    }
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
  }

  _listen(event, handler) {
    this.video.addEventListener(event, handler);
    this.cleanups.push(() => this.video.removeEventListener(event, handler));
  }

  _open() {
    this._teardown();
    if (!this.wanted || this.disposed) return;
    if (this.hidden) { this._state('suspended'); return; }
    if (!this.online) { this._state('offline', { reason: 'network' }); return; }
    const token = this.generation;
    const active = () => token === this.generation && this.wanted && !this.disposed;
    this.playlist = this.lastSegment = null;
    this._state('loading');
    const started = this.clock.now();
    let lastProgress = started;
    let lastTime = this.video.currentTime;
    let hasProgress = false;
    let stallStart = 0;
    let stableSince = null;
    let mediaRecoveries = 0;
    const progress = () => {
      if (!active() || this.video.paused || this.video.readyState < 2) return;
      if (Math.abs(this.video.currentTime - lastTime) < 0.04) return;
      lastTime = this.video.currentTime;
      lastProgress = this.clock.now();
      hasProgress = true;
      if (stableSince === null) stableSince = lastProgress;
      // A successful play() promise alone must not reset repeated failures.
      if (lastProgress - stableSince >= 15000) this.attempts = 0;
      if (this.state === 'buffering') this._record('resumed', { stallMs: Math.round(lastProgress - stallStart) });
      this._state('playing');
    };
    const buffer = () => {
      if (!active()) return;
      // Network events can fire between HLS segments while playback continues.
      // Only cover the picture after a sustained lack of video progress.
      progress();
      if (!hasProgress || this.clock.now() - lastProgress < BUFFERING_DELAY_MS) return;
      if (this.state !== 'buffering') stallStart = lastProgress;
      stableSince = null;
      const phase = this.clock.now() - lastProgress < BUFFERING_OVERLAY_MS ? 'brief' : 'extended';
      if (this.state !== 'buffering' || this.bufferPhase !== phase) this._state('buffering', { phase });
    };
    const fail = reason => { if (active()) this._fail(typeof reason === 'string' ? reason : 'media-event'); };
    const play = () => {
      if (!active()) return;
      let result;
      try { result = this.video.play(); } catch (error) { rejected(error); return; }
      if (result?.catch) result.catch(rejected);
    };
    const rejected = error => {
      if (!active() || error?.name === 'AbortError') return;
      if (error?.name === 'NotAllowedError') {
        this.wanted = false;
        this._teardown();
        this._state('gesture');
      } else {
        fail();
      }
    };
    this._listen('timeupdate', progress);
    this._listen('waiting', buffer);
    this._listen('stalled', buffer);
    this._listen('ended', fail);
    this._listen('error', () => {
      if (!active()) return;
      this._record('video-error', { code: this.video.error?.code ?? null });
      fail('media-event');
    });
    // Native video controls (e.g. iOS fullscreen) must respect a user's pause too.
    this._listen('pause', () => { if (active() && hasProgress && !this.video.ended && !this.video.error && this.video.paused) this.pause(); });
    this.watchTimer = this.clock.setInterval(() => {
      if (!active()) return;
      progress();
      const elapsed = this.clock.now() - lastProgress;
      if (!hasProgress && this.clock.now() - started >= 20000) { fail('startup-timeout'); return; }
      if (hasProgress && elapsed >= 12000) { fail('stalled-12s'); return; }
      if (hasProgress && elapsed >= BUFFERING_DELAY_MS) buffer();
    }, 1000);

    try {
      const native = this.video.canPlayType('application/vnd.apple.mpegurl');
      // Keep native playback on Apple devices. Prefer the managed HLS.js
      // pipeline on Chromium where both implementations may be advertised.
      const chromium = /(?:Chrome|Chromium)\//.test(globalThis.navigator?.userAgent || '');
      if (native && !(chromium && this.Hls?.isSupported())) {
        this.transport = 'native';
        this.video.src = this.url;
        this.video.load();
        play();
      } else if (this.Hls?.isSupported()) {
        this.transport = 'hls.js';
        const Hls = this.Hls;
        const Base = Hls.DefaultConfig?.loader;
        const observe = timing => {
          if (!active()) return;
          const previous = this.playlist;
          if (!previous || previous.declared !== timing.declared || previous.effective !== timing.effective) {
            this._record('playlist-timing', timing);
          } else if (timing.sequence < previous.sequence) {
            this._record('playlist-reset', { sequence: timing.sequence });
          }
          this.playlist = { ...timing, repeats: previous?.sequence === timing.sequence ? previous.repeats + 1 : 0 };
        };
        const instance = new Hls({
          ...(Base ? { pLoader: playlistLoader(Base, observe) } : {}),
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 4,
          maxBufferLength: 12,
          maxMaxBufferLength: 24,
          liveSyncDuration: 10,
          liveMaxLatencyDuration: 13,
          capLevelToPlayerSize: true,
        });
        this.hls = instance;
        if (Hls.Events.FRAG_LOADED) instance.on(Hls.Events.FRAG_LOADED, (_event, data) => {
          const frag = data?.frag;
          if (!active() || frag?.type !== 'main' || !Number.isFinite(frag.sn)) return;
          const time = frag.stats?.loading;
          if (!Number.isFinite(time?.start) || !Number.isFinite(time?.end)) return;
          this.lastSegment = { sequence: frag.sn, duration: frag.duration,
            loadMs: Math.round(time.end - time.start),
            firstByteMs: Number.isFinite(time.first) ? Math.round(time.first - time.start) : null };
          if (this.lastSegment.loadMs >= frag.duration * 1000) this._record('slow-segment', this.lastSegment);
        });
        instance.on(Hls.Events.MEDIA_ATTACHED, () => { if (active()) instance.loadSource(this.url); });
        instance.on(Hls.Events.MANIFEST_PARSED, play);
        instance.on(Hls.Events.ERROR, (_event, data) => {
          if (!active() || !data) return;
          const code = value => /^[a-zA-Z0-9_-]{1,80}$/.test(value ?? '') ? value : 'other';
          this._record('hls-error', { fatal: Boolean(data.fatal), type: code(data.type), detail: code(data.details),
            status: Number.isFinite(data.response?.code) ? data.response.code : null });
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 1) {
            mediaRecoveries++;
            buffer();
            try { instance.recoverMediaError(); } catch { fail(); }
          } else fail('hls-fatal');
        });
        instance.attachMedia(this.video);
      } else {
        this.wanted = false;
        this._teardown();
        this._state('unsupported');
      }
    } catch { fail(); }
  }

  _fail(reason = 'playback-error') {
    this._record('reconnect', { reason });
    this._teardown();
    if (!this.wanted || this.disposed) return;
    this.attempts++;
    const delay = [2000, 5000, 10000, 20000, 30000][Math.min(this.attempts - 1, 4)];
    this._state('offline', { retryIn: delay / 1000 });
    const token = this.generation;
    this.retryTimer = this.clock.setTimeout(() => {
      this.retryTimer = null;
      if (token === this.generation && this.wanted && !this.hidden && this.online && !this.disposed) this._open();
    }, delay);
  }
}
