import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectPlaylist, playlistLoader } from '../js/hls-timing.js';

function media(target=21, durations=[2,2,2,2,2,2,2]) {
  return ['#EXTM3U','#EXT-X-VERSION:10','#EXT-X-TARGETDURATION:'+target,'#EXT-X-MEDIA-SEQUENCE:431',
    '#EXT-X-MAP:URI="init.mp4?session=redacted"', ...durations.flatMap((d,i)=>['#EXTINF:'+d+',','seg'+i+'.mp4?session=redacted']),''].join('\n');
}
test('7 x 2s live window with a stale 21s declaration uses 2s locally',()=>{
  assert.deepEqual(inspectPlaylist(media()),{declared:21,effective:2,windowSeconds:14,segments:7,sequence:431});
  assert.equal(inspectPlaylist(media(21,[2,3,2,2,2,2,2])).effective,3);
  assert.equal(inspectPlaylist(media(21,[2,2.1,2,2,2,2,2])).effective,3);
});
test('leave normal, short and genuinely long windows alone',()=>{
  for (const text of [media(2),media(4),media(21,[2,2,2,21,2,2,2]),media(21,[2,2,2]),media(21,[3,3,3,3,3,3,3])]){
    const p=inspectPlaylist(text); assert.equal(p.declared,p.effective);
  }
});
test('no change for master, ended, low-latency, discontinuous or malformed playlists',()=>{
  for (const text of [null, '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000\nv.m3u8',media()+'#EXT-X-ENDLIST',
      media()+'#EXT-X-PART:DURATION=0.1',media()+'#EXT-X-DISCONTINUITY',media().replace('EXTINF:2','EXTINF:-1')]){
    assert.equal(inspectPlaylist(text),null);
  }
});
test('only TARGETDURATION is replaced and original loader metadata is passed through intact',()=>{
  const text=media().replaceAll('\n','\r\n'), origin={data:text,url:'test'};
  const stats={},context={},config={};
  class Base {load(c,o,callbacks){assert.equal(o,config);return callbacks.onSuccess(origin,stats,c);}}
  const L=playlistLoader(Base,info=>assert.equal(info.effective,2));
  assert.equal(new L().load(context,config,{onSuccess(r,s,c){
    assert.equal(s,stats);assert.equal(c,context);assert.equal(r.url,origin.url);
    assert.equal(r.data,text.replace('TARGETDURATION:21','TARGETDURATION:2'));return 42;
  }}),42);
  assert.equal(origin.data,text);
});
