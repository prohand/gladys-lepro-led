// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys from the manifest `config_schema`, fetched
// with `gladys.getConfig()` and pushed again through `onConfigUpdated`. This
// module provides the defaults and normalizes the received object, so the
// rest of the code never deals with `undefined` or with numbers typed as
// strings.
// -----------------------------------------------------------------------------

import { REGIONS } from './lepro/api.js';

// Defaults: they MUST match the `default` values of the manifest config_schema.
export const DEFAULT_CONFIG = {
  account: '',
  password: '',
  // 'auto' asks the Lepro cloud which region the account belongs to.
  region: 'auto',
  mqtt_client_key: '',
  // Seconds between two re-reads of the device list (names, online flags).
  // The light states themselves arrive in real time over MQTT.
  refresh_interval: 300,
};

const REFRESH_MIN = 60;
const REFRESH_MAX = 3600;

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const refresh = Number(raw.refresh_interval ?? DEFAULT_CONFIG.refresh_interval);
  const region = String(raw.region ?? DEFAULT_CONFIG.region);
  return {
    ...DEFAULT_CONFIG,
    account: String(raw.account ?? '').trim(),
    password: String(raw.password ?? ''),
    region: region in REGIONS ? region : 'auto',
    mqtt_client_key: String(raw.mqtt_client_key ?? ''),
    refresh_interval: Number.isFinite(refresh)
      ? Math.min(REFRESH_MAX, Math.max(REFRESH_MIN, refresh))
      : DEFAULT_CONFIG.refresh_interval,
  };
}

/** True when the account fields needed to log in are filled in. */
export function hasCredentials(config) {
  return config.account !== '' && config.password !== '';
}
