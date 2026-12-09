// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen.
//
// `test_connection` logs in with the SAVED configuration on a separate API
// session (the running one is left alone) and says what it found, in the
// four languages of the manifest.
// -----------------------------------------------------------------------------

import { hasCredentials } from './config.js';
import { TEXTS, translate } from './i18n.js';
import { LeproApi } from './lepro/api.js';
import { normalizePem } from './lepro/cloud.js';

const FOUND = {
  en: (count, host) => `Connected to ${host}: ${count} light(s) found.`,
  fr: (count, host) => `Connecté à ${host} : ${count} lampe(s) trouvée(s).`,
  de: (count, host) => `Verbunden mit ${host}: ${count} Lampe(n) gefunden.`,
  es: (count, host) => `Conectado a ${host}: ${count} luz/luces encontradas.`,
};

const KEY_MISSING = {
  en: () => ' The MQTT client key is missing: the lights cannot be controlled.',
  fr: () => ' La clé client MQTT manque : les lampes ne peuvent pas être pilotées.',
  de: () => ' Der MQTT-Client-Schlüssel fehlt: die Lampen sind nicht steuerbar.',
  es: () => ' Falta la clave de cliente MQTT: las luces no se pueden controlar.',
};

export const ACTIONS = {
  async test_connection(_service, { config, createApi = () => new LeproApi() }) {
    if (!hasCredentials(config)) {
      return TEXTS.missingCredentials;
    }
    const api = createApi();
    try {
      const host = await api.login(config);
      const profile = await api.getProfile();
      const devices = await api.getDevices();
      const message = translate(FOUND, devices.length, host);
      const keyAvailable = Boolean(profile.mqtt?.key) || normalizePem(config.mqtt_client_key);
      if (!keyAvailable) {
        const warning = translate(KEY_MISSING);
        for (const lang of Object.keys(message)) message[lang] += warning[lang];
      }
      return message;
    } catch (err) {
      return err.auth ? TEXTS.loginRefused : TEXTS.cloudUnreachable;
    }
  },
};
