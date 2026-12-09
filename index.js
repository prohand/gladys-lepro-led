// -----------------------------------------------------------------------------
// Entry point of the Lepro LED integration for Gladys Assistant.
//
// SDK wiring only: every handler is registered BEFORE connect(), and the work
// lives in src/service.js (cloud session <-> Gladys). The SDK reads the
// GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and GLADYS_INTEGRATION_SELECTOR
// variables the Gladys supervisor gives the container.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { ACTIONS } from './src/actions.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { LeproService } from './src/service.js';
import { WIDGETS } from './src/widgets.js';

const gladys = new GladysIntegration();
const service = new LeproService(gladys);

// Discovery: re-read the light list from the Lepro cloud, then publish it.
gladys.onScanRequest(async () => {
  if (service.started) {
    await service.cloud.refreshDevices();
  }
  await service.publishDevices();
});

// A light feature changed from Gladys (dashboard, scene, voice...).
gladys.onSetValue((device, feature, value) => service.setValue(device, feature, value));

// Configuration screen buttons (manifest `actions`).
for (const [key, handler] of Object.entries(ACTIONS)) {
  gladys.onAction(key, (fields) => handler(service, { fields, config: service.config }));
}

// Scene actions (manifest `scene_actions`). The scene triggers need no
// handler: the service fires them with publishSceneEvent.
for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(key, (fields) => handler(service, { fields }));
}

// Dashboard widgets (manifest `widgets`).
for (const [key, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(key, (request) => widget.get(service, request));
  gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
    widget.action(service, { actionKey, params, settings }),
  );
}

// New credentials or settings: start a fresh cloud session.
gladys.onConfigUpdated((config) => service.start(config));

// Every (re)connection to Gladys resynchronizes: everything is published
// again, the cloud session restarted only when the configuration changed.
gladys.on('connected', async () => {
  try {
    await service.resync(await gladys.getConfig());
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
  }
});

gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  service.stop();
});

logger.info('Starting the Lepro LED integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
