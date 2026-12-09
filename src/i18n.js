// -----------------------------------------------------------------------------
// User-facing texts shown by the code (action messages, connection status,
// widget content), in the four languages of the manifest. Gladys picks the
// user's language from these `{ en, fr, de, es }` objects, `en` as fallback.
// -----------------------------------------------------------------------------

export const TEXTS = {
  missingCredentials: {
    en: 'Enter your Lepro account email and password.',
    fr: 'Saisissez l’e-mail et le mot de passe de votre compte Lepro.',
    de: 'Geben Sie die E-Mail-Adresse und das Passwort Ihres Lepro-Kontos ein.',
    es: 'Introduzca el correo y la contraseña de su cuenta Lepro.',
  },
  loginRefused: {
    en: 'The Lepro cloud refused the account: check the email, password and region.',
    fr: 'Le cloud Lepro refuse le compte : vérifiez l’e-mail, le mot de passe et la région.',
    de: 'Die Lepro-Cloud lehnt das Konto ab: E-Mail, Passwort und Region prüfen.',
    es: 'La nube Lepro rechaza la cuenta: revise el correo, la contraseña y la región.',
  },
  cloudUnreachable: {
    en: 'The Lepro cloud cannot be reached, retrying later.',
    fr: 'Le cloud Lepro est injoignable, nouvel essai plus tard.',
    de: 'Die Lepro-Cloud ist nicht erreichbar, neuer Versuch später.',
    es: 'No se puede contactar con la nube Lepro, se reintentará más tarde.',
  },
  missingKey: {
    en: 'Lights listed, but the MQTT client key is missing: they cannot be controlled yet.',
    fr: 'Lampes listées, mais la clé client MQTT manque : impossible de les piloter.',
    de: 'Lampen gefunden, aber der MQTT-Client-Schlüssel fehlt: keine Steuerung möglich.',
    es: 'Luces encontradas, pero falta la clave de cliente MQTT: aún no se pueden controlar.',
  },
  brokerDown: {
    en: 'Connected to the Lepro cloud, waiting for the MQTT broker.',
    fr: 'Connecté au cloud Lepro, en attente du serveur MQTT.',
    de: 'Mit der Lepro-Cloud verbunden, warte auf den MQTT-Broker.',
    es: 'Conectado a la nube Lepro, esperando al servidor MQTT.',
  },
};

/**
 * Same text in the four languages, built from one template per language.
 * @param {{ en: Function, fr: Function, de: Function, es: Function }} templates
 */
export function translate(templates, ...args) {
  return Object.fromEntries(
    Object.entries(templates).map(([lang, template]) => [lang, template(...args)]),
  );
}
