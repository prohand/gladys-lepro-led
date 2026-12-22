# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-09

### Added

- First version of the Lepro LED integration, created from the Gladys JavaScript template.
- Lepro account login (email, password, automatic or chosen region) and discovery of every bulb and strip of the account.
- Light control through the Lepro cloud MQTT broker: on/off, brightness, color and, for the lights with a white channel, color temperature.
- Real-time state of every light, including the changes made from the Lepro app, and a cloud/unreachable badge per light.
- Scene triggers `light_offline` and `light_online`, scene actions `set_effect` (strip effects) and `refresh_lights`.
- Dashboard widget `lepro_lights`: lights on, reachable lights, state of each light, all on / all off / refresh buttons.
- Configuration button `test_connection`, and user documentation in English, French, German and Spanish.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1, already the newest published).
- Manifest descriptions written for Lepro LED in English, French, German and Spanish; `transports` set to `cloud` only.

### Removed

- The template demo devices, the Open-Meteo weather example and their manifest entries, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-lepro-led/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-lepro-led/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-lepro-led/releases/tag/v1.1.0
