// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+).
//
// Each handler receives the RESOLVED fields (scene variables substituted,
// defaults applied, validated by the core) and resolves the declared
// `outputs`. Throwing fails this action only: the scene logs it and goes on.
// No scene event is ever fired as a consequence of an action (a scene bound
// to it would loop through the integration).
//
// The scene TRIGGERS (`light_offline`, `light_online`) are fired by the
// service when a light changes state, see src/service.js.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  // Strip effect (breath, gradient, wave...). The bulbs have none: `applied`
  // tells the scene author, instead of failing the scene.
  async set_effect(service, { fields }) {
    logger.info(`Scene action set_effect <- ${fields.device} ${fields.effect}`);
    const applied = service.setEffect(fields.device, fields.effect, Number(fields.speed ?? 50));
    return { applied };
  },

  // Re-read the light list and every light state now.
  async refresh_lights(service) {
    logger.info('Scene action refresh_lights');
    return service.refresh();
  },
};
