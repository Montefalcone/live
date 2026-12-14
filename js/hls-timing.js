// The local player may see a target larger than the entire live window after
// an unusually long segment has already rolled out of the MediaMTX playlist.
// Restrict the workaround to ordinary sliding fMP4 media playlists.
export function inspectPlaylist(text) {
  if (typeof text !== 'string' || !text.startsWith('#EXTM3U') ||
      !/^#EXT-X-MAP:/m.test(text) ||
      /^#EXT-X-(?:ENDLIST|PLAYLIST-TYPE|PART|SKIP|SERVER-CONTROL|STREAM-INF|DISCONTINUITY|GAP|I-FRAMES-ONLY)\b/m.test(text)) return null;
  const target = text.match(/^#EXT-X-TARGETDURATION:(\d+)\r?$/m);
  const sequence = text.match(/^#EXT-X-MEDIA-SEQUENCE:(\d+)\r?$/m);
  if (!target || !sequence) return null;
  const durations = [...text.matchAll(/^#EXTINF:([\d.]+),/gm)].map(m => Number(m[1]));
  if (!durations.length || durations.length !== text.match(/^#EXTINF:/gm)?.length ||
      durations.some(d => !Number.isFinite(d) || d <= 0)) return null;
  const seconds = durations.reduce((total,d) => total + d, 0);
  const longest = Math.ceil(Math.max(...durations));
  const declared = Number(target[1]);
  // Never reduce below an observed EXTINF. Reassess on every load. If the
  // window contains an actual long segment, keep its original timing.
  const anomalous = durations.length >= 5 && longest >= 2 && longest <= 4 &&
    declared > seconds && declared >= 3 * longest;
  return { sequence: Number(sequence[1]), segments: durations.length, windowSeconds: +seconds.toFixed(3),
    declared, effective: anomalous ? longest : declared };
}

export function playlistLoader(Base, observe) {
  return class PiazzaPlaylistLoader extends Base {
    load(context, config, callbacks) {
      return super.load(context, config, {
        ...callbacks,
        onSuccess(response, ...args) {
          const timing = inspectPlaylist(response.data);
          if (timing) {
            observe(timing);
            if (timing.effective !== timing.declared) {
              response = { ...response, data: response.data.replace(/^#EXT-X-TARGETDURATION:\d+/m,
                '#EXT-X-TARGETDURATION:' + timing.effective) };
            }
          }
          return callbacks.onSuccess(response, ...args);
        },
      });
    }
  };
}
