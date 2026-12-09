import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { lightIds } from '../src/devices/light.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { LeproService } from '../src/service.js';
import { STRIP_EFFECTS } from '../src/lepro/protocol.js';
import { CONFIG, createCloud } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declarationOf = (key) => manifest.scene_actions.find((entry) => entry.key === key);
const outputKeys = (key) => declarationOf(key).outputs.map((output) => output.key);

// The scene actions, registered like index.js does, through the SDK fake.
async function setup(t) {
  const gladys = createFakeGladys();
  const { cloud, broker } = createCloud();
  const service = new LeproService(gladys, { cloud });
  t.after(() => service.stop());
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(service, { fields }));
  }
  await service.start(CONFIG);
  broker().accept();
  return { gladys, broker };
}

test('set_effect plays a strip effect and returns the declared outputs', async (t) => {
  const { gladys, broker } = await setup(t);
  const ack = await gladys.fake.sceneAction('set_effect', {
    device: lightIds(gladys, '2002').device,
    effect: 'breath',
    speed: 80,
  });
  assert.deepEqual(ack, { success: true, data: { outputs: { applied: true } } });
  assert.match(broker().published.at(-1).payload.d.d50, /000640000E4/);
  for (const key of Object.keys(ack.data.outputs)) {
    assert.ok(outputKeys('set_effect').includes(key), key);
  }
});

test('set_effect on a bulb reports it through its output, without failing', async (t) => {
  const { gladys } = await setup(t);
  const ack = await gladys.fake.sceneAction('set_effect', {
    device: lightIds(gladys, '1001').device,
    effect: 'breath',
  });
  assert.deepEqual(ack, { success: true, data: { outputs: { applied: false } } });
});

test('set_effect on an unknown light fails this action only', async (t) => {
  const { gladys } = await setup(t);
  const ack = await gladys.fake.sceneAction('set_effect', { device: 'nope', effect: 'solid' });
  assert.equal(ack.success, false);
});

test('the effect options of the manifest are the effects the code knows', () => {
  const field = declarationOf('set_effect').fields.find((f) => f.key === 'effect');
  assert.deepEqual(
    field.options.map((option) => option.value),
    Object.keys(STRIP_EFFECTS),
  );
});

test('refresh_lights returns the light counts', async (t) => {
  const { gladys } = await setup(t);
  const ack = await gladys.fake.sceneAction('refresh_lights', {});
  assert.deepEqual(ack, {
    success: true,
    data: { outputs: { light_count: 2, online_count: 2 } },
  });
  for (const key of Object.keys(ack.data.outputs)) {
    assert.ok(outputKeys('refresh_lights').includes(key), key);
  }
});
