import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_TRANSPORTS,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  buildAllStates,
  buildDiscoveredDevices,
  buildTransportEntries,
  findLight,
} from '../src/devices/index.js';
import { FEATURE, commandFor, featureKeyOf, lightIds } from '../src/devices/light.js';
import { CONFIG, createCloud } from './helpers.js';

async function setup(options) {
  const gladys = createFakeGladys();
  const { cloud, broker } = createCloud(options);
  await cloud.start(CONFIG);
  return { gladys, cloud, broker };
}

test('one Gladys light per Lepro light, keyed on the Lepro did', async () => {
  const { gladys, cloud } = await setup();
  const devices = buildDiscoveredDevices(gladys, cloud);
  assert.equal(devices.length, 2);
  assert.equal(devices[0].external_id, gladys.externalIds('light', '1001').device);
  assert.equal(devices[0].name, 'Bedroom bulb');
  assert.deepEqual(devices[0].params, [{ name: 'model', value: 'B1' }]);
});

test('Gladys accepts the discovery payload', async () => {
  const { gladys, cloud } = await setup();
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, cloud));
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('every feature carries the columns Gladys needs to create it', async () => {
  const { gladys, cloud } = await setup();
  for (const device of buildDiscoveredDevices(gladys, cloud)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min`);
      assert.ok(Number.isFinite(feature.max), `${where}: max`);
      assert.ok(feature.min <= feature.max, `${where}: min <= max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
      assert.equal(feature.category, DEVICE_FEATURE_CATEGORIES.LIGHT);
    }
  }
});

test('only the lights with a white channel get a colour temperature', async () => {
  const { gladys, cloud } = await setup();
  const [bulb, strip] = buildDiscoveredDevices(gladys, cloud);
  const types = (device) => device.features.map((feature) => feature.type);
  assert.ok(types(bulb).includes(DEVICE_FEATURE_TYPES.LIGHT.TEMPERATURE));
  assert.ok(!types(strip).includes(DEVICE_FEATURE_TYPES.LIGHT.TEMPERATURE));
  assert.deepEqual(types(strip), [
    DEVICE_FEATURE_TYPES.LIGHT.BINARY,
    DEVICE_FEATURE_TYPES.LIGHT.BRIGHTNESS,
    DEVICE_FEATURE_TYPES.LIGHT.COLOR,
  ]);
});

test('the published states reference published features', async () => {
  const { gladys, cloud } = await setup();
  const featureIds = new Set(
    buildDiscoveredDevices(gladys, cloud).flatMap((d) => d.features.map((f) => f.external_id)),
  );
  const states = buildAllStates(gladys, cloud);
  assert.ok(states.length > 0);
  for (const { device_feature_external_id: id } of states) {
    assert.ok(featureIds.has(id), `unknown feature ${id}`);
  }
  await gladys.publishStates(states);
  assert.equal(gladys.fake.lastState(lightIds(gladys, '2002').feature(FEATURE.BRIGHTNESS)), 50);
});

test('findLight and featureKeyOf route Gladys ids back to the Lepro light', async () => {
  const { gladys, cloud } = await setup();
  const ids = lightIds(gladys, '2002');
  const light = findLight(gladys, cloud, ids.device);
  assert.equal(light.did, '2002');
  assert.equal(featureKeyOf(gladys, light, ids.feature('color')), FEATURE.COLOR);
  assert.equal(featureKeyOf(gladys, light, 'other'), undefined);
  assert.equal(findLight(gladys, cloud, 'unknown'), undefined);
});

test('commandFor maps every feature to a Lepro command', async () => {
  const { cloud } = await setup();
  const strip = cloud.devices.get('2002');
  assert.deepEqual(commandFor(strip, FEATURE.POWER, 0), { d1: 0 });
  assert.equal(commandFor(strip, FEATURE.BRIGHTNESS, 40).d52, 400);
  assert.match(commandFor(strip, FEATURE.COLOR, 0x00ff00).d50, /P1000100FF00/);
  assert.equal(commandFor(strip, FEATURE.TEMPERATURE, 250), null);
  assert.equal(commandFor(strip, 'unknown', 1), null);
  const bulb = cloud.devices.get('1001');
  assert.equal(commandFor(bulb, FEATURE.TEMPERATURE, 250).d4, 342);
});

test('the transport badge follows the light and the broker', async () => {
  const { gladys, cloud, broker } = await setup();
  const byId = () =>
    Object.fromEntries(buildTransportEntries(gladys, cloud).map((e) => [e.external_id, e]));
  const bulbId = lightIds(gladys, '1001').device;
  assert.equal(byId()[bulbId].transport, DEVICE_TRANSPORTS.UNREACHABLE, 'broker not connected');
  broker().accept();
  assert.deepEqual(byId()[bulbId], { external_id: bulbId, transport: DEVICE_TRANSPORTS.CLOUD });
  broker().report('1001', { online: 0 });
  assert.equal(byId()[bulbId].transport, DEVICE_TRANSPORTS.UNREACHABLE);
});

test('without the MQTT key the badge says cloud, degraded, with the reason', async () => {
  const { gladys, cloud } = await setup({ mqttKey: null });
  const [entry] = buildTransportEntries(gladys, cloud);
  assert.equal(entry.transport, DEVICE_TRANSPORTS.CLOUD);
  assert.equal(entry.degraded, true);
  assert.ok(entry.message.en.length <= 200);
  for (const lang of ['en', 'fr', 'de', 'es']) assert.ok(entry.message[lang], lang);
  await gladys.publishTransports(buildTransportEntries(gladys, cloud));
});
