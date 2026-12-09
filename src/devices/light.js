// -----------------------------------------------------------------------------
// Device type: LEPRO LIGHT (bulb or LED strip).
//
// One Gladys device per light of the Lepro account. Its external id is built
// from the `did` the Lepro cloud gives the light, never from its name: Gladys
// keys the device, its history and the scenes on it.
//
// Features: power, brightness (0-100 %), colour (0xRRGGBB) and, for the
// lights with a white channel, the colour temperature in mireds.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import {
  MIRED_MAX,
  MIRED_MIN,
  brightnessCommand,
  colorCommandFor,
  powerCommand,
  temperatureCommand,
  toGladysValues,
} from '../lepro/protocol.js';

export const DEVICE_TYPE = 'light';

// Feature keys: forever, like the external ids built from them.
export const FEATURE = {
  POWER: 'power',
  BRIGHTNESS: 'brightness',
  COLOR: 'color',
  TEMPERATURE: 'temperature',
};

export function lightIds(gladys, did) {
  return gladys.externalIds(DEVICE_TYPE, did);
}

/**
 * The Discovery payload of one light.
 * @param {object} light a device of LeproCloud.devices
 */
export function buildLightDevice(gladys, light) {
  const ids = lightIds(gladys, light.did);
  const feature = (key, name, type, min, max) => ({
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.LIGHT,
    type,
    min,
    max,
    read_only: false,
    has_feedback: true,
    keep_history: key === FEATURE.POWER,
  });
  const features = [
    feature(FEATURE.POWER, 'Power', DEVICE_FEATURE_TYPES.LIGHT.BINARY, 0, 1),
    {
      ...feature(FEATURE.BRIGHTNESS, 'Brightness', DEVICE_FEATURE_TYPES.LIGHT.BRIGHTNESS, 0, 100),
      unit: DEVICE_FEATURE_UNITS.PERCENT,
    },
    feature(FEATURE.COLOR, 'Color', DEVICE_FEATURE_TYPES.LIGHT.COLOR, 0, 0xffffff),
  ];
  if (light.caps.colorTemperature) {
    features.push(
      feature(
        FEATURE.TEMPERATURE,
        'Color temperature',
        DEVICE_FEATURE_TYPES.LIGHT.TEMPERATURE,
        MIRED_MIN,
        MIRED_MAX,
      ),
    );
  }
  const params = [{ name: 'model', value: light.series || 'unknown' }];
  if (light.firmware) {
    params.push({ name: 'firmware', value: String(light.firmware) });
  }
  return { name: light.name, external_id: ids.device, features, params };
}

/** The states of a light, in the publishChangedStates format. */
export function lightStates(gladys, light) {
  const ids = lightIds(gladys, light.did);
  return Object.entries(toGladysValues(light.state, light.caps)).map(([key, state]) => ({
    device_feature_external_id: ids.feature(key),
    state,
  }));
}

/** The feature key of a feature external id of this light, or undefined. */
export function featureKeyOf(gladys, light, featureExternalId) {
  const ids = lightIds(gladys, light.did);
  return Object.values(FEATURE).find((key) => ids.feature(key) === featureExternalId);
}

/**
 * The Lepro command (`d` properties) for a value set from Gladys, or null
 * when the light cannot do it.
 */
export function commandFor(light, featureKey, value) {
  const { state, caps } = light;
  switch (featureKey) {
    case FEATURE.POWER:
      return powerCommand(state, caps, Number(value) === 1);
    case FEATURE.BRIGHTNESS:
      return brightnessCommand(state, caps, value);
    case FEATURE.COLOR:
      return colorCommandFor(state, caps, value);
    case FEATURE.TEMPERATURE:
      return temperatureCommand(state, caps, value);
    default:
      return null;
  }
}
