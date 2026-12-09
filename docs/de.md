# Lepro LED

Steuern Sie Ihre **Lepro LED**-Lampen und -Streifen aus Gladys über die Lepro-Cloud: Ein/Aus, Helligkeit, Farbe, Farbtemperatur des Weißlichts und, bei den Streifen, animierte Effekte. Der Zustand jeder Lampe (auch wenn er in der Lepro-App oder per Fernbedienung geändert wird) erscheint in Echtzeit in Gladys.

> Integration eines Drittanbieters, nicht mit Lepro verbunden.

## Installation

1. Öffnen Sie in Gladys **Integrationen**, dann den Store der externen Integrationen.
2. Suchen Sie **Lepro LED** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration:

- **E-Mail** und **Passwort**: das Konto der Lepro-App (mit dem Ihre Lampen gekoppelt sind).
- **Region**: lassen Sie **Automatisch**, die Integration fragt die Lepro-Cloud, wo das Konto liegt. Wählen Sie sie nur dann von Hand (Europa, Vereinigte Staaten, Nordamerika, Ferner Osten), wenn die automatische Wahl fehlschlägt.
- **MQTT-Client-Schlüssel**: siehe unten. Zunächst leer lassen.
- **Aktualisierungsintervall**: wie oft Lampenliste und Online-Status neu gelesen werden (standardmäßig 300 s). Die Zustände selbst kommen in Echtzeit.

Speichern Sie und klicken Sie auf **Verbindung testen**: die Meldung nennt die Anzahl der gefundenen Lampen.

### Der MQTT-Client-Schlüssel

Die Lampen werden über den MQTT-Server von Lepro gesteuert, der nur Clients mit dem privaten Schlüssel der offiziellen Lepro-App annimmt. Liefert die Lepro-Cloud diesen Schlüssel, ist nichts zu tun. Andernfalls werden die Lampen zwar aufgelistet, sind aber nicht steuerbar, und der Verbindungsstatus meldet, dass **der MQTT-Client-Schlüssel fehlt**: fügen Sie den Schlüssel (PEM-Text, `-----BEGIN ... PRIVATE KEY-----`) in das Feld ein, notfalls in einer Zeile. Dieser Schlüssel wird nicht mit der Integration verteilt.

## Lampen

Öffnen Sie **Geräte** → **Entdecken**: alle Lampen des Lepro-Kontos werden aufgelistet. Fügen Sie die gewünschten hinzu. Jede Lampe bietet:

- **Ein/Aus**;
- **Helligkeit** (0–100 %);
- **Farbe**: bei einer Lampe schaltet Weiß oder eine sehr blasse Farbe auf die weißen LEDs um;
- **Farbtemperatur** (2700–6500 K), für die Lampen und die Streifen mit Weißkanal (S2).

Ein Abzeichen zeigt, ob jede Lampe über die Cloud erreichbar ist.

## Szenen und Dashboards

**Szenen-Auslöser**

- **Lepro-Lampe offline**: eine Lampe antwortet nicht mehr (Stromausfall, WLAN weg). Auf eine Lampe filtern oder für alle leer lassen; der Name der Lampe steht als Variable bereit.
- **Lepro-Lampe wieder online**: die Lampe antwortet wieder.

**Szenen-Aktionen**

- **Lepro-Streifeneffekt setzen**: spielt einen Effekt (Atmen, Verlauf, Uhrzeigersinn, Welle, Laser…) auf einem Streifen mit der gewählten Geschwindigkeit ab. Die Ausgabe **Effekt angewendet** ist bei einer Lampe falsch (Lampen haben keine Effekte).
- **Lepro-Lampen aktualisieren**: liest Lampenliste und alle Zustände neu. Ausgaben: Anzahl der Lampen, erreichbare Lampen.

Die üblichen Szenen-Aktionen von Gladys (einschalten, Helligkeit, Farbe…) funktionieren mit Lepro-Lampen wie mit jeder Lampe.

**Dashboard-Widget**

- **Lepro-Lampen**: eingeschaltete und erreichbare Lampen, Zustand jeder Lampe (an mit Helligkeit, aus, offline) und die Tasten **Alle an**, **Alle aus** und **Aktualisieren**.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-lepro-led/issues).
