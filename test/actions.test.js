import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS } from '../src/actions.js';
import { normalizeConfig } from '../src/config.js';
import { TEXTS } from '../src/i18n.js';
import { CONFIG, FakeApi, KEY_PEM, refused } from './helpers.js';

const LANGS = ['en', 'fr', 'de', 'es'];
const run = (config, api) =>
  ACTIONS.test_connection(null, { config: normalizeConfig(config), createApi: () => api });

test('test_connection reports the lights found, in four languages', async () => {
  const message = await run(CONFIG, new FakeApi());
  for (const lang of LANGS) assert.match(message[lang], /2/, lang);
  assert.match(message.en, /api-eu-iot\.lepro\.com: 2 light/);
  assert.doesNotMatch(message.en, /MQTT/);
});

test('test_connection warns when no MQTT key is available', async () => {
  const message = await run(CONFIG, new FakeApi({ mqttKey: null }));
  for (const lang of LANGS) assert.match(message[lang], /MQTT/, lang);
  const withKey = await run(
    { ...CONFIG, mqtt_client_key: KEY_PEM },
    new FakeApi({ mqttKey: null }),
  );
  assert.doesNotMatch(withKey.en, /MQTT/);
});

test('test_connection explains a missing or refused account', async () => {
  assert.deepEqual(await run({}, new FakeApi()), TEXTS.missingCredentials);
  const api = new FakeApi();
  api.failLogin = refused();
  assert.deepEqual(await run(CONFIG, api), TEXTS.loginRefused);
  api.failLogin = new Error('offline');
  assert.deepEqual(await run(CONFIG, api), TEXTS.cloudUnreachable);
});

test('every code text exists in the four languages', () => {
  for (const [key, text] of Object.entries(TEXTS)) {
    for (const lang of LANGS) assert.ok(text[lang], `${key}.${lang}`);
  }
});
