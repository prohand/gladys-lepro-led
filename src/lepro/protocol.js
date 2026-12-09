// -----------------------------------------------------------------------------
// Lepro device protocol: pure functions, no I/O.
//
// Lepro lights are driven over the Lepro cloud MQTT broker with JSON frames
// `{ id, t, d: { d1: ..., d2: ... } }` published on `le/<did>/prp/set`. Each
// `dN` key is a property of the light:
//
//   d1   power (1 on, 0 off)
//   d2   mode: 0 white (colour temperature), 1 colour (bulbs), 2 scene/colour
//        string (strips), 3 music/special effect
//   d3   white brightness, 0-1000 (also the brightness in colour mode on bulbs)
//   d4   colour temperature, 0 (2700 K, warm) to 1000 (6500 K, cool)
//   d5   bulb colour, 12 hex digits HHHH SSSS VVVV (hue 0-359, saturation and
//        value 0-1000)
//   d50  strip colour/effect string (see buildStripScene)
//   d52  strip brightness, 0-1000
//   d60  strip special (music) effect
//
// Two families share this vocabulary differently. The "bulb" family (B1, BC1,
// B2, B3, BP1, T1 bulbs and the SE1 strip) sets a colour through d5 and white
// through d3/d4. The "strip" family (S1, S2...) sets a colour through the d50
// scene string and its brightness through d52; the S2 strip also has a real
// white mode (d2 = 0, d3, d4).
//
// Gladys side, a light carries: power (0/1), brightness (0-100 %), colour (an
// integer 0xRRGGBB) and colour temperature in mireds, the convention of the
// other Gladys light integrations.
// -----------------------------------------------------------------------------

export const MODE = { WHITE: 0, COLOR: 1, SCENE: 2, SPECIAL: 3 };

// Colour temperature range of the Lepro white channel.
export const KELVIN_MIN = 2700;
export const KELVIN_MAX = 6500;
export const MIRED_MIN = Math.round(1e6 / KELVIN_MAX); // 154, coolest
export const MIRED_MAX = Math.round(1e6 / KELVIN_MIN); // 370, warmest

// Device scale of d3 / d52 / the value part of d5.
const DEVICE_SCALE = 1000;

// The properties asked for when requesting the full state of a light.
export const STATE_KEYS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd50', 'd52', 'd60', 'online'];

// Strip effects: key -> how the effect is written in the d50 scene string
// (`speed` is the 4-hex speed code) or, for the special ones, the d60 prefix.
// Keys are forever: the `set_effect` scene action stores them.
export const STRIP_EFFECTS = {
  solid: { scene: () => '000640000E1' },
  breath: { scene: (speed) => `000640000E4${speed}0000${speed}1664` },
  gradient: { scene: (speed) => `100640000E3${speed}C2O6${speed}` },
  clockwise: { scene: (speed) => `00164${speed}E1` },
  counterclockwise: { scene: (speed) => `00264${speed}E1` },
  circular: { scene: (speed) => `100640000E1C2O6${speed}` },
  flash: { special: '2000064' },
  wave_1: { special: '2010064' },
  wave_2: { special: '2020064' },
  wave_3: { special: '2030064' },
  wave_4: { special: '2040064' },
  laser_1: { special: '2050064' },
  laser_2: { special: '2060064' },
  laser_3: { special: '2070064' },
  laser_4: { special: '2080064' },
};

const BULB_FAMILY_MODELS = ['BC1', 'BP1', 'SE1', 'B1', 'B2', 'B3', 'T1'];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * What a light can do, from the `series` the Lepro cloud reports for it.
 * @param {string} series e.g. "B1", "S2-5"
 */
export function capabilitiesOf(series = '') {
  const model = String(series).toUpperCase();
  const bulbFamily = BULB_FAMILY_MODELS.some((name) => model.includes(name));
  const whiteStrip = !bulbFamily && model.includes('S2');
  return {
    family: bulbFamily ? 'bulb' : 'strip',
    // A real white channel with a colour temperature.
    colorTemperature: bulbFamily || whiteStrip,
    // The strip effects live in the d50 / d60 strings, unknown to the bulbs.
    effects: !bulbFamily,
  };
}

// --- Conversions -------------------------------------------------------------

export function percentToDevice(percent) {
  return Math.round(clamp(Number(percent), 0, 100) * (DEVICE_SCALE / 100));
}

export function deviceToPercent(value) {
  return Math.round(clamp(Number(value), 0, DEVICE_SCALE) / (DEVICE_SCALE / 100));
}

export function kelvinToD4(kelvin) {
  const k = clamp(Number(kelvin), KELVIN_MIN, KELVIN_MAX);
  return Math.round(((k - KELVIN_MIN) * DEVICE_SCALE) / (KELVIN_MAX - KELVIN_MIN));
}

export function d4ToKelvin(d4) {
  const value = clamp(Number(d4), 0, DEVICE_SCALE);
  return Math.round(KELVIN_MIN + (value * (KELVIN_MAX - KELVIN_MIN)) / DEVICE_SCALE);
}

// The ends of the mired range stand for the ends of the Kelvin range (154
// mired is 6494 K, not quite 6500 K): the slider ends reach the light's ends.
export function miredToKelvin(mired) {
  const value = clamp(Number(mired), MIRED_MIN, MIRED_MAX);
  if (value === MIRED_MIN) return KELVIN_MAX;
  if (value === MIRED_MAX) return KELVIN_MIN;
  return Math.round(1e6 / value);
}

export function kelvinToMired(kelvin) {
  return clamp(Math.round(1e6 / Number(kelvin)), MIRED_MIN, MIRED_MAX);
}

export function intToRgb(color) {
  const value = clamp(Math.round(Number(color)), 0, 0xffffff);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

export function rgbToInt([r, g, b]) {
  return (r << 16) | (g << 8) | b;
}

/** RGB (0-255 each) -> { hue: 0-359, saturation: 0-1 }. */
export function rgbToHueSaturation([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
  }
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;
  return { hue: hue % 360, saturation: max === 0 ? 0 : delta / max };
}

/** Hue (degrees) + saturation (0-1) at full value -> RGB (0-255 each). */
export function hueSaturationToRgb(hue, saturation) {
  const h = (((Number(hue) % 360) + 360) % 360) / 60;
  const s = clamp(Number(saturation), 0, 1);
  const chroma = s;
  const x = chroma * (1 - Math.abs((h % 2) - 1));
  const [r, g, b] =
    h < 1
      ? [chroma, x, 0]
      : h < 2
        ? [x, chroma, 0]
        : h < 3
          ? [0, chroma, x]
          : h < 4
            ? [0, x, chroma]
            : h < 5
              ? [x, 0, chroma]
              : [chroma, 0, x];
  const m = 1 - chroma;
  return [r, g, b].map((channel) => Math.round((channel + m) * 255));
}

// A colour this pale is a white: bulbs render it with their white LEDs.
export function isWhiteLike(rgb) {
  return rgbToHueSaturation(rgb).saturation <= 0.05;
}

const hex = (value, digits) => Math.round(value).toString(16).toUpperCase().padStart(digits, '0');

/** Bulb colour string: hue, full saturation, brightness as the value. */
export function buildBulbColor(rgb, brightnessPercent) {
  const { hue } = rgbToHueSaturation(rgb);
  return `${hex(hue, 4)}${hex(DEVICE_SCALE, 4)}${hex(percentToDevice(brightnessPercent), 4)}`;
}

/** Bulb colour string -> { rgb (at full value), brightness % } or null. */
export function parseBulbColor(d5) {
  if (typeof d5 !== 'string' || !/^[0-9A-Fa-f]{12}/.test(d5)) {
    return null;
  }
  const hue = parseInt(d5.slice(0, 4), 16) % 360;
  const saturation = clamp(parseInt(d5.slice(4, 8), 16) / DEVICE_SCALE, 0, 1);
  const value = parseInt(d5.slice(8, 12), 16);
  return { rgb: hueSaturationToRgb(hue, saturation), brightness: deviceToPercent(value) };
}

/**
 * Speed code of the strip effects: a logarithmic 3-hex value prefixed by 0
 * (faster = smaller), "1000" standing for a still effect.
 * @param {number} speed 0-100
 */
export function speedCode(speed) {
  const value = clamp(Math.round(Number(speed)), 0, 100);
  if (value <= 0) {
    return '1000';
  }
  return `0${hex(-117.41 * Math.log(value + 1) + 597.75, 3)}`;
}

export function speedFromCode(code) {
  if (String(code).toUpperCase() === '1000') {
    return 0;
  }
  const raw = parseInt(String(code).slice(1), 16);
  return clamp(Math.round(Math.exp((raw - 597.75) / -117.41) - 1), 0, 100);
}

/**
 * Strip scene string (d50) painting the whole strip in ONE colour:
 * `N01:P1000<groups><RRGGBB...>F21000<groups><length...>U3V3<effect>;`, the
 * 25 segments of the strip in a single group of length 0x0019.
 */
export function buildStripScene(rgb, effect = 'solid', speed = 50) {
  const color = rgb.map((channel) => hex(clamp(channel, 0, 255), 2)).join('');
  const definition = STRIP_EFFECTS[effect]?.scene ?? STRIP_EFFECTS.solid.scene;
  return `N01:P10001${color}F210001${hex(25, 4)}U3V3${definition(speedCode(speed))};`;
}

/** Strip scene string -> { rgb (first colour), effect, speed } (each may be absent). */
export function parseStripScene(d50) {
  if (typeof d50 !== 'string') {
    return {};
  }
  const result = {};
  const start = d50.indexOf('P1000');
  const end = start === -1 ? -1 : d50.indexOf('F21000', start);
  if (end !== -1) {
    // The group count is written in decimal, of unknown width: the right
    // width is the one leaving exactly 6 hex digits per group.
    const block = d50.slice(start + 5, end);
    for (let width = 1; width <= 3; width += 1) {
      const count = Number(block.slice(0, width));
      if (/^\d+$/.test(block.slice(0, width)) && block.length - width === count * 6 && count) {
        const first = block.slice(width, width + 6);
        result.rgb = [0, 2, 4].map((i) => parseInt(first.slice(i, i + 2), 16));
        break;
      }
    }
  }
  const patterns = [
    ['solid', /000640000E1(?!C2O6)/],
    ['breath', /000640000E4([0-9A-F]{4})0000[0-9A-F]{4}1664/],
    ['gradient', /100640000E3([0-9A-F]{4})C2O6/],
    ['circular', /100640000E1C2O6([0-9A-F]{4})/],
    ['clockwise', /00164([0-9A-F]{4})E1/],
    ['counterclockwise', /00264([0-9A-F]{4})E1/],
  ];
  for (const [effect, pattern] of patterns) {
    const match = d50.match(pattern);
    if (match) {
      result.effect = effect;
      if (match[1]) {
        result.speed = speedFromCode(match[1]);
      }
      break;
    }
  }
  return result;
}

/** Special effect string (d60): prefix + sensitivity (0x00-0x63) + 0000. */
export function buildSpecialEffect(effect, sensitivity = 50) {
  const level = Math.round((clamp(Number(sensitivity), 0, 100) * 0x63) / 100);
  return `${STRIP_EFFECTS[effect].special}${hex(level, 2)}0000`;
}

export function parseSpecialEffect(d60) {
  if (typeof d60 !== 'string') {
    return undefined;
  }
  const prefix = d60.slice(0, 7);
  return Object.keys(STRIP_EFFECTS).find((key) => STRIP_EFFECTS[key].special === prefix);
}

// --- State -------------------------------------------------------------------

const DEFAULT_STATE = {
  on: false,
  mode: MODE.SCENE,
  brightness: 100,
  rgb: [255, 255, 255],
  kelvin: 4000,
  effect: 'solid',
  speed: 50,
  online: true,
};

export function initialState() {
  return { ...DEFAULT_STATE, rgb: [...DEFAULT_STATE.rgb] };
}

function parseOnline(value) {
  if (typeof value === 'string') {
    return value === '1' || value.toLowerCase() === 'true' || value.toLowerCase() === 'online';
  }
  return Boolean(value);
}

/**
 * Merge a property frame (`d` of a report, an answer or a command echo) into
 * the known state of a light. Returns a NEW state.
 * @param {object} previous known state (initialState() for a new light)
 * @param {object} data the `d` object: { d1, d2, ... }
 * @param {{ family: string, colorTemperature: boolean }} caps capabilitiesOf()
 */
export function applyProperties(previous, data, caps) {
  const state = { ...previous };
  if (!data || typeof data !== 'object') {
    return state;
  }
  if ('d1' in data) state.on = Number(data.d1) === 1;
  if ('d2' in data) state.mode = Number(data.d2);
  if ('online' in data) state.online = parseOnline(data.online);

  const bulb = caps.family === 'bulb';
  if (caps.colorTemperature && state.mode === MODE.WHITE && 'd3' in data) {
    state.brightness = deviceToPercent(data.d3);
  } else if (bulb && state.mode === MODE.COLOR && 'd3' in data) {
    state.brightness = deviceToPercent(data.d3);
  } else if ('d52' in data) {
    state.brightness = deviceToPercent(data.d52);
  } else if (bulb && state.mode === MODE.COLOR && 'd5' in data) {
    const color = parseBulbColor(data.d5);
    if (color) state.brightness = color.brightness;
  }

  if (caps.colorTemperature && state.mode === MODE.WHITE && 'd4' in data) {
    state.kelvin = d4ToKelvin(data.d4);
  }
  if (bulb && 'd5' in data) {
    const color = parseBulbColor(data.d5);
    if (color) state.rgb = color.rgb;
  }
  if ('d50' in data) {
    const scene = parseStripScene(data.d50);
    if (scene.rgb) state.rgb = scene.rgb;
    if (scene.effect) state.effect = scene.effect;
    if (scene.speed !== undefined) state.speed = scene.speed;
  }
  if ('d60' in data) {
    const special = parseSpecialEffect(data.d60);
    if (special) state.effect = special;
  }
  return state;
}

/**
 * The Gladys values of a light state, keyed by feature key:
 * { power, brightness, color, temperature } (temperature only when the light
 * has a white channel). In white mode the colour is left out: it is not what
 * the light shows.
 */
export function toGladysValues(state, caps) {
  const values = {
    power: state.on ? 1 : 0,
    brightness: state.brightness,
  };
  if (!(caps.colorTemperature && state.mode === MODE.WHITE)) {
    values.color = rgbToInt(state.rgb);
  }
  if (caps.colorTemperature) {
    values.temperature = kelvinToMired(state.kelvin);
  }
  return values;
}

// --- Commands ----------------------------------------------------------------
//
// Each builder returns the `d` object of the command frame, from the current
// state of the light and the requested change. The light always gets every
// property its mode needs: a bare "on" makes some strips fall back to their
// built-in demo.

function whiteCommand(state, { brightness = state.brightness, kelvin = state.kelvin } = {}) {
  return { d1: 1, d2: MODE.WHITE, d3: percentToDevice(brightness), d4: kelvinToD4(kelvin) };
}

function colorCommand(state, caps, { rgb = state.rgb, brightness = state.brightness } = {}) {
  if (caps.family === 'bulb') {
    return { d1: 1, d2: MODE.COLOR, d5: buildBulbColor(rgb, brightness) };
  }
  const effect = STRIP_EFFECTS[state.effect]?.scene ? state.effect : 'solid';
  return {
    d1: 1,
    d2: MODE.SCENE,
    d52: percentToDevice(brightness),
    d50: buildStripScene(rgb, effect, state.speed),
  };
}

export function powerCommand(state, caps, on) {
  if (!on) {
    return { d1: 0 };
  }
  if (caps.family === 'bulb') {
    // A bulb remembers its last colour or white.
    return { d1: 1 };
  }
  if (caps.colorTemperature && state.mode === MODE.WHITE) {
    return whiteCommand(state);
  }
  return colorCommand(state, caps);
}

export function brightnessCommand(state, caps, percent) {
  const brightness = clamp(Math.round(Number(percent)), 0, 100);
  if (brightness === 0) {
    return { d1: 0 };
  }
  if (caps.colorTemperature && state.mode === MODE.WHITE) {
    return whiteCommand(state, { brightness });
  }
  if (caps.family === 'bulb' && state.mode !== MODE.COLOR) {
    return whiteCommand(state, { brightness });
  }
  if (state.mode === MODE.SPECIAL && STRIP_EFFECTS[state.effect]?.special) {
    return {
      d1: 1,
      d2: MODE.SPECIAL,
      d52: percentToDevice(brightness),
      d60: buildSpecialEffect(state.effect),
    };
  }
  return colorCommand(state, caps, { brightness });
}

export function colorCommandFor(state, caps, color) {
  const rgb = intToRgb(color);
  if (caps.family === 'bulb' && isWhiteLike(rgb)) {
    return whiteCommand(state);
  }
  return colorCommand({ ...state, effect: 'solid' }, caps, { rgb });
}

export function temperatureCommand(state, caps, mired) {
  if (!caps.colorTemperature) {
    return null;
  }
  return whiteCommand(state, { kelvin: miredToKelvin(mired) });
}

export function effectCommand(state, caps, effect, speed = 50) {
  const definition = STRIP_EFFECTS[effect];
  if (!caps.effects || !definition) {
    return null;
  }
  if (definition.special) {
    return {
      d1: 1,
      d2: MODE.SPECIAL,
      d52: percentToDevice(state.brightness),
      d60: buildSpecialEffect(effect),
    };
  }
  return {
    d1: 1,
    d2: MODE.SCENE,
    d52: percentToDevice(state.brightness),
    d50: buildStripScene(state.rgb, effect, speed),
  };
}
