import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { LeproService } from '../src/service.js';
import { LIGHTS_ACTIONS, LIGHTS_WIDGET, WIDGETS } from '../src/widgets.js';
import { CONFIG, createCloud } from './helpers.js';

const LANGS = ['en', 'fr', 'de', 'es'];

// The widget, registered like index.js does, through the SDK fake.
async function setup(t, options) {
  const gladys = createFakeGladys();
  const { cloud, broker } = createCloud(options);
  const service = new LeproService(gladys, { cloud });
  t.after(() => service.stop());
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(service, request));
    gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
      widget.action(service, { actionKey, params, settings }),
    );
  }
  await service.start(CONFIG);
  broker()?.accept();
  return { gladys, broker, service };
}

const getContent = async (gladys) => {
  const ack = await gladys.fake.widgetGet(LIGHTS_WIDGET, {
    settings: {},
    language: 'en',
    units: 'metric',
  });
  assert.equal(ack.success, true);
  return ack.data.content;
};

test('the lepro_lights content is rendered exactly as sent', async (t) => {
  const { gladys, broker } = await setup(t);
  broker().report('2002', { d1: 1, d52: 700 });
  broker().report('1001', { online: 0 });
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);

  const status = content.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value.en]),
    [
      ['Bedroom bulb', 'Offline'],
      ['Desk strip', 'On · 70 %'],
    ],
  );
  const tiles = content.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    tiles.map((tile) => tile.value),
    [1, '1/2'],
  );
  for (const item of status.items) for (const lang of LANGS) assert.ok(item.value[lang], lang);
});

test('an account without lights shows a hint and the refresh button', async (t) => {
  const { gladys } = await setup(t, { devices: [] });
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].type, 'text');
  for (const lang of LANGS) assert.ok(content.components[0].text[lang], lang);
});

test('more than ten lights stay within the content budget', async (t) => {
  const devices = Array.from({ length: 13 }, (_, i) => ({
    did: String(5000 + i),
    name: `Light ${i} with a very long name that will not fit in a status row`,
    series: 'B1',
    online: 1,
  }));
  const { gladys } = await setup(t, { devices });
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items.length, 10);
  assert.ok(status.items.every((item) => item.label.length <= 40));
  assert.match(content.components.find((c) => c.variant === 'caption').text.en, /3 more/);
});

test('every button of the content is handled and answers a short toast', async (t) => {
  const { gladys, broker } = await setup(t);
  const buttons = (await getContent(gladys)).components.filter((c) => c.type === 'button');
  assert.deepEqual(
    buttons.map((b) => b.action.key),
    [LIGHTS_ACTIONS.ALL_ON, LIGHTS_ACTIONS.ALL_OFF, LIGHTS_ACTIONS.REFRESH],
  );
  for (const { action } of buttons) {
    const ack = await gladys.fake.widgetAction(LIGHTS_WIDGET, action.key, action.params ?? {}, {
      settings: {},
    });
    assert.equal(ack.success, true, action.key);
    for (const lang of LANGS) {
      const text = ack.data.message[lang];
      assert.ok(text && text.length <= 200, `${action.key} ${lang}`);
    }
  }
  assert.deepEqual(broker().published.find((p) => p.payload.d?.d1 === 0)?.payload.d, { d1: 0 });
});

test('an unknown widget action fails, so the user sees the error', async (t) => {
  const { gladys } = await setup(t);
  const ack = await gladys.fake.widgetAction(LIGHTS_WIDGET, 'unknown', {}, { settings: {} });
  assert.equal(ack.success, false);
  assert.match(ack.error, /Unknown widget action/);
});
