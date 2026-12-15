# Predicciones automáticas para Twitch

Cada X minutos (15 por defecto, con ± al azar) se crea una predicción nativa de Twitch: cara o cruz, o par o impar con 1 o 2 dados. El overlay enseña la tirada y el panel resuelve la predicción con ese resultado. Hecho para canales de colegas de Iker, igual que el [sub goal](../twitch-subgoal/LEEME.md).

- `panel.html`: dock de OBS. Lleva el temporizador, crea, cierra, tira y resuelve las predicciones (Helix `predictions`, scope `channel:manage:predictions`).
- `overlay.html`: fuente de navegador, 600 × 420. Solo es visible durante una ronda: apuestas en directo, moneda o dados en 3D y resultado.
- `index.html`: instrucciones para el streamer.
- `comun.js`: configuración, Firebase y azar sin sesgo (`crypto.getRandomValues`).

## Cómo funciona

1. Toca la siguiente ronda (`proxima`): si «solo en directo» está activado y el canal no lo está, se reintenta cada minuto.
2. `POST /helix/predictions` con 2 opciones y la ventana de apuestas configurada. Se guarda la ronda en Firebase (`hogares/predic-<código>/ronda`).
3. Mientras está abierta, cada 5 s se leen los puntos apostados para el overlay. Si el streamer la cancela desde Twitch, se detecta.
4. Al acabar la ventana: `LOCKED`, y **entonces** se decide el resultado. Se escribe `fase: tirando` y el overlay anima la tirada (unos 4,6 s).
5. `PATCH RESOLVED` con la opción ganadora. Se guarda en el historial y se programa la siguiente.

- Solo un panel manda: el que renueva `mando` cada 5 s. Si hay otro abierto, enseña un botón para tomar el control.
- Si el panel se recarga a mitad de ronda, sigue donde iba: todo está en Firebase.
- Si Twitch da error al crear (por ejemplo, ya hay otra predicción abierta), se reintenta en 1 minuto.

## Puesta en marcha

1. Publicado en GitHub Pages: repo `villariker25-hue/prediccion`.
2. En Twitch no hay que registrar nada más: usa la app del sub goal y su misma URL de redirección
   (`.../subgoal/panel.html`). Ese panel reconoce el login de predicciones (`state` que empieza por `predic-`) y lo reenvía aquí.
   Por eso los dos repos tienen que seguir publicados en el mismo dominio.
3. Mandar `https://villariker25-hue.github.io/prediccion/` al streamer.

Al cambiar `comun.js`, sube el `?v=` de su `<script>` en panel.html y overlay.html para que OBS no use la versión en caché.

## Probar en local

Configuración `twitch-prediccion` en `.claude/launch.json` (puerto 5661). Con `panel.html?simular=1` se usa un Twitch de mentira que responde como la API real, con apuestas que van entrando: sirve para ver el ciclo entero sin cuenta.
