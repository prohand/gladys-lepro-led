import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIRED_MAX,
  MIRED_MIN,
  MODE,
  applyProperties,
  brightnessCommand,
  buildBulbColor,
  buildSpecialEffect,
  buildStripScene,
  capabilitiesOf,
  colorCommandFor,
  d4ToKelvin,
  effectCommand,
  initialState,
  kelvinToD4,
  kelvinToMired,
  miredToKelvin,
  parseBulbColor,
  parseSpecialEffect,
  parseStripScene,
  powerCommand,
  rgbToHueSaturation,
  speedCode,
  speedFromCode,
  temperatureCommand,
  toGladysValues,
} from '../src/lepro/protocol.js';

const BULB = capabilitiesOf('B1');
const STRIP = capabilitiesOf('S1-5');
const WHITE_STRIP = capabilitiesOf('S2-5');

test('the series tells the protocol family and the capabilities', () => {
  assert.deepEqual(BULB, { family: 'bulb', colorTemperature: true, effects: false });
  assert.deepEqual(capabilitiesOf('SE1'), BULB, 'the SE1 strip speaks the bulb protocol');
  assert.deepEqual(capabilitiesOf('bc1'), BULB, 'case does not matter');
  assert.deepEqual(STRIP, { family: 'strip', colorTemperature: false, effects: true });
  assert.deepEqual(WHITE_STRIP, { family: 'strip', colorTemperature: true, effects: true });
  assert.equal(capabilitiesOf(undefined).family, 'strip');
});

test('colour temperature conversions cover the 2700-6500 K range', () => {
  assert.equal(kelvinToD4(2700), 0);
  assert.equal(kelvinToD4(6500), 1000);
  assert.equal(kelvinToD4(10000), 1000, 'clamped');
  assert.equal(d4ToKelvin(500), 4600);
  assert.equal(MIRED_MIN, 154);
  assert.equal(MIRED_MAX, 370);
  assert.equal(kelvinToMired(2700), 370);
  assert.equal(miredToKelvin(154), 6500, 'the slider ends reach the light ends');
  assert.equal(miredToKelvin(250), 4000);
  assert.equal(miredToKelvin(1000), 2700, 'clamped to the warmest');
});

test('bulb colour strings match the captures of the official app', () => {
  // Red, green, blue at 100 %: 000003E803E8, 007803E803E8, 00F003E803E8.
  assert.equal(buildBulbColor([255, 0, 0], 100), '000003E803E8');
  assert.equal(buildBulbColor([0, 255, 0], 100), '007803E803E8');
  assert.equal(buildBulbColor([0, 0, 255], 100), '00F003E803E8');
  assert.equal(buildBulbColor([255, 0, 0], 50), '000003E801F4');
  assert.deepEqual(parseBulbColor('007803E801F4'), { rgb: [0, 255, 0], brightness: 50 });
  assert.equal(parseBulbColor('nope'), null);
});

test('hue and saturation are computed from RGB', () => {
  assert.deepEqual(rgbToHueSaturation([255, 0, 255]), { hue: 300, saturation: 1 });
  assert.equal(rgbToHueSaturation([200, 200, 200]).saturation, 0);
});

test('the strip effect speed code round-trips', () => {
  assert.equal(speedCode(0), '1000');
  for (const speed of [1, 25, 50, 75, 100]) {
    assert.match(speedCode(speed), /^0[0-9A-F]{3}$/);
    assert.ok(Math.abs(speedFromCode(speedCode(speed)) - speed) <= 1, `speed ${speed}`);
  }
  assert.equal(speedFromCode('1000'), 0);
});

test('strip scene strings paint the whole strip and round-trip', () => {
  const scene = buildStripScene([255, 128, 0]);
  assert.equal(scene, 'N01:P10001FF8000F2100010019U3V3000640000E1;');
  assert.deepEqual(parseStripScene(scene), { rgb: [255, 128, 0], effect: 'solid' });

  const breath = parseStripScene(buildStripScene([0, 0, 255], 'breath', 80));
  assert.equal(breath.effect, 'breath');
  assert.ok(Math.abs(breath.speed - 80) <= 1);
  for (const effect of ['gradient', 'clockwise', 'counterclockwise', 'circular']) {
    assert.equal(parseStripScene(buildStripScene([1, 2, 3], effect)).effect, effect);
  }
});

test('a multi-colour scene string reports its first colour', () => {
  const scene = 'N01:P1000200FF000000FFF2100020010000FU3V3000640000E1;';
  assert.deepEqual(parseStripScene(scene).rgb, [0, 255, 0]);
  assert.deepEqual(parseStripScene(42), {});
});

test('special effects encode the sensitivity', () => {
  assert.equal(buildSpecialEffect('flash', 100), '2000064630000');
  assert.equal(buildSpecialEffect('wave_2', 0), '2020064000000');
  assert.equal(parseSpecialEffect('2070064320000'), 'laser_3');
  assert.equal(parseSpecialEffect('9999999'), undefined);
});

test('a bulb report in white mode gives brightness and temperature', () => {
  const state = applyProperties(initialState(), { d1: 1, d2: 0, d3: 750, d4: 500 }, BULB);
  assert.equal(state.on, true);
  assert.equal(state.mode, MODE.WHITE);
  assert.equal(state.brightness, 75);
  assert.equal(state.kelvin, 4600);
  const values = toGladysValues(state, BULB);
  assert.deepEqual(values, { power: 1, brightness: 75, temperature: 217 });
});

test('a bulb report in colour mode gives colour and brightness', () => {
  let state = applyProperties(initialState(), { d1: 1, d2: 1, d5: '00F003E80190' }, BULB);
  assert.deepEqual(state.rgb, [0, 0, 255]);
  assert.equal(state.brightness, 40);
  state = applyProperties(state, { d3: 900 }, BULB);
  assert.equal(state.brightness, 90, 'd3 is the brightness in colour mode too');
  assert.equal(toGladysValues(state, BULB).color, 0x0000ff);
});

test('a strip report gives brightness, colour and effect', () => {
  const state = applyProperties(
    initialState(),
    { d1: 0, d2: 2, d52: 300, d50: buildStripScene([255, 0, 0], 'gradient', 50), online: 0 },
    STRIP,
  );
  assert.equal(state.on, false);
  assert.equal(state.brightness, 30);
  assert.deepEqual(state.rgb, [255, 0, 0]);
  assert.equal(state.effect, 'gradient');
  assert.equal(state.online, false);
  assert.deepEqual(toGladysValues(state, STRIP), { power: 0, brightness: 30, color: 0xff0000 });
  assert.equal(applyProperties(state, { d60: '2050064320000' }, STRIP).effect, 'laser_1');
  assert.equal(applyProperties(state, { online: 'true' }, STRIP).online, true);
  assert.deepEqual(applyProperties(state, null, STRIP), state);
});

test('power commands carry what each family needs', () => {
  const state = { ...initialState(), brightness: 60, rgb: [0, 255, 0] };
  assert.deepEqual(powerCommand(state, BULB, false), { d1: 0 });
  assert.deepEqual(powerCommand(state, BULB, true), { d1: 1 }, 'a bulb remembers');
  assert.deepEqual(powerCommand(state, STRIP, true), {
    d1: 1,
    d2: 2,
    d52: 600,
    d50: buildStripScene([0, 255, 0]),
  });
  const white = { ...state, mode: MODE.WHITE, kelvin: 2700 };
  assert.deepEqual(powerCommand(white, WHITE_STRIP, true), { d1: 1, d2: 0, d3: 600, d4: 0 });
});

test('brightness commands follow the current mode', () => {
  const white = { ...initialState(), mode: MODE.WHITE, kelvin: 6500 };
  assert.deepEqual(brightnessCommand(white, BULB, 25), { d1: 1, d2: 0, d3: 250, d4: 1000 });
  const color = { ...initialState(), mode: MODE.COLOR, rgb: [255, 0, 0] };
  assert.deepEqual(brightnessCommand(color, BULB, 50), { d1: 1, d2: 1, d5: '000003E801F4' });
  assert.deepEqual(brightnessCommand(color, BULB, 0), { d1: 0 }, '0 % turns the light off');
  const strip = { ...initialState(), rgb: [0, 0, 255], effect: 'breath', speed: 50 };
  assert.deepEqual(brightnessCommand(strip, STRIP, 70), {
    d1: 1,
    d2: 2,
    d52: 700,
    d50: buildStripScene([0, 0, 255], 'breath', 50),
  });
  const special = { ...initialState(), mode: MODE.SPECIAL, effect: 'flash' };
  assert.deepEqual(brightnessCommand(special, STRIP, 40), {
    d1: 1,
    d2: 3,
    d52: 400,
    d60: buildSpecialEffect('flash'),
  });
});

test('colour commands: bulbs switch to white for a white colour', () => {
  const state = { ...initialState(), brightness: 80, kelvin: 4600 };
  assert.deepEqual(colorCommandFor(state, BULB, 0xff0000), { d1: 1, d2: 1, d5: '000003E80320' });
  assert.deepEqual(colorCommandFor(state, BULB, 0xffffff), { d1: 1, d2: 0, d3: 800, d4: 500 });
  assert.deepEqual(colorCommandFor({ ...state, effect: 'breath' }, STRIP, 0x00ff00), {
    d1: 1,
    d2: 2,
    d52: 800,
    d50: buildStripScene([0, 255, 0]),
  });
});

test('temperature and effect commands are refused by the lights that lack them', () => {
  const state = initialState();
  assert.deepEqual(temperatureCommand(state, BULB, 370), { d1: 1, d2: 0, d3: 1000, d4: 0 });
  assert.deepEqual(temperatureCommand(state, BULB, 154), { d1: 1, d2: 0, d3: 1000, d4: 1000 });
  assert.equal(temperatureCommand(state, STRIP, 370), null);
  assert.equal(effectCommand(state, BULB, 'breath'), null);
  assert.equal(effectCommand(state, STRIP, 'unknown'), null);
  assert.equal(effectCommand(state, STRIP, 'wave_1').d60, buildSpecialEffect('wave_1'));
  assert.equal(effectCommand(state, STRIP, 'circular', 20).d2, MODE.SCENE);
});
