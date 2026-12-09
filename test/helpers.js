// Test doubles of the Lepro cloud: a REST API and an MQTT broker in memory,
// so the real LeproCloud and LeproService run without any network.

import { EventEmitter } from 'node:events';
import { LeproApiError } from '../src/lepro/api.js';
import { LeproCloud } from '../src/lepro/cloud.js';

export const BULB = { did: '1001', name: 'Bedroom bulb', series: 'B1', switch: 1, online: 1 };
export const STRIP = {
  did: '2002',
  name: 'Desk strip',
  series: 'S1-5',
  d1: 0,
  d2: 2,
  d52: 500,
  d50: 'N01:P10001FF0000F210001' + '0019U3V3000640000E1;',
  online: 1,
};

export const KEY_PEM = '-----BEGIN RSA PRIVATE KEY-----\nQUJD\n-----END RSA PRIVATE KEY-----\n';

export class FakeApi {
  constructor({ devices = [BULB, STRIP], mqttKey = 'https://cert.example/key.pem' } = {}) {
    this.devices = devices.map((device) => ({ ...device }));
    this.mqttKey = mqttKey;
    this.calls = [];
    this.failLogin = null;
  }

  async login(config) {
    this.calls.push('login');
    if (this.failLogin) throw this.failLogin;
    this.config = config;
    return 'api-eu-iot.lepro.com';
  }

  async getProfile() {
    this.calls.push('profile');
    return {
      uid: 42,
      mqtt: {
        host: 'mqtt.example',
        port: '8883',
        root: 'https://cert.example/root.pem',
        cert: 'https://cert.example/cert.pem',
        ...(this.mqttKey ? { key: this.mqttKey } : {}),
      },
    };
  }

  async download(url) {
    this.calls.push(`download ${url}`);
    return url.endsWith('key.pem') ? KEY_PEM : `PEM of ${url}`;
  }

  async getDevices() {
    this.calls.push('devices');
    return this.devices.map((device) => ({ ...device }));
  }
}

export class FakeMqtt extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.subscriptions = [];
    this.published = [];
    this.started = false;
  }

  start() {
    this.started = true;
  }

  stop() {
    this.started = false;
  }

  subscribe(topic) {
    this.subscriptions.push(topic);
  }

  publish(topic, payload) {
    this.published.push({ topic, payload: JSON.parse(payload) });
    return true;
  }

  // Test helpers: the broker accepts the connection / a light reports.
  accept() {
    this.emit('connect');
  }

  report(did, data, kind = 'rpt') {
    this.emit('message', `le/${did}/prp/${kind}`, Buffer.from(JSON.stringify({ d: data })));
  }
}

export function createCloud(apiOptions) {
  const api = new FakeApi(apiOptions);
  const brokers = [];
  const cloud = new LeproCloud({
    api,
    createMqtt: (options) => {
      const mqtt = new FakeMqtt(options);
      brokers.push(mqtt);
      return mqtt;
    },
  });
  return { cloud, api, brokers, broker: () => brokers.at(-1) };
}

export const refused = () => new LeproApiError('Lepro login refused', { auth: true, code: -1 });

// Let the async event handlers run to completion.
export const flush = () => new Promise((resolve) => setImmediate(resolve));

export const CONFIG = { account: 'me@example.com', password: 'secret' };
