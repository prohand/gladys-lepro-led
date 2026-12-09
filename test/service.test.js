import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { LIGHT_OFFLINE_TRIGGER, LIGHT_ONLINE_TRIGGER } from '../src/devices/index.js';
import { FEATURE, lightIds } from '../src/devices/light.js';
import { TEXTS } from '../src/i18n.js';
import { LeproService } from '../src/service.js';
import { LIGHTS_WIDGET } from '../src/widgets.js';
import { CONFIG, createCloud, flush, refused } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

async function started(options) {
  const gladys = createFakeGladys();
  const { cloud, api, broker } = createCloud(options);
  const service = new LeproService(gladys, { cloud });
  const ok = await service.start(CONFIG);
  return { gladys, cloud, api, broker, service, ok };
}

test('without credentials the service says what is missing and does not log in', async (t) => {
  const gladys = createFakeGladys();
  const { cloud, api } = createCloud();
  const service = new LeproService(gladys, { cloud });
  t.after(() => service.stop());
  assert.equal(await service.start({}), false);
  assert.deepEqual(api.calls, []);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.deepEqual(gladys.fake.connectionStatus.message, TEXTS.missingCredentials);
});

test('a refused account is shown as such and retried later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gladys = createFakeGladys();
  const { cloud, api } = createCloud();
  api.failLogin = refused();
  const service = new LeproService(gladys, { cloud });
  t.after(() => service.stop());
  assert.equal(await service.start(CONFIG), false);
  assert.deepEqual(gladys.fake.connectionStatus.message, TEXTS.loginRefused);

  api.failLogin = null;
  t.mock.timers.tick(300_000);
  await flush();
  await flush();
  assert.equal(service.started, true, 'retried at the refresh interval');
});

test('start publishes the lights, their states, their badges and the status', async (t) => {
  const { gladys, broker, service, ok } = await started();
  t.after(() => service.stop());
  assert.equal(ok, true);
  assert.equal(gladys.fake.discoveredDevices.length, 2);
  const strip = lightIds(gladys, '2002');
  assert.equal(gladys.fake.lastState(strip.feature(FEATURE.BRIGHTNESS)), 50);
  assert.equal(gladys.fake.lastState(strip.feature(FEATURE.COLOR)), 0xff0000);
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.UNREACHABLE);
  assert.deepEqual(gladys.fake.connectionStatus.message, TEXTS.brokerDown);
  assert.ok(gladys.fake.widgetRefreshes.includes(LIGHTS_WIDGET));

  broker().accept();
  await flush();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.CLOUD);
});

test('a missing MQTT key is shown in the status', async (t) => {
  const { gladys, service } = await started({ mqttKey: null });
  t.after(() => service.stop());
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.deepEqual(gladys.fake.connectionStatus.message, TEXTS.missingKey);
});

test('a light report is published to Gladys in real time', async (t) => {
  const { gladys, broker, service } = await started();
  t.after(() => service.stop());
  broker().accept();
  broker().report('1001', { d1: 1, d2: 1, d5: '007803E801F4' });
  await flush();
  const bulb = lightIds(gladys, '1001');
  assert.equal(gladys.fake.lastState(bulb.feature(FEATURE.COLOR)), 0x00ff00);
  assert.equal(gladys.fake.lastState(bulb.feature(FEATURE.BRIGHTNESS)), 50);
});

test('setValue sends the command and publishes the new state', async (t) => {
  const { gladys, broker, service } = await started();
  t.after(() => service.stop());
  broker().accept();
  const ids = lightIds(gladys, '2002');
  await service.setValue(
    { external_id: ids.device },
    { external_id: ids.feature(FEATURE.BRIGHTNESS) },
    30,
  );
  const frame = broker().published.at(-1);
  assert.equal(frame.topic, 'le/2002/prp/set');
  assert.equal(frame.payload.d.d52, 300);
  await flush();
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.BRIGHTNESS)), 30);
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.POWER)), 1);
});

test('the SDK acks a command on a feature the light lacks as failed', async (t) => {
  const { gladys, broker, service } = await started();
  t.after(() => service.stop());
  broker().accept();
  const ids = lightIds(gladys, '2002');
  await assert.rejects(
    service.setValue({ external_id: ids.device }, { external_id: ids.feature('temperature') }, 250),
    /cannot set/,
  );
  await assert.rejects(
    service.setValue({ external_id: 'unknown' }, { external_id: 'x' }, 1),
    /Unknown Lepro light/,
  );
});

test('offline and back online fire the declared scene triggers once each', async (t) => {
  const { gladys, broker, service } = await started();
  t.after(() => service.stop());
  broker().accept();
  broker().report('2002', { online: 0 });
  broker().report('2002', { online: 0 });
  await flush();
  broker().report('2002', { d1: 1 });
  await flush();
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.key),
    [LIGHT_OFFLINE_TRIGGER, LIGHT_ONLINE_TRIGGER],
  );
  const [{ data }] = gladys.fake.sceneEvents;
  assert.equal(data.device, lightIds(gladys, '2002').device);
  assert.equal(data.device_name, 'Desk strip');

  // Only declared keys: the core would drop the others.
  const trigger = manifest.scene_triggers.find((t) => t.key === LIGHT_OFFLINE_TRIGGER);
  const declared = [...trigger.fields, ...trigger.variables].map((f) => f.key);
  for (const [key, value] of Object.entries(data)) {
    assert.ok(declared.includes(key), `data.${key} is not declared`);
    assert.ok(value === null || typeof value !== 'object', `data.${key} must be a primitive`);
  }
});

test('refresh re-reads the list and asks every light', async (t) => {
  const { broker, service } = await started();
  t.after(() => service.stop());
  broker().accept();
  broker().published = [];
  assert.deepEqual(await service.refresh(), { light_count: 2, online_count: 2 });
  assert.equal(broker().published.length, 2);
});

test('the periodic refresh runs at the configured interval', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { api, service } = await started();
  t.after(() => service.stop());
  api.calls = [];
  t.mock.timers.tick(300_000);
  await flush();
  assert.deepEqual(api.calls, ['devices']);
  t.mock.timers.tick(300_000);
  await flush();
  assert.deepEqual(api.calls, ['devices', 'devices'], 'and again');
});

test('resync keeps the session when the configuration did not change', async (t) => {
  const { gladys, api, service } = await started();
  t.after(() => service.stop());
  api.calls = [];
  await service.resync(CONFIG);
  assert.deepEqual(api.calls, [], 'no new login');
  assert.equal(gladys.fake.discoveredDevices.length, 2);
  await service.resync({ ...CONFIG, region: 'eu' });
  assert.ok(api.calls.includes('login'), 'a new configuration logs in again');
});

test('setAll turns every reachable light on or off', async (t) => {
  const { broker, service } = await started();
  t.after(() => service.stop());
  broker().accept();
  broker().report('1001', { online: 0 });
  broker().published = [];
  assert.equal(service.setAll(false), 1);
  assert.deepEqual(broker().published[0].payload.d, { d1: 0 });
});

test('a failing Gladys publication never escapes a cloud event', async (t) => {
  const { gladys, broker, service } = await started();
  t.after(() => service.stop());
  t.mock.method(gladys, 'publishChangedStates', async () => {
    throw new Error('Gladys away');
  });
  broker().report('1001', { d1: 0 });
  await flush();
});
