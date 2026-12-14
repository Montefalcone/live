import { playbackPresentation } from '../js/interface.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLandscapeController, enhanceDisclosure, limitPlayerZoom, preventPictureInPicture } from '../js/interface.js';

function orientationSetup(overrides = {}) {
  const state = { full: true, mobile: true, locks: 0, unlocks: 0 };
  const controller = createLandscapeController({
    orientation: {
      lock: async value => { assert.equal(value, 'landscape'); state.locks++; },
      unlock: () => state.unlocks++,
      ...overrides,
    },
    isFullscreen: () => state.full,
    isMobile: () => state.mobile,
  });
  return { state, controller };
}
test('orientation is requested only for a mobile fullscreen session, then released', async () => {
  const { state, controller } = orientationSetup();
  state.mobile = false;
  assert.equal(await controller.enter(), false);
  state.mobile = true;
  state.full = false;
  assert.equal(await controller.enter(), false);
  assert.equal(state.locks, 0);
  state.full = true;
  assert.equal(await controller.enter(), true);
  state.full = false;
  controller.exit();
  controller.exit();
  assert.equal(state.locks, 1);
  assert.equal(state.unlocks, 1);
});
test('unsupported or rejected orientation never rejects the fullscreen flow', async () => {
  assert.equal(await orientationSetup({ lock: undefined }).controller.enter(), false);
  assert.equal(await orientationSetup({ lock: () => { throw new Error('NotAllowedError'); } }).controller.enter(), false);
  assert.equal(await orientationSetup({ lock: () => Promise.reject(new Error('NotSupportedError')) }).controller.enter(), false);
});
test('exiting fullscreen during a pending orientation request prevents a lingering lock', async () => {
  let resolve;
  const { state, controller } = orientationSetup({ lock: () => new Promise(done => { resolve = done; }) });
  const pending = controller.enter();
  assert.equal(await controller.enter(), false);
  state.full = false;
  controller.exit();
  const unlocksBeforeResolution = state.unlocks;
  resolve();
  assert.equal(await pending, false);
  assert.equal(state.unlocks, unlocksBeforeResolution + 1);
});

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
  const details = {
    open, dataset:{}, ownerDocument:doc, parentElement:box('village'),
    querySelector: s => s === 'summary' ? summary : copy,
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
test('disclosure uses only transforms and opacity and moves the whole player', () => {
  const {details,animations,click} = disclosureSetup();
  click();
  assert.equal(details.open,true);
  assert.ok(animations.some(fx => fx.name === 'player'));
  animations.forEach(fx => fx.onfinish());
  click();
  assert.equal(details.open,true);
  animations.at(-1).onfinish();
  assert.equal(details.open,false);
  for (const fx of animations) for (const frame of fx.frames) {
    assert.ok(Object.keys(frame).every(k => k === 'opacity' || k === 'transform'));
  }
});
test('a second tap during closing cancels the fade and ignores its stale callback', () => {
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
test('player cancels local zoom gestures but preserves scrolling, single touches and control clicks', () => {
  const viewer = new EventTarget();
  const outside = new EventTarget();
  limitPlayerZoom(viewer);
  function dispatch(target, name, values = {}, cancelable = true) {
    const event = Object.assign(new Event(name, { cancelable }), values);
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  for (const name of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
    assert.equal(dispatch(viewer, name), true, name);
    assert.equal(dispatch(outside, name), false, 'outside the player remains unaffected');
  }
  assert.equal(dispatch(viewer, 'wheel', { ctrlKey: true }), true);
  assert.equal(dispatch(viewer, 'wheel', { metaKey: true }), true);
  assert.equal(dispatch(viewer, 'wheel'), false);
  for (const name of ['touchstart', 'touchmove']) {
    assert.equal(dispatch(viewer, name, { touches: [{}, {}] }), true);
    assert.equal(dispatch(viewer, name, { touches: [{}] }), false);
  }
  assert.equal(dispatch(viewer, 'click'), false);
  assert.equal(dispatch(viewer, 'gesturechange', {}, false), false);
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
