// -----------------------------------------------------------------------------
// The integration service: ties the Lepro cloud session (src/lepro/cloud.js)
// to Gladys through the SDK.
//
//   cloud -> Gladys : device list (Discovery), real-time states, transport
//                     badges, online/offline scene triggers, widget nudges;
//   Gladys -> cloud : commands of the light features, scene actions, widget
//                     buttons, the "test connection" action.
//
// index.js only registers the SDK handlers and calls this service, which the
// tests drive with the SDK fake Gladys and a fake cloud.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { DEFAULT_CONFIG, hasCredentials, normalizeConfig } from './config.js';
import {
  LIGHT_OFFLINE_TRIGGER,
  LIGHT_ONLINE_TRIGGER,
  buildAllStates,
  buildDiscoveredDevices,
  buildTransportEntries,
  findLight,
} from './devices/index.js';
import { commandFor, featureKeyOf, lightIds, lightStates } from './devices/light.js';
import { TEXTS } from './i18n.js';
import { LeproCloud } from './lepro/cloud.js';
import { effectCommand } from './lepro/protocol.js';
import { WIDGET_KEYS } from './widgets.js';

const logger = createLogger({ name: 'service' });

// A stable value is re-sent this often, so it stays recently dated in Gladys.
const STATE_HEARTBEAT_MS = 30 * 60 * 1000;

export class LeproService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {{ cloud?: LeproCloud }} [options]
   */
  constructor(gladys, { cloud = new LeproCloud() } = {}) {
    this.gladys = gladys;
    this.cloud = cloud;
    this.config = normalizeConfig(DEFAULT_CONFIG);
    this.started = false;
    this.lastError = null;
    this.timer = null;

    cloud.on('devices', () => this.safely('publish devices', () => this.publishDevices()));
    cloud.on('state', (did, state, previous) =>
      this.safely('publish states', () => this.onState(did, state, previous)),
    );
    cloud.on('online', (did, online) =>
      this.safely('online change', () => this.onOnline(did, online)),
    );
    cloud.on('mqtt', () =>
      this.safely('broker change', async () => {
        await this.publishTransports();
        await this.publishStatus();
        this.refreshWidgets();
      }),
    );
  }

  // Cloud events arrive outside any handler: a failure (Gladys briefly
  // unreachable...) is logged, never thrown into the event emitter.
  async safely(what, task) {
    try {
      await task();
    } catch (err) {
      logger.warn(`${what} failed: ${err.message}`);
    }
  }

  /**
   * (Re)start with a configuration: log in, list the lights, connect the
   * broker, publish everything. Never rejects: the outcome is shown as the
   * connection status, and a failed start is retried at the refresh interval.
   */
  async start(rawConfig) {
    this.stop();
    this.config = normalizeConfig(rawConfig);
    if (!hasCredentials(this.config)) {
      this.lastError = TEXTS.missingCredentials;
      await this.publishStatus();
      return false;
    }
    try {
      await this.cloud.start(this.config);
      this.started = true;
      this.lastError = null;
    } catch (err) {
      logger.error(`Lepro cloud connection failed: ${err.message}`);
      this.lastError = err.auth ? TEXTS.loginRefused : TEXTS.cloudUnreachable;
      await this.publishStatus();
      this.schedule(() => this.start(this.config));
      return false;
    }
    await this.publishDevices();
    await this.gladys.publishChangedStates(buildAllStates(this.gladys, this.cloud), {
      heartbeat: STATE_HEARTBEAT_MS,
    });
    await this.publishTransports();
    await this.publishStatus();
    this.refreshWidgets();
    this.schedule(() => this.refresh());
    return true;
  }

  /**
   * After a reconnection to Gladys: keep a running session when the
   * configuration did not change (the Lepro cloud throttles logins), only
   * publish everything again; start otherwise.
   */
  async resync(rawConfig) {
    const config = normalizeConfig(rawConfig);
    if (!this.started || JSON.stringify(config) !== JSON.stringify(this.config)) {
      return this.start(rawConfig);
    }
    // Gladys may have lost what was published while it was away.
    this.gladys.forgetPublishedStates();
    await this.publishDevices();
    await this.gladys.publishChangedStates(buildAllStates(this.gladys, this.cloud), {
      heartbeat: STATE_HEARTBEAT_MS,
    });
    await this.publishTransports();
    await this.publishStatus();
    this.refreshWidgets();
    return true;
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    this.started = false;
    this.cloud.stop();
  }

  // One timer for both the periodic refresh and the retry of a failed start.
  schedule(task) {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      await this.safely('scheduled refresh', task);
      if (this.started) this.schedule(() => this.refresh());
    }, this.config.refresh_interval * 1000);
  }

  /** Re-read the light list and ask every light for its state. */
  async refresh() {
    if (!this.started) {
      throw new Error('The Lepro cloud is not connected');
    }
    const lights = await this.cloud.refreshDevices();
    this.cloud.requestAllStates();
    await this.publishTransports();
    return {
      light_count: lights.length,
      online_count: lights.filter((light) => light.state.online).length,
    };
  }

  async publishDevices() {
    await this.gladys.publishDiscoveredDevices(buildDiscoveredDevices(this.gladys, this.cloud));
  }

  async publishTransports() {
    const entries = buildTransportEntries(this.gladys, this.cloud);
    if (entries.length > 0) {
      await this.gladys.publishTransports(entries);
    }
  }

  async publishStatus() {
    if (!this.started) {
      await this.gladys.setConnectionStatus(false, this.lastError ?? TEXTS.cloudUnreachable);
    } else if (this.cloud.missingKey) {
      await this.gladys.setConnectionStatus(false, TEXTS.missingKey);
    } else if (!this.cloud.mqttConnected) {
      await this.gladys.setConnectionStatus(false, TEXTS.brokerDown);
    } else {
      await this.gladys.setConnectionStatus(true);
    }
  }

  refreshWidgets() {
    for (const key of WIDGET_KEYS) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  async onState(did, state, previous) {
    const light = this.cloud.devices.get(did);
    if (!light) return;
    await this.gladys.publishChangedStates(lightStates(this.gladys, light), {
      heartbeat: STATE_HEARTBEAT_MS,
    });
    if (previous.on !== state.on || previous.brightness !== state.brightness) {
      this.refreshWidgets();
    }
  }

  // One event per TRANSITION: the first state known for a light is not one.
  async onOnline(did, online) {
    const light = this.cloud.devices.get(did);
    if (!light) return;
    await this.publishTransports();
    this.refreshWidgets();
    await this.gladys.publishSceneEvent(online ? LIGHT_ONLINE_TRIGGER : LIGHT_OFFLINE_TRIGGER, {
      device: lightIds(this.gladys, did).device,
      device_name: light.name,
    });
  }

  /** onSetValue: a light feature changed from Gladys. Throws to fail the ack. */
  async setValue(device, feature, value) {
    const light = findLight(this.gladys, this.cloud, device.external_id);
    if (!light) {
      throw new Error(`Unknown Lepro light ${device.external_id}`);
    }
    const key = featureKeyOf(this.gladys, light, feature.external_id);
    const command = key && commandFor(light, key, value);
    if (!command) {
      throw new Error(`${light.name} cannot set ${feature.external_id}`);
    }
    logger.info(`${light.name}: ${key} = ${value}`);
    this.cloud.sendCommand(light.did, command);
  }

  /** Apply a strip effect. Resolves false when the light has no such effect. */
  setEffect(deviceExternalId, effect, speed) {
    const light = findLight(this.gladys, this.cloud, deviceExternalId);
    if (!light) {
      throw new Error(`Unknown Lepro light ${deviceExternalId}`);
    }
    const command = effectCommand(light.state, light.caps, effect, speed);
    if (!command) {
      return false;
    }
    this.cloud.sendCommand(light.did, command);
    return true;
  }

  /** Turn every reachable light on or off. Resolves how many were sent. */
  setAll(on) {
    let count = 0;
    for (const light of this.cloud.devices.values()) {
      if (!light.state.online) continue;
      this.cloud.sendCommand(light.did, commandFor(light, 'power', on ? 1 : 0));
      count += 1;
    }
    return count;
  }

  lights() {
    return [...this.cloud.devices.values()];
  }
}
