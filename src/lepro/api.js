// -----------------------------------------------------------------------------
// Lepro cloud REST API: account login, profile (MQTT broker and certificates),
// homes ("families") and their devices.
//
// The API is the one of the Lepro mobile app: regional hosts, a JSON body
// `{ code, msg, data }` where `code: 0` means success, and a bearer token
// returned by the login. `fetch` is injectable for the tests.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';

export const REGIONS = {
  eu: 'api-eu-iot.lepro.com',
  us: 'api-us-iot.lepro.com',
  na: 'api-na-iot.lepro.com',
  fe: 'api-fe-iot.lepro.com',
};

// Global host telling which region an account belongs to.
const REGION_LOOKUP_URL = 'https://api-iot.lepro.com/user/region';

const APP_VERSION = '1.0.9.202';
const LANGUAGE = 'en';
const REQUEST_TIMEOUT_MS = 15_000;

// Login throttled by the cloud: retried after these delays.
export const THROTTLED_CODE = -905;
const THROTTLE_DELAYS_MS = [5_000, 10_000, 20_000];

export class LeproApiError extends Error {
  constructor(message, { code, status, auth = false } = {}) {
    super(message);
    this.name = 'LeproApiError';
    this.code = code;
    this.status = status;
    // true when the account or the token was refused.
    this.auth = auth;
  }
}

/**
 * Stable virtual MAC address of the "phone" the cloud sees, derived from the
 * account so it stays the same across restarts (a locally administered
 * address: first byte 02).
 */
export function virtualMac(account) {
  const digest = createHash('md5').update(String(account)).digest('hex');
  const bytes = digest.slice(0, 10).match(/../g);
  return ['02', ...bytes].join(':');
}

const timestamp = () => String(Math.floor(Date.now() / 1000));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function baseHeaders(host) {
  return {
    'App-Version': APP_VERSION,
    'Device-Model': 'gladys',
    'Device-System': 'gladys',
    GMT: '+0',
    Host: host,
    Language: LANGUAGE,
    Platform: '2',
    Slanguage: LANGUAGE,
    Timestamp: timestamp(),
    'User-Agent': `LE/${APP_VERSION} (Gladys integration)`,
  };
}

export class LeproApi {
  /**
   * @param {object} options
   * @param {typeof fetch} [options.fetch]
   * @param {(ms: number) => Promise<void>} [options.sleep]
   */
  constructor({ fetch: fetchImpl = globalThis.fetch, sleep: sleepImpl = sleep } = {}) {
    this.fetch = fetchImpl;
    this.sleep = sleepImpl;
    this.host = null;
    this.token = null;
  }

  async request(url, init) {
    let response;
    try {
      response = await this.fetch(url, {
        ...init,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new LeproApiError(`Lepro cloud unreachable: ${err.message}`);
    }
    if (response.status === 401 || response.status === 403) {
      throw new LeproApiError(`Lepro cloud refused the request (HTTP ${response.status})`, {
        status: response.status,
        auth: true,
      });
    }
    if (!response.ok) {
      throw new LeproApiError(`Lepro cloud error (HTTP ${response.status})`, {
        status: response.status,
      });
    }
    return response;
  }

  async json(url, init) {
    const body = await (await this.request(url, init)).json();
    if (body?.code !== 0) {
      throw new LeproApiError(`Lepro cloud error ${body?.code}: ${body?.msg ?? 'unknown'}`, {
        code: body?.code,
      });
    }
    return body.data ?? {};
  }

  /** The API host of the account, or null when the lookup fails. */
  async lookupRegion(account) {
    try {
      const ts = timestamp();
      const response = await this.request(REGION_LOOKUP_URL, {
        method: 'POST',
        headers: { ...baseHeaders('api-iot.lepro.com'), Timestamp: ts },
        body: new URLSearchParams({ account, timestamp: ts }),
      });
      const host = (await response.json())?.data?.apiHost;
      return Object.values(REGIONS).includes(host) ? host : null;
    } catch {
      return null;
    }
  }

  /**
   * Log in and keep the token. With `region: 'auto'`, ask the cloud for the
   * account region first, then try the hosts in turn.
   */
  async login({ account, password, region = 'auto' }) {
    let hosts;
    if (REGIONS[region]) {
      hosts = [REGIONS[region]];
    } else {
      const found = await this.lookupRegion(account);
      hosts = [...new Set([found, ...Object.values(REGIONS)].filter(Boolean))];
    }
    // An account only exists in its own region: the other hosts refuse it.
    // Report a refusal rather than an unreachable host, it is the useful one.
    let refusal;
    let lastError;
    for (const host of hosts) {
      try {
        this.token = await this.loginOn(host, account, password);
        this.host = host;
        return host;
      } catch (err) {
        lastError = err;
        if (err.auth) refusal = err;
      }
    }
    throw refusal ?? lastError;
  }

  async loginOn(host, account, password) {
    for (let attempt = 0; ; attempt += 1) {
      const headers = { ...baseHeaders(host), 'Content-Type': 'application/json' };
      const response = await this.request(`https://${host}/user/login`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          platform: '2',
          account,
          password,
          mac: virtualMac(account),
          timestamp: headers.Timestamp,
          language: LANGUAGE,
          fcmToken: '',
        }),
      });
      const body = await response.json();
      if (body?.code === 0 && body.data?.token) {
        return body.data.token;
      }
      if (body?.code === THROTTLED_CODE && attempt < THROTTLE_DELAYS_MS.length) {
        await this.sleep(THROTTLE_DELAYS_MS[attempt]);
        continue;
      }
      throw new LeproApiError(`Lepro login refused: ${body?.msg ?? body?.code}`, {
        code: body?.code,
        auth: body?.code !== THROTTLED_CODE,
      });
    }
  }

  authHeaders() {
    if (!this.token) {
      throw new LeproApiError('Not logged in to the Lepro cloud', { auth: true });
    }
    return { ...baseHeaders(this.host), Authorization: `Bearer ${this.token}` };
  }

  /** { uid, mqtt: { host, port, root, cert, key? } } */
  async getProfile() {
    const data = await this.json(`https://${this.host}/user/profile`, {
      headers: this.authHeaders(),
    });
    if (!data.mqtt?.host || !data.mqtt?.port) {
      throw new LeproApiError('The Lepro profile carries no MQTT broker');
    }
    return data;
  }

  /** Download a certificate (PEM text) announced by the profile. */
  async download(url) {
    if (!/^https:\/\//.test(String(url))) {
      throw new LeproApiError('Refusing a non-https certificate URL');
    }
    const response = await this.request(url, { headers: this.authHeaders() });
    return response.text();
  }

  /** Every device of every home of the account. */
  async getDevices() {
    const families = await this.json(`https://${this.host}/family/list/timestamp/${timestamp()}`, {
      headers: this.authHeaders(),
    });
    const devices = [];
    for (const family of families.list ?? []) {
      const data = await this.json(
        `https://${this.host}/v3/device/list/fid/${family.fid}/timestamp/${timestamp()}`,
        { headers: this.authHeaders() },
      );
      for (const device of data.list ?? []) {
        devices.push({ ...device, fid: device.fid ?? family.fid });
      }
    }
    return devices;
  }
}
