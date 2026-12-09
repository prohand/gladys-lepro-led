import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LeproApiError } from '../src/lepro/api.js';
import { normalizePem, topics } from '../src/lepro/cloud.js';
import { BULB, CONFIG, KEY_PEM, STRIP, createCloud } from './helpers.js';

test('normalizePem rebuilds a key pasted on one line', () => {
  const body = 'A'.repeat(100);
  const pem = normalizePem(`-----BEGIN RSA PRIVATE KEY----- ${body} -----END RSA PRIVATE KEY-----`);
  assert.equal(
    pem,
    `-----BEGIN RSA PRIVATE KEY-----\n${'A'.repeat(64)}\n${'A'.repeat(36)}\n-----END RSA PRIVATE KEY-----\n`,
  );
  assert.equal(normalizePem(''), null);
  assert.equal(normalizePem('not a key'), null);
  assert.equal(normalizePem(undefined), null);
});

test('start lists the lights and connects the broker with the cloud certificates', async () => {
  const { cloud, api, broker } = createCloud();
  await cloud.start(CONFIG);
  assert.deepEqual([...cloud.devices.keys()], ['1001', '2002']);
  const mqtt = broker();
  assert.equal(mqtt.started, true);
  assert.equal(mqtt.options.host, 'mqtt.example');
  assert.equal(mqtt.options.port, 8883);
  assert.match(mqtt.options.clientId, /^lepro-app-[0-9a-f]{32}$/);
  assert.deepEqual(mqtt.options.tls, {
    ca: 'PEM of https://cert.example/root.pem',
    cert: 'PEM of https://cert.example/cert.pem',
    key: KEY_PEM,
  });
  assert.ok(mqtt.subscriptions.includes(topics.device('1001')));
  assert.ok(mqtt.subscriptions.includes(topics.device('2002')));
  assert.ok(api.calls.includes('login'));
  assert.equal(cloud.missingKey, false);

  // The first state comes from the device list.
  const strip = cloud.devices.get('2002');
  assert.equal(strip.state.on, false);
  assert.equal(strip.state.brightness, 50);
  assert.deepEqual(strip.state.rgb, [255, 0, 0]);
  assert.equal(cloud.devices.get('1001').state.on, true);
});

test('once connected, every light is asked for its state', async () => {
  const { cloud, broker } = createCloud();
  const events = [];
  cloud.on('mqtt', (connected) => events.push(connected));
  await cloud.start(CONFIG);
  broker().accept();
  assert.equal(cloud.mqttConnected, true);
  assert.deepEqual(events, [true]);
  assert.deepEqual(
    broker().published.map((p) => p.topic),
    [topics.get('1001'), topics.get('2002')],
  );
  assert.ok(broker().published[0].payload.d.includes('online'));
  broker().emit('close');
  assert.equal(cloud.mqttConnected, false);
  assert.deepEqual(events, [true, false]);
});

test('the configured key is used when the cloud provides none', async () => {
  const { cloud, broker } = createCloud({ mqttKey: null });
  await cloud.start({ ...CONFIG, mqtt_client_key: KEY_PEM.replace(/\n/g, ' ') });
  assert.equal(broker().options.tls.key, KEY_PEM);
});

test('without any key the lights are listed but cannot be driven', async () => {
  const { cloud, brokers } = createCloud({ mqttKey: null });
  await cloud.start(CONFIG);
  assert.equal(cloud.missingKey, true);
  assert.equal(brokers.length, 0, 'no broker connection');
  assert.equal(cloud.devices.size, 2);
  assert.throws(() => cloud.sendCommand('1001', { d1: 1 }), /MQTT client key is missing/);
  assert.equal(cloud.requestState('1001'), false);
});

test('reports update the state; online changes are emitted once', async () => {
  const { cloud, broker } = createCloud();
  await cloud.start(CONFIG);
  broker().accept();
  const states = [];
  const online = [];
  cloud.on('state', (did, state) => states.push([did, state.on, state.brightness]));
  cloud.on('online', (did, value) => online.push([did, value]));

  broker().report('2002', { d1: 1, d52: 800 });
  assert.deepEqual(states.at(-1), ['2002', true, 80]);
  assert.deepEqual(online, []);

  broker().report('2002', { online: 0 }, 'getr');
  broker().report('2002', { online: 0 }, 'getr');
  assert.deepEqual(online, [['2002', false]]);
  broker().report('2002', { d1: 0 });
  assert.deepEqual(online, [
    ['2002', false],
    ['2002', true],
  ]);

  // Unknown lights, topics and garbage are ignored.
  const count = states.length;
  broker().report('9999', { d1: 1 });
  broker().emit('message', 'le/2002/prp/other', Buffer.from('{"d":{"d1":1}}'));
  broker().emit('message', 'le/2002/prp/rpt', Buffer.from('not json'));
  broker().emit('message', 'le/2002/prp/rpt', Buffer.from('{"d":["d1"]}'));
  assert.equal(states.length, count);
});

test('sendCommand publishes a frame and applies it at once', async () => {
  const { cloud, broker } = createCloud();
  await cloud.start(CONFIG);
  assert.throws(() => cloud.sendCommand('1001', { d1: 1 }), /not connected yet/);
  broker().accept();
  cloud.sendCommand('1001', { d1: 0 });
  const frame = broker().published.at(-1);
  assert.equal(frame.topic, topics.set('1001'));
  assert.deepEqual(frame.payload.d, { d1: 0 });
  assert.equal(typeof frame.payload.id, 'number');
  assert.equal(typeof frame.payload.t, 'number');
  assert.equal(cloud.devices.get('1001').state.on, false);
  assert.throws(() => cloud.sendCommand('nope', { d1: 1 }), /Unknown Lepro light/);
});

test('refreshDevices adds, renames and removes lights', async () => {
  const { cloud, api, broker } = createCloud();
  await cloud.start(CONFIG);
  let changes = 0;
  cloud.on('devices', () => (changes += 1));

  await cloud.refreshDevices();
  assert.equal(changes, 0, 'nothing changed');

  api.devices = [
    { ...BULB, name: 'Renamed' },
    { did: 3003, name: 'New', series: 'B2' },
  ];
  await cloud.refreshDevices();
  assert.equal(changes, 1);
  assert.deepEqual([...cloud.devices.keys()], ['1001', '3003']);
  assert.equal(cloud.devices.get('1001').name, 'Renamed');
  assert.ok(broker().subscriptions.includes(topics.device('3003')));
  assert.equal(cloud.devices.get('3003').caps.family, 'bulb');

  const online = [];
  cloud.on('online', (did, value) => online.push([did, value]));
  api.devices = [{ ...BULB, online: 0 }];
  await cloud.refreshDevices();
  assert.deepEqual(online, [['1001', false]]);
});

test('refreshDevices logs in again once when the token is refused', async () => {
  const { cloud, api } = createCloud();
  await cloud.start(CONFIG);
  let first = true;
  const getDevices = api.getDevices.bind(api);
  api.getDevices = async () => {
    if (first) {
      first = false;
      throw new LeproApiError('expired', { auth: true });
    }
    return getDevices();
  };
  api.calls = [];
  await cloud.refreshDevices();
  assert.deepEqual(api.calls, ['login', 'devices']);

  api.getDevices = async () => {
    throw new LeproApiError('Lepro cloud unreachable');
  };
  await assert.rejects(cloud.refreshDevices(), /unreachable/);
});

test('stop closes the broker connection', async () => {
  const { cloud, broker } = createCloud({ devices: [STRIP] });
  await cloud.start(CONFIG);
  const mqtt = broker();
  cloud.stop();
  assert.equal(mqtt.started, false);
  assert.equal(cloud.mqtt, null);
});
