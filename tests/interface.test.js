import { playbackPresentation } from '../js/interface.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enhanceDisclosure, limitPageZoom, preventPictureInPicture } from '../js/interface.js';

function disclosureSetup({open = false, reduced = false, supported = true} = {}) {
  const view = new EventTarget();
  view.getComputedStyle = () => ({opacity:'1'});
  const media = new EventTarget();
  media.matches = reduced;
  const animations = [];
  function box(name) {
    return {
      getBoundingClientRect() {
        const height = details.open ? 220 : 32;
        return {left:0, top: name === 'village' ? 600-height : 0, width:400, height};
      },
      animate: supported ? (frames, options) => {
        const fx = {name, frames, options, pause(){this.paused=true;}, cancel(){this.cancelled=true;}};
        animations.push(fx);
        return fx;
      } : undefined,
    };
  }
  const doc = new EventTarget();
  doc.defaultView = view;
  doc.getElementById = id => id === 'playerSlot' ? box('player') : null;
  doc.querySelector = () => box('intro');
  const summary = new EventTarget();
  summary.setAttribute = (attr,value) => {summary[attr]=value;};
  const copy = box('copy');
  const reveal = box('reveal');
  const details = {
    open, dataset:{}, ownerDocument:doc, parentElement:box('village'),
    querySelector: s => s === 'summary' ? summary : s === '.about-reveal' ? reveal : copy,
  };
  const controls = enhanceDisclosure(details, media);
  const click = () => summary.dispatchEvent(new Event('click', {cancelable:true}));
  return { details, summary, view, media, animations, controls, click };
}
test('initial open and closed states stay in place without replaying on module load', () => {
  for (const open of [true,false]) {
    const {details,summary,animations} = disclosureSetup({open});
    assert.equal(details.open,open);
    assert.equal(animations.length,0);
    assert.equal(summary['aria-expanded'],String(open));
  }
});
test('the original 280 ms reveal and player use only transforms', () => {
  const {details,animations,click} = disclosureSetup();
  click();
  assert.equal(details.open,true);
  assert.ok(animations.some(fx => fx.name === 'player'));
  assert.equal(animations.find(a=>a.name==='copy').frames[0].transform,'translateY(100%)');
  assert.equal(animations.find(a=>a.name==='reveal').frames[0].transform,'translateY(-100%)');
  animations.at(-1).onfinish();
  click();
  assert.equal(details.open,true);
  animations.at(-1).onfinish();
  assert.equal(details.open,false);
  for (const fx of animations) for (const frame of fx.frames) {
    assert.deepEqual(Object.keys(frame),['transform']);
    assert.equal(fx.options.duration,280);
    assert.equal(fx.options.easing,'cubic-bezier(.22, 1, .36, 1)');
  }
});
test('a second tap during closing reverses the reveal and ignores its stale callback', () => {
  const {details,animations,click} = disclosureSetup({open:true});
  click();
  const old = animations.at(-1);
  const finish = old.onfinish;
  click();
  assert.equal(old.cancelled,true);
  finish();
  assert.equal(details.open,true);
  assert.equal(details.dataset.expanded,'true');
});
test('rotation settles without overriding manual closure', () => {
  const {details,view,click} = disclosureSetup({open:true});
  click();
  view.dispatchEvent(new Event('resize'));
  assert.equal(details.open,false);
  view.dispatchEvent(new Event('resize'));
  assert.equal(details.open,false);
});
test('fullscreen interrupts the group transform before changing the video surface', () => {
  const {details,click,animations} = disclosureSetup();
  click();
  details.ownerDocument.dispatchEvent(new Event('fullscreenchange'));
  assert.ok(animations.every(a => a.cancelled));
  assert.equal(details.open,true);
});
test('reduced motion and missing animation API preserve working manual toggles', () => {
  for (const options of [{reduced:true},{supported:false}]) {
    const {details,animations,click} = disclosureSetup(options);
    click();
    assert.equal(details.open,true);
    click();
    assert.equal(details.open,false);
    assert.equal(animations.length,0);
  }
  const {details,media,click} = disclosureSetup();
  click();
  click();
  media.matches=true;
  media.dispatchEvent(new Event('change'));
  assert.equal(details.open,false);
});
test('document cancels zoom gestures but preserves scrolling, single touches and control clicks', () => {
  const root = new EventTarget();
  const outside = new EventTarget();
  limitPageZoom(root);
  function dispatch(target, name, values = {}, cancelable = true) {
    const event = Object.assign(new Event(name, { cancelable }), values);
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  for (const name of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
    assert.equal(dispatch(root, name), true, name);
    assert.equal(dispatch(outside, name), false, 'other documents remains unaffected');
  }
  assert.equal(dispatch(root, 'wheel', { ctrlKey: true }), true);
  assert.equal(dispatch(root, 'wheel', { metaKey: true }), true);
  assert.equal(dispatch(root, 'wheel'), false);
  for (const name of ['touchstart', 'touchmove']) {
    assert.equal(dispatch(root, name, { touches: [{}, {}] }), true);
    assert.equal(dispatch(root, name, { touches: [{}] }), false);
  }
  for (const key of ['+', '-', '=', '−']) {
    assert.equal(dispatch(root,'keydown',{ctrlKey:true,key}),true);
    assert.equal(dispatch(root,'keydown',{metaKey:true,key}),true);
    assert.equal(dispatch(root,'keydown',{key}),false);
  }
  for (const key of ['0','c','v','a','Tab','Escape']) {
    assert.equal(dispatch(root,'keydown',{ctrlKey:true,key}),false);
  }
  assert.equal(dispatch(root,'keydown',{ctrlKey:true,altKey:true,key:'+'}),false);
  assert.equal(dispatch(root,'keydown',{ctrlKey:true,code:'NumpadSubtract'}),true);
  assert.equal(dispatch(root, 'click'), false);
  assert.equal(dispatch(root, 'gesturechange', {}, false), false);
});


function pipSetup() {
  const video = new EventTarget(), doc = new EventTarget(), attributes = new Map();
  video.setAttribute = (name, value) => attributes.set(name, value);
  video.removeAttribute = name => attributes.delete(name);
  return { video, doc, attributes };
}
test('PiP is disabled and standard entry exits once even with duplicate events', async () => {
  const { video, doc, attributes } = pipSetup();
  let resolveExit, exits = 0;
  doc.exitPictureInPicture = () => { exits++; return new Promise(resolve => { resolveExit = resolve; }); };
  const dispose = preventPictureInPicture(video, doc);
  assert.equal(video.disablePictureInPicture, true);
  assert.equal(video.autoPictureInPicture, false);
  assert.ok(attributes.has('disablepictureinpicture'));
  doc.pictureInPictureElement = video;
  video.dispatchEvent(new Event('enterpictureinpicture'));
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(exits, 1);
  doc.pictureInPictureElement = null; resolveExit(); await Promise.resolve();
  dispose(); doc.pictureInPictureElement = video;
  video.dispatchEvent(new Event('enterpictureinpicture'));
  assert.equal(exits, 1);
});
test('Safari PiP returns inline while normal fullscreen is left unchanged', () => {
  const { video, doc } = pipSetup();
  const calls = [];
  video.webkitSetPresentationMode = mode => { calls.push(mode); video.webkitPresentationMode = mode; };
  preventPictureInPicture(video, doc);
  video.webkitPresentationMode = 'fullscreen';
  video.dispatchEvent(new Event('webkitpresentationmodechanged'));
  assert.deepEqual(calls, []);
  video.webkitPresentationMode = 'picture-in-picture';
  video.dispatchEvent(new Event('webkitpresentationmodechanged'));
  assert.deepEqual(calls, ['inline']);
});
test('PiP exit rejection and unavailable APIs do not break playback handling', async () => {
  const { video, doc } = pipSetup();
  preventPictureInPicture(video, doc);
  doc.pictureInPictureElement = video;
  video.dispatchEvent(new Event('enterpictureinpicture'));
  doc.exitPictureInPicture = async () => { throw new Error('NotAllowedError'); };
  video.webkitPresentationMode = 'picture-in-picture';
  video.webkitSetPresentationMode = () => { throw new Error('NotSupportedError'); };
  video.dispatchEvent(new Event('enterpictureinpicture'));
  await Promise.resolve(); await Promise.resolve();
  assert.equal(video.disablePictureInPicture, true);
});


test('brief buffering retains the current protected frame while prolonged buffering shows a warning', () => {
  assert.deepEqual(playbackPresentation('buffering', {phase:'brief'}),
    {showPreview:false,showMessage:false,keepPrivacy:true,showSpinner:false});
  assert.deepEqual(playbackPresentation('buffering', {phase:'extended'}),
    {showPreview:false,showMessage:true,keepPrivacy:true,showSpinner:true});
  for(const state of ['loading','offline','paused']) {
    const p=playbackPresentation(state);
    assert.equal(p.showPreview,true);assert.equal(p.showMessage,true);assert.equal(p.keepPrivacy,false);
  }
  assert.deepEqual(playbackPresentation('playing'),
    {showPreview:false,showMessage:false,keepPrivacy:true,showSpinner:false});
});

test('interrupted closing clears transforms and keeps the requested state',()=>{
  const {click,animations,details,summary}=disclosureSetup({open:true});
  click();
  assert.equal(summary['aria-expanded'],'false');
  assert.equal(details.open,true);
  animations[0].oncancel();
  assert.equal(details.open,false);
  assert.ok(animations.every(a=>a.cancelled));
});
