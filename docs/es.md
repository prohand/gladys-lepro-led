# Lepro LED

Controle sus bombillas y tiras **Lepro LED** desde Gladys a través de la nube Lepro: encendido/apagado, brillo, color, temperatura del blanco y, en las tiras, efectos animados. El estado de cada luz (también cuando cambia desde la app Lepro o un mando) aparece en Gladys en tiempo real.

> Integración de terceros, sin relación con Lepro.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Lepro LED** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

- **Correo electrónico** y **Contraseña**: la cuenta de la aplicación móvil Lepro (la que tiene vinculadas sus luces).
- **Región**: deje **Automático**, la integración pregunta a la nube Lepro dónde está la cuenta. Elíjala a mano (Europa, Estados Unidos, Norteamérica, Lejano Oriente) solo si la elección automática falla.
- **Clave de cliente MQTT**: vea más abajo. Déjela vacía al principio.
- **Intervalo de actualización**: cada cuánto se vuelven a leer la lista de luces y su conexión (300 s por defecto). Los estados llegan en tiempo real.

Guarde y haga clic en **Probar la conexión**: el mensaje indica cuántas luces se encontraron.

### La clave de cliente MQTT

Las luces se controlan a través del servidor MQTT de Lepro, que solo acepta clientes con la clave privada de la aplicación Lepro oficial. Cuando la nube Lepro proporciona esa clave, no hay nada que hacer. Si no, las luces aparecen pero no se pueden controlar, y el estado de conexión indica que **falta la clave de cliente MQTT**: pegue la clave (texto PEM, `-----BEGIN ... PRIVATE KEY-----`) en el campo, en una sola línea si hace falta. Esta clave no se distribuye con la integración.

## Luces

Abra **Dispositivos** → **Descubrir**: aparecen todas las luces de la cuenta Lepro. Añada las que quiera. Cada luz ofrece:

- **Encendido/apagado**;
- **Brillo** (0–100 %);
- **Color**: en una bombilla, el blanco o un color muy pálido pasa a los LED blancos;
- **Temperatura de color** (2700–6500 K), para las bombillas y las tiras con canal blanco (S2).

Una insignia indica si cada luz es accesible a través de la nube.

## Escenas y paneles

**Disparadores de escena**

- **Luz Lepro sin conexión**: una luz dejó de responder (corte de luz, Wi-Fi perdido). Filtre por una luz o déjelo vacío para todas; el nombre de la luz está disponible como variable.
- **Luz Lepro de nuevo en línea**: la luz vuelve a responder.

**Acciones de escena**

- **Activar un efecto de tira Lepro**: reproduce un efecto (respiración, degradado, sentido horario, onda, láser…) en una tira, a la velocidad elegida. La salida **Efecto aplicado** es falsa para una bombilla (las bombillas no tienen efectos).
- **Actualizar las luces Lepro**: vuelve a leer la lista de luces y todos los estados. Salidas: número de luces, luces accesibles.

Las acciones de escena habituales de Gladys (encender, ajustar brillo, color…) funcionan con las luces Lepro como con cualquier luz.

**Widget de panel**

- **Luces Lepro**: luces encendidas, luces accesibles, estado de cada luz (encendida con su brillo, apagada, sin conexión) y botones **Encender todo**, **Apagar todo** y **Actualizar**.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio GitHub](https://github.com/prohand/gladys-lepro-led/issues).
