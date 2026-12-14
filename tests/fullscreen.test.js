import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mobileDevice, presentation} from '../js/fullscreen.js';
import {enhanceDisclosure} from '../js/interface.js';

test('iPhone, Android and iPad in desktop mode are mobile, desktop Safari is not', () => {
  for (const ua of ['iPhone','Android','iPad']) assert.ok(mobileDevice({userAgent:ua},false));
  assert.ok(mobileDevice({platform:'MacIntel', maxTouchPoints:5},false));
  assert.ok(mobileDevice({userAgentData:{mobile:true}},false));
  assert.ok(mobileDevice({},true));
  assert.equal(mobileDevice({platform:'MacIntel', maxTouchPoints:0},false),false);
  assert.equal(mobileDevice({platform:'Win32',userAgent:'Mozilla/5.0 Windows'},false),false);
});

function rotateSetup(mobile) {
  const view = new EventTarget();
  const wide = new EventTarget();
  wide.matches = false;
  view.matchMedia = query => query.includes('landscape') ? wide : {matches:mobile};
  view.navigator = {};
  const doc = new EventTarget();
  doc.defaultView = view;
  doc.getElementById = doc.querySelector = () => null;
  const summary = new EventTarget();
  summary.setAttribute = () => {};
  const details = {open:true, dataset:{}, ownerDocument:doc, querySelector:()=>summary};
  const controls = enhanceDisclosure(details, { matches:true });
  const rotate = () => {
    wide.matches = !wide.matches;
    wide.dispatchEvent(new Event('change'));
    return details.open;
  };
  return {rotate,controls};
}
test('mobile layout preserves separate disclosure states on rotation and exit', () => {
  const {rotate,controls} = rotateSetup(true);
  assert.equal(rotate(),false);
  assert.equal(rotate(),true);
  controls.setOpen(false);
  assert.equal(rotate(),false);
  controls.setOpen(true);
  assert.equal(rotate(),false);
  assert.equal(rotate(),true);
});
test('desktop resizing does not override the disclosure', () => {
  const {rotate} = rotateSetup(false);
  assert.equal(rotate(),true);
  assert.equal(rotate(),true);
});

test('handsets never reveal the site in landscape, even on native exit or after refusal', () => {
  for (const supported of [true,false]) {
    for (const native of [false,true,false]) {
      const mode = presentation({mobile:true,wide:true,native,supported});
      assert.equal(mode.sideways,true);
      assert.equal(mode.overlay,!native);
      assert.equal(mode.button,supported || native);
      assert.equal(mode.exitNative,false);
    }
  }
});
test('portrait restores the site even when a pending native request succeeds late', () => {
  for (const native of [true,false]) {
    const mode = presentation({mobile:true,wide:false,native,supported:true});
    assert.equal(mode.exitNative,native);
    assert.equal(mode.button,true);
    assert.equal(mode.overlay,false);
  }
});
test('desktop fullscreen stays manual in either orientation', () => {
  for (const wide of [true,false]) for (const manualOverlay of [true,false]) {
    const mode = presentation({mobile:false,wide,native:false,supported:false,manualOverlay});
    assert.equal(mode.button,true);
    assert.equal(mode.overlay,manualOverlay);
    assert.equal(mode.sideways,false);
  }
});

test('single portrait control supports manual fullscreen and fallback', () => {
  for (const supported of [true,false]) {
    const mode = presentation({mobile:true,wide:false,native:supported,supported,
      manualOverlay:!supported,portraitRequest:true});
    assert.equal(mode.button,true);
    assert.equal(mode.exitNative,false);
    assert.equal(mode.overlay,!supported);
  }
});
