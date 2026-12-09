# Lepro LED

Control your **Lepro LED** bulbs and strips from Gladys, through the Lepro cloud: on/off, brightness, color, white color temperature and, for the strips, animated effects. The state of every light (also when changed from the Lepro app or a remote) shows up in Gladys in real time.

> Third-party integration, not affiliated with Lepro.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Lepro LED** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

- **Email** and **Password**: the account of the Lepro mobile app (the one your lights are paired with).
- **Region**: leave **Automatic**, the integration asks the Lepro cloud where the account lives. Pick it by hand (Europe, United States, North America, Far East) only if the automatic choice fails.
- **MQTT client key**: see below. Leave it empty first.
- **Refresh interval**: how often the light list and the online status are re-read (300 s by default). The states themselves arrive in real time.

Save, then click **Test the connection**: the message tells how many lights were found.

### The MQTT client key

The lights are driven through the Lepro MQTT server, which only accepts clients holding the private key of the official Lepro app. When the Lepro cloud provides that key, nothing is needed. Otherwise the lights are listed but cannot be controlled, and the connection status says **the MQTT client key is missing**: paste the key (PEM text, `-----BEGIN ... PRIVATE KEY-----`) in the field, on one line if needed. This key is not distributed with the integration.

## Lights

Open **Devices** → **Discover**: every light of the Lepro account is listed. Add the ones you want. Each light offers:

- **Power** (on/off);
- **Brightness** (0–100 %);
- **Color**: on a bulb, white or a very pale color switches to the white LEDs;
- **Color temperature** (2700–6500 K), for the bulbs and the strips with a white channel (S2).

A badge shows whether each light is reachable through the cloud.

## Scenes and dashboards

**Scene triggers**

- **Lepro light offline**: a light stopped answering (power cut, Wi-Fi lost). Filter on one light or leave empty for all; the light name is available as a variable.
- **Lepro light back online**: the light answers again.

**Scene actions**

- **Set a Lepro strip effect**: plays an effect (breath, gradient, clockwise, wave, laser…) on a strip, at a chosen speed. Output **Effect applied** is false for a bulb (bulbs have no effects).
- **Refresh the Lepro lights**: re-reads the light list and every state. Outputs: number of lights, reachable lights.

The usual Gladys scene actions (turn on, set brightness, color…) work on Lepro lights like on any light.

**Dashboard widget**

- **Lepro lights**: lights on, reachable lights, the state of each light (on with its brightness, off, offline) and **All on**, **All off** and **Refresh** buttons.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-lepro-led/issues).
