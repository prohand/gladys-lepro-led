# Lepro LED

Control Lepro LED bulbs and strips from Gladys through the Lepro cloud: on/off, brightness, color, white color temperature, strip effects, real-time state and online/offline scene triggers.

_Pilotez les ampoules et rubans Lepro LED depuis Gladys via le cloud Lepro._

> Third-party integration, not affiliated with Lepro. The protocol was written from the documented behaviour of the community Home Assistant integration [Sanji78/lepro_led](https://github.com/Sanji78/lepro_led); no code or file of it is reused.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-lepro-led/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Lepro LED** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Architecture

```
index.js                SDK wiring only
src/service.js          cloud session <-> Gladys (discovery, states, triggers, commands)
src/lepro/api.js        Lepro REST API (login, profile, homes, devices)
src/lepro/mqtt.js       minimal MQTT 3.1.1 client over TLS (no dependency)
src/lepro/protocol.js   light properties d1..d60 <-> Gladys values, command builders
src/lepro/cloud.js      Lepro session: REST + broker, light states
src/devices/            Gladys light device (features, commands)
src/scenes.js           scene actions: set_effect, refresh_lights
src/widgets.js          dashboard widget: lepro_lights
src/actions.js          Configuration button: test_connection
```

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-lepro-led · Open in a codespace: https://codespaces.new/prohand/gladys-lepro-led

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-lepro-led:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
