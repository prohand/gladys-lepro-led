// -----------------------------------------------------------------------------
// Lepro cloud session: REST login + device list, then the MQTT broker for the
// real-time state and the commands.
//
// Events:
//   'devices' ()                      the device list changed
//   'state'   (did, state, previous)  the state of a light changed
//   'online'  (did, online)           a light went online / offline
//   'mqtt'    (connected)             the broker connection changed
//
// Nothing here knows about Gladys: src/service.js maps these events to the
// SDK.
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import { createHash, randomInt } from 'node:crypto';
import { createLogger } from '@gladysassistant/integration-sdk';
import { LeproApi, LeproApiError } from './api.js';
import { MqttClient } from './mqtt.js';
import { STATE_KEYS, applyProperties, capabilitiesOf, initialState } from './protocol.js';

const logger = createLogger({ name: 'lepro-cloud' });

/**
 * Rebuild a PEM private key pasted in a single-line form field: the input
 * loses the line breaks, TLS needs them.
 */
export function normalizePem(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return null;
  }
  const match = text.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!match) {
    return null;
  }
  const body = match[2].replace(/\s+/g, '');
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${match[1]}-----\n${lines.join('\n')}\n-----END ${match[1]}-----\n`;
}

export const topics = {
  set: (did) => `le/${did}/prp/set`,
  get: (did) => `le/${did}/prp/get`,
  device: (did) => `le/${did}/prp/#`,
  app: (suffix) => `le/${suffix}/act/app/exe`,
};

// Online flag of the device list, whatever its spelling.
function onlineFromList(device) {
  const value = device.online ?? device.onlineStatus ?? device.isOnline;
  if (value === undefined || value === null) {
    return undefined;
  }
  return value === true || Number(value) === 1;
}

export class LeproCloud extends EventEmitter {
  /**
   * @param {object} [options]
   * @param {LeproApi} [options.api]
   * @param {(options: object) => MqttClient} [options.createMqtt]
   */
  constructor({ api = new LeproApi(), createMqtt = (options) => new MqttClient(options) } = {}) {
    super();
    this.api = api;
    this.createMqtt = createMqtt;
    this.devices = new Map();
    this.mqtt = null;
    this.mqttConnected = false;
    this.missingKey = false;
    this.lastConfig = null;
  }

  /**
   * Log in, list the devices and connect to the broker. Rejects with a
   * LeproApiError when the cloud refuses or cannot be reached; a missing MQTT
   * key is NOT an error: the devices are listed, `missingKey` says why they
   * cannot be driven.
   */
  async start(config) {
    this.stop();
    this.lastConfig = config;
    await this.api.login(config);
    const profile = await this.api.getProfile();
    await this.refreshDevices();
    await this.connectBroker(profile.mqtt, config);
  }

  stop() {
    this.mqtt?.removeAllListeners();
    this.mqtt?.stop();
    this.mqtt = null;
    this.mqttConnected = false;
  }

  async connectBroker(mqttInfo, config) {
    let key = normalizePem(config.mqtt_client_key);
    if (mqttInfo.key) {
      key = normalizePem(await this.api.download(mqttInfo.key)) ?? key;
    }
    if (!key) {
      this.missingKey = true;
      logger.warn('No MQTT client key: the lights are listed but cannot be driven');
      return;
    }
    this.missingKey = false;
    const [ca, cert] = await Promise.all([
      this.api.download(mqttInfo.root),
      this.api.download(mqttInfo.cert),
    ]);
    const suffix = createHash('sha256')
      .update(`gladys:${config.account}`)
      .digest('hex')
      .slice(0, 32);
    const mqtt = this.createMqtt({
      host: mqttInfo.host,
      port: Number(mqttInfo.port),
      clientId: `lepro-app-${suffix}`,
      tls: { ca, cert, key },
    });
    this.mqtt = mqtt;
    mqtt.subscribe(topics.app(suffix));
    for (const did of this.devices.keys()) {
      mqtt.subscribe(topics.device(did));
    }
    mqtt.on('message', (topic, payload) => this.handleMessage(topic, payload));
    mqtt.on('error', (err) => logger.warn(`MQTT: ${err.message}`));
    mqtt.on('connect', () => {
      this.mqttConnected = true;
      logger.info('Connected to the Lepro MQTT broker');
      this.emit('mqtt', true);
      this.requestAllStates();
    });
    mqtt.on('close', () => {
      this.mqttConnected = false;
      logger.warn('Lepro MQTT broker connection lost, reconnecting');
      this.emit('mqtt', false);
    });
    mqtt.start();
  }

  /** Re-read the device list (names, online flags, new lights). */
  async refreshDevices() {
    let list;
    try {
      list = await this.api.getDevices();
    } catch (err) {
      // A refused token (HTTP 401 or an API error code): log in again once.
      // An unreachable cloud is not worth a login.
      const refused = err instanceof LeproApiError && (err.auth || err.code !== undefined);
      if (!refused || !this.lastConfig) throw err;
      await this.api.login(this.lastConfig);
      list = await this.api.getDevices();
    }
    let changed = false;
    const seen = new Set();
    for (const raw of list) {
      const did = String(raw.did);
      seen.add(did);
      const known = this.devices.get(did);
      const caps = capabilitiesOf(raw.series);
      const listed = {
        did,
        name: raw.name || `Lepro ${raw.series ?? did}`,
        series: raw.series ?? '',
        firmware: raw.fwVersion ?? null,
        caps,
      };
      if (!known) {
        // The list also carries the last known properties: a first state.
        let state = applyProperties(initialState(), { d1: raw.switch ?? raw.d1, ...raw }, caps);
        const online = onlineFromList(raw);
        if (online !== undefined) state = { ...state, online };
        this.devices.set(did, { ...listed, state });
        this.mqtt?.subscribe(topics.device(did));
        changed = true;
        continue;
      }
      if (known.name !== listed.name || known.series !== listed.series) {
        changed = true;
      }
      Object.assign(known, listed);
      const online = onlineFromList(raw);
      if (online !== undefined) {
        this.updateState(did, { online });
      }
    }
    for (const did of [...this.devices.keys()]) {
      if (!seen.has(did)) {
        this.devices.delete(did);
        changed = true;
      }
    }
    if (changed) {
      this.emit('devices');
    }
    return [...this.devices.values()];
  }

  handleMessage(topic, payload) {
    const [root, did, , kind] = topic.split('/');
    if (root !== 'le' || !this.devices.has(did) || !['rpt', 'getr', 'set'].includes(kind)) {
      return;
    }
    let frame;
    try {
      frame = JSON.parse(payload.toString('utf8'));
    } catch {
      logger.debug(`Ignoring a non-JSON frame on ${topic}`);
      return;
    }
    if (frame?.d && typeof frame.d === 'object' && !Array.isArray(frame.d)) {
      // A report proves the light is reachable, unless it says otherwise.
      const data = kind === 'set' || 'online' in frame.d ? frame.d : { online: 1, ...frame.d };
      this.updateState(did, data);
    }
  }

  /** Merge properties into a light's state and emit what changed. */
  updateState(did, data) {
    const device = this.devices.get(did);
    if (!device) {
      return;
    }
    const previous = device.state;
    const state = applyProperties(previous, data, device.caps);
    device.state = state;
    if (previous.online !== state.online) {
      this.emit('online', did, state.online);
    }
    this.emit('state', did, state, previous);
  }

  /** Ask a light for its full state (answered on `le/<did>/prp/getr`). */
  requestState(did) {
    return Boolean(this.mqtt?.publish(topics.get(did), JSON.stringify({ d: STATE_KEYS })));
  }

  requestAllStates() {
    for (const did of this.devices.keys()) {
      this.requestState(did);
    }
  }

  /**
   * Send a command (`d` properties) to a light, then apply it to the known
   * state at once: the light only echoes part of it.
   */
  sendCommand(did, data) {
    if (!this.devices.has(did)) {
      throw new Error(`Unknown Lepro light ${did}`);
    }
    if (!this.mqtt || !this.mqttConnected) {
      throw new Error(
        this.missingKey
          ? 'The MQTT client key is missing: see the integration configuration.'
          : 'The Lepro MQTT broker is not connected yet.',
      );
    }
    const frame = { id: randomInt(1_000_000_000), t: Math.floor(Date.now() / 1000), d: data };
    this.mqtt.publish(topics.set(did), JSON.stringify(frame));
    this.updateState(did, data);
  }
}
