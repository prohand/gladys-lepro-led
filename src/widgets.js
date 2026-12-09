// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, Gladys 5.1+).
//
// `lepro_lights`: the lights of the Lepro account at a glance: how many are
// on and reachable, one status row per light (on with its brightness, off,
// offline), and the "all on / all off / refresh" shortcuts. The content is
// declarative (the core renders it); the service nudges it when a light
// changes, the TTL is only a safety net.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { translate } from './i18n.js';

const logger = createLogger({ name: 'widgets' });

export const LIGHTS_WIDGET = 'lepro_lights';
export const WIDGET_KEYS = [LIGHTS_WIDGET];

export const LIGHTS_ACTIONS = { ALL_ON: 'all_on', ALL_OFF: 'all_off', REFRESH: 'refresh' };

// The status list holds 10 rows at most.
const MAX_ROWS = 10;
const MAX_LABEL = 40;

const T = {
  lightsOn: { en: 'Lights on', fr: 'Allumées', de: 'Eingeschaltet', es: 'Encendidas' },
  online: { en: 'Reachable', fr: 'Joignables', de: 'Erreichbar', es: 'Accesibles' },
  on: {
    en: (b) => `On · ${b} %`,
    fr: (b) => `Allumée · ${b} %`,
    de: (b) => `An · ${b} %`,
    es: (b) => `Encendida · ${b} %`,
  },
  off: { en: 'Off', fr: 'Éteinte', de: 'Aus', es: 'Apagada' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  empty: {
    en: 'No Lepro light yet: check the integration configuration.',
    fr: 'Aucune lampe Lepro pour l’instant : vérifiez la configuration de l’intégration.',
    de: 'Noch keine Lepro-Lampe: Konfiguration der Integration prüfen.',
    es: 'Aún no hay luces Lepro: revise la configuración de la integración.',
  },
  more: {
    en: (n) => `And ${n} more light(s).`,
    fr: (n) => `Et ${n} autre(s) lampe(s).`,
    de: (n) => `Und ${n} weitere Lampe(n).`,
    es: (n) => `Y ${n} luz/luces más.`,
  },
  allOn: { en: 'All on', fr: 'Tout allumer', de: 'Alle an', es: 'Encender todo' },
  allOff: { en: 'All off', fr: 'Tout éteindre', de: 'Alle aus', es: 'Apagar todo' },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  sent: {
    en: (n) => `Command sent to ${n} light(s).`,
    fr: (n) => `Commande envoyée à ${n} lampe(s).`,
    de: (n) => `Befehl an ${n} Lampe(n) gesendet.`,
    es: (n) => `Orden enviada a ${n} luz/luces.`,
  },
  refreshed: {
    en: (n, o) => `${n} light(s), ${o} reachable.`,
    fr: (n, o) => `${n} lampe(s), ${o} joignable(s).`,
    de: (n, o) => `${n} Lampe(n), ${o} erreichbar.`,
    es: (n, o) => `${n} luz/luces, ${o} accesible(s).`,
  },
};

function lightRow(light) {
  const label =
    light.name.length > MAX_LABEL ? `${light.name.slice(0, MAX_LABEL - 1)}…` : light.name;
  if (!light.state.online) {
    return { label, icon: 'wifi-off', value: T.offline, color: WIDGET_COLORS.DANGER };
  }
  if (light.state.on) {
    return {
      label,
      icon: 'sun',
      value: translate(T.on, light.state.brightness),
      color: WIDGET_COLORS.SUCCESS,
    };
  }
  return { label, icon: 'moon', value: T.off, color: WIDGET_COLORS.NEUTRAL };
}

export const WIDGETS = {
  [LIGHTS_WIDGET]: {
    async get(service) {
      logger.debug(`onWidgetGet <- ${LIGHTS_WIDGET}`);
      const lights = service.lights();
      const buttons = [
        {
          type: 'button',
          label: T.refresh,
          icon: 'refresh-cw',
          style: 'secondary',
          action: { key: LIGHTS_ACTIONS.REFRESH },
        },
      ];
      if (lights.length === 0) {
        return {
          ttl_seconds: 300,
          components: [{ type: 'text', variant: 'body', text: T.empty }, ...buttons],
        };
      }
      const online = lights.filter((light) => light.state.online);
      const components = [
        {
          type: 'value',
          label: T.lightsOn,
          icon: 'sun',
          value: online.filter((light) => light.state.on).length,
          color: WIDGET_COLORS.PRIMARY,
        },
        {
          type: 'value',
          label: T.online,
          icon: 'wifi',
          value: `${online.length}/${lights.length}`,
          color: online.length === lights.length ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.WARNING,
        },
        { type: 'status', items: lights.slice(0, MAX_ROWS).map(lightRow) },
      ];
      if (lights.length > MAX_ROWS) {
        components.push({
          type: 'text',
          variant: 'caption',
          text: translate(T.more, lights.length - MAX_ROWS),
        });
      }
      components.push(
        {
          type: 'button',
          label: T.allOn,
          icon: 'sun',
          style: 'primary',
          action: { key: LIGHTS_ACTIONS.ALL_ON },
        },
        {
          type: 'button',
          label: T.allOff,
          icon: 'moon',
          style: 'secondary',
          action: { key: LIGHTS_ACTIONS.ALL_OFF, confirm: true },
        },
        ...buttons,
      );
      return { ttl_seconds: 300, components };
    },

    // The params come from the content above, never from user input.
    async action(service, { actionKey }) {
      logger.info(`onWidgetAction <- ${LIGHTS_WIDGET}.${actionKey}`);
      switch (actionKey) {
        case LIGHTS_ACTIONS.ALL_ON:
          return translate(T.sent, service.setAll(true));
        case LIGHTS_ACTIONS.ALL_OFF:
          return translate(T.sent, service.setAll(false));
        case LIGHTS_ACTIONS.REFRESH: {
          const { light_count: count, online_count: reachable } = await service.refresh();
          return translate(T.refreshed, count, reachable);
        }
        default:
          throw new Error(`Unknown widget action: ${actionKey}`);
      }
    },
  },
};
