// -----------------------------------------------------------------------------
// Device registry.
//
// Lepro accounts hold one kind of device for Gladys: lights (bulbs and LED
// strips, see light.js), listed dynamically from the Lepro cloud. These
// helpers turn the cloud session into SDK payloads and route a Gladys device
// back to its Lepro light.
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { TEXTS } from '../i18n.js';
import { buildLightDevice, lightIds, lightStates } from './light.js';

// Scene triggers the lights fire (checked against the manifest by the tests).
export const LIGHT_OFFLINE_TRIGGER = 'light_offline';
export const LIGHT_ONLINE_TRIGGER = 'light_online';
export const SCENE_TRIGGER_KEYS = [LIGHT_OFFLINE_TRIGGER, LIGHT_ONLINE_TRIGGER];

/** The Discovery payload: one device per light of the account. */
export function buildDiscoveredDevices(gladys, cloud) {
  return [...cloud.devices.values()].map((light) => buildLightDevice(gladys, light));
}

/** The states of every light, in the publishChangedStates format. */
export function buildAllStates(gladys, cloud) {
  return [...cloud.devices.values()].flatMap((light) => lightStates(gladys, light));
}

/** The Lepro light behind a Gladys device external id, or undefined. */
export function findLight(gladys, cloud, deviceExternalId) {
  return [...cloud.devices.values()].find(
    (light) => lightIds(gladys, light.did).device === deviceExternalId,
  );
}

/**
 * The transport badge of every light. The lights only talk through the Lepro
 * cloud: `unreachable` when the cloud says the light is offline or when the
 * broker connection is down, `cloud` flagged degraded when the lights are
 * listed but cannot be driven (no MQTT client key). An entry without
 * `degraded` clears a previous degraded state.
 */
export function buildTransportEntries(gladys, cloud) {
  return [...cloud.devices.values()].map((light) => {
    const external_id = lightIds(gladys, light.did).device;
    if (cloud.missingKey) {
      return {
        external_id,
        transport: DEVICE_TRANSPORTS.CLOUD,
        degraded: true,
        message: TEXTS.missingKey,
      };
    }
    const reachable = light.state.online && cloud.mqttConnected;
    return {
      external_id,
      transport: reachable ? DEVICE_TRANSPORTS.CLOUD : DEVICE_TRANSPORTS.UNREACHABLE,
    };
  });
}
