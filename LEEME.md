# Predicciones automáticas para Twitch

Cada X minutos (15 por defecto, con ± al azar) se crea una predicción nativa de Twitch: cara o cruz, par o impar con 1 o 2 dados, o rojo, negro o 0 en la ruleta europea. El overlay enseña la tirada, con sonido, y la predicción se paga con ese resultado. Hecho para canales de colegas de Iker, igual que el [sub goal](../twitch-subgoal/LEEME.md).

- `overlay.html`: fuente de navegador en OBS, 600 × 420. **Lleva las predicciones** y pinta la ronda.
- `panel.html`: mando a distancia. Login de Twitch, configuración y botones. Se puede cerrar.
- `motor.js`: el ciclo (crear, cerrar, sortear, pagar), quién manda y la sesión cifrada. Lo usan los dos.
- `escena3d.js`: moneda, dados y ruleta en 3D, con three.js empaquetado. **No se edita**: sale de `fuente/escena3d.js`.
- `sonido.js`: sonidos fabricados con Web Audio, sin archivos.
- `comun.js`: configuración, guion de la tirada (`TIRADA`), Firebase, azar sin sesgo y reloj que no se frena.
- `index.html`: instrucciones para el streamer.

## Cómo funciona

1. Toca la siguiente ronda (`proxima`): si «solo en directo» está activado y el canal no lo está, se reintenta cada minuto.
2. `POST /helix/predictions` con 2 opciones (3 en la ruleta). La ronda se guarda en Firebase (`hogares/predic-<código>/ronda`).
3. Mientras está abierta, cada 5 s se leen los puntos apostados. Si alguien la cancela o la resuelve desde Twitch, se detecta.
4. Al acabar la ventana: `LOCKED`, se comprueba que está cerrada y **entonces** se sortea.
5. `PATCH RESOLVED` con la opción ganadora. Si falla, se reintenta cada 3 s; si ya estaba pagada, se da por buena.

**Quién manda.** Solo uno a la vez, el que renueva `mando` cada 5 s, por rango: overlay con sesión (2), panel con sesión (1), panel sin sesión (0, solo pruebas). Si el que manda calla 20 s, otro sigue la ronda donde iba. El panel no lanza nada si no manda: deja una `orden` y la cumple el que lo lleva.

**Sesión de Twitch.** El token se guarda en Firebase cifrado (AES-GCM). La llave va en la URL del overlay detrás de `#k=`, que no se envía a ningún servidor, y en el navegador del panel. Al volver a conectar no cambia la URL. Un overlay sin `#k=` (los de la versión 4) solo pinta.

**Animación y sonido** siguen el mismo guion, `TIRADA` en `comun.js`. Se paga 0,7 s después de `fin`. Sin WebGL se ve una versión sencilla.

**Ruleta.** Se sortea un número del 0 al 36 (`azar(37)`) y de él sale el color: 18 rojos, 18 negros y el 0. La animación se calcula hacia atrás para que esa casilla acabe delante con la bola dentro. En canales anteriores a la versión 6 viene apagada (`leerCfg`).

**Actualización sola (v7).** `VERSION` en `comun.js`: al abrir un panel nuevo se apunta en Firebase, y el overlay de OBS que lleve una menor se recarga solo cuando no hay ronda. Los overlays de antes de la v7 no saben hacerlo: el panel avisa y hay que refrescar la fuente a mano una vez.

**Conexión.** Se escucha por WebSocket con `firebase.js` (se genera desde `fuente/firebase.js`, igual que en `twitch-extensible`). No volver a EventSource: agota las ~6 conexiones por servidor del navegador.

## Cambiar cosas

- Al tocar un `.js`, sube el `?v=` de su `<script>` en panel.html y overlay.html.
- Para rehacer `escena3d.js`, en una carpeta aparte con `npm i three@0.188 esbuild` y una copia de `fuente/escena3d.js`:
  `npx esbuild escena3d.js --bundle --minify --format=iife --legal-comments=inline --outfile=salida.js`
- El login usa la app y la URL de redirección del sub goal (`.../subgoal/panel.html`), que reenvía aquí los `state` que empiezan por `predic-`. Los dos repos tienen que seguir en el mismo dominio.

## Probar en local

Configuración `twitch-prediccion` en `.claude/launch.json` (puerto 5661). `panel.html?simular=1` usa un Twitch de mentira que responde como la API real; la URL del overlay que da también lo lleva.
