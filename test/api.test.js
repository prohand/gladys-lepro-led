import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LeproApi, LeproApiError, REGIONS, virtualMac } from '../src/lepro/api.js';

const json = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

// A fake Lepro cloud: routes `METHOD host/path` to a handler.
function fakeFetch(routes) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const { host, pathname } = new URL(url);
    const key = `${init.method ?? 'GET'} ${host}${pathname}`;
    calls.push({ key, init });
    const route = Object.entries(routes).find(([pattern]) => new RegExp(`^${pattern}$`).test(key));
    if (!route) throw new Error(`no route for ${key}`);
    return route[1](init);
  };
  return { fetch, calls };
}

const noSleep = async () => {};

test('the virtual MAC is stable and locally administered', () => {
  assert.equal(virtualMac('me@example.com'), virtualMac('me@example.com'));
  assert.match(virtualMac('me@example.com'), /^02(:[0-9a-f]{2}){5}$/);
  assert.notEqual(virtualMac('a'), virtualMac('b'));
});

test('login asks the account region first, then logs in there', async () => {
  const { fetch, calls } = fakeFetch({
    'POST api-iot.lepro.com/user/region': () => json({ code: 0, data: { apiHost: REGIONS.us } }),
    'POST api-us-iot.lepro.com/user/login': () => json({ code: 0, data: { token: 'tok' } }),
  });
  const api = new LeproApi({ fetch, sleep: noSleep });
  assert.equal(await api.login({ account: 'me', password: 'pw' }), REGIONS.us);
  assert.equal(api.token, 'tok');
  const body = JSON.parse(calls[1].init.body);
  assert.equal(body.account, 'me');
  assert.equal(body.mac, virtualMac('me'));
});

test('login tries every region when the lookup fails', async () => {
  const { fetch, calls } = fakeFetch({
    'POST api-iot.lepro.com/user/region': () => json({}, 500),
    'POST api-eu-iot.lepro.com/user/login': () => json({ code: 10002, msg: 'no account' }),
    'POST api-us-iot.lepro.com/user/login': () => json({ code: 0, data: { token: 'us' } }),
  });
  const api = new LeproApi({ fetch, sleep: noSleep });
  assert.equal(await api.login({ account: 'me', password: 'pw', region: 'auto' }), REGIONS.us);
  assert.equal(calls.length, 3);
});

test('a refused password is reported as an auth error', async () => {
  const { fetch } = fakeFetch({
    'POST api-eu-iot.lepro.com/user/login': () => json({ code: 10003, msg: 'bad password' }),
  });
  const api = new LeproApi({ fetch, sleep: noSleep });
  await assert.rejects(api.login({ account: 'me', password: 'x', region: 'eu' }), (err) => {
    assert.ok(err instanceof LeproApiError);
    assert.equal(err.auth, true);
    return true;
  });
});

test('a throttled login is retried', async () => {
  let attempts = 0;
  const { fetch } = fakeFetch({
    'POST api-eu-iot.lepro.com/user/login': () => {
      attempts += 1;
      return attempts < 3
        ? json({ code: -905, msg: 'too frequent' })
        : json({ code: 0, data: { token: 't' } });
    },
  });
  const delays = [];
  const api = new LeproApi({ fetch, sleep: async (ms) => delays.push(ms) });
  await api.login({ account: 'me', password: 'pw', region: 'eu' });
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [5_000, 10_000]);
});

test('an unreachable cloud is not an auth error', async () => {
  const api = new LeproApi({
    fetch: async () => {
      throw new Error('ENOTFOUND');
    },
    sleep: noSleep,
  });
  await assert.rejects(api.login({ account: 'me', password: 'pw', region: 'eu' }), (err) => {
    assert.equal(err.auth, false);
    assert.match(err.message, /unreachable/);
    return true;
  });
});

test('profile, certificates and devices of every home', async () => {
  const { fetch, calls } = fakeFetch({
    'POST api-eu-iot.lepro.com/user/login': () => json({ code: 0, data: { token: 'tok' } }),
    'GET api-eu-iot.lepro.com/user/profile': () =>
      json({ code: 0, data: { uid: 1, mqtt: { host: 'm', port: 8883, root: 'https://c/r' } } }),
    'GET c/r': () => ({ ok: true, status: 200, text: async () => 'PEM' }),
    'GET api-eu-iot.lepro.com/family/list/timestamp/\\d+': () =>
      json({ code: 0, data: { list: [{ fid: 1 }, { fid: 2 }] } }),
    'GET api-eu-iot.lepro.com/v3/device/list/fid/1/timestamp/\\d+': () =>
      json({ code: 0, data: { list: [{ did: 11, name: 'A' }] } }),
    'GET api-eu-iot.lepro.com/v3/device/list/fid/2/timestamp/\\d+': () =>
      json({ code: 0, data: { list: [{ did: 22, name: 'B' }] } }),
  });
  const api = new LeproApi({ fetch, sleep: noSleep });
  await api.login({ account: 'me', password: 'pw', region: 'eu' });
  const profile = await api.getProfile();
  assert.equal(profile.mqtt.host, 'm');
  assert.equal(await api.download(profile.mqtt.root), 'PEM');
  await assert.rejects(api.download('http://c/r'), /non-https/);
  const devices = await api.getDevices();
  assert.deepEqual(
    devices.map((d) => [d.did, d.fid]),
    [
      [11, 1],
      [22, 2],
    ],
  );
  assert.equal(calls.at(-1).init.headers.Authorization, 'Bearer tok');
});

test('an expired token is an auth error, an API error code is not', async () => {
  const { fetch } = fakeFetch({
    'POST api-eu-iot.lepro.com/user/login': () => json({ code: 0, data: { token: 'tok' } }),
    'GET api-eu-iot.lepro.com/user/profile': () => json({}, 401),
    'GET api-eu-iot.lepro.com/family/list/timestamp/\\d+': () => json({ code: 500, msg: 'oops' }),
  });
  const api = new LeproApi({ fetch, sleep: noSleep });
  await assert.rejects(api.getProfile(), /Not logged in/);
  await api.login({ account: 'me', password: 'pw', region: 'eu' });
  await assert.rejects(api.getProfile(), (err) => err.auth === true);
  await assert.rejects(api.getDevices(), (err) => err.auth === false && err.code === 500);
});
