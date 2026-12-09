# Security policy

## Supported versions

Only the latest release of the Lepro LED integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-lepro-led/security)
of this repository, then **Report a vulnerability**.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords, keys and addresses first).

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## Secrets handled by the integration

The integration stores your Lepro account password and, when you provide it,
the MQTT client key in the Gladys configuration (secret fields). It sends them
only to the Lepro cloud (HTTPS login, TLS connection to the Lepro MQTT broker),
keeps the Lepro session token and certificates in memory only, and never writes
any of them to the logs.

## Scope

In scope: the code of this repository and the Docker image it publishes.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
the Lepro cloud, its API, MQTT broker and lights (report to Lepro).
