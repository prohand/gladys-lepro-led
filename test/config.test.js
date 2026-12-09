import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, hasCredentials, normalizeConfig } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps user values and trims the account', () => {
  const config = normalizeConfig({ account: ' me@example.com ', password: 'pw', region: 'us' });
  assert.equal(config.account, 'me@example.com');
  assert.equal(config.password, 'pw');
  assert.equal(config.region, 'us');
});

test('an unknown region falls back to automatic', () => {
  assert.equal(normalizeConfig({ region: 'mars' }).region, 'auto');
});

test('the refresh interval is a number kept within 60-3600 s', () => {
  assert.equal(normalizeConfig({ refresh_interval: '600' }).refresh_interval, 600);
  assert.equal(normalizeConfig({ refresh_interval: 5 }).refresh_interval, 60);
  assert.equal(normalizeConfig({ refresh_interval: 99999 }).refresh_interval, 3600);
  assert.equal(normalizeConfig({ refresh_interval: 'abc' }).refresh_interval, 300);
});

test('hasCredentials needs both the account and the password', () => {
  assert.equal(hasCredentials(normalizeConfig()), false);
  assert.equal(hasCredentials(normalizeConfig({ account: 'me' })), false);
  assert.equal(hasCredentials(normalizeConfig({ account: 'me', password: 'pw' })), true);
});
