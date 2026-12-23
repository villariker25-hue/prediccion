// ── Configuración ─────────────────────────────────────────────
// Misma app de Twitch que el sub goal, y también su URL de redirección: el
// panel del sub goal nos reenvía el login cuando el state empieza por "predic-".
const TWITCH_CLIENT_ID = "8uyxn74nabezc8vh2wku7g221rlydb";
const TWITCH_REDIRECT  = "https://villariker25-hue.github.io/subgoal/panel.html";

// Firebase: misma base que gastos-casa y el sub goal, apartado propio por
// código (hogares/predic-<código>). Solo guarda la ronda en curso, la
// configuración y el historial; el token de Twitch nunca sale del panel.
const FB_API_KEY = "AIzaSyDdB36I8wdRiHkBwOi-HqMnCd_CRBd2NAI";
const FB_DB      = "https://gastos-casa-2b557-default-rtdb.europe-west1.firebasedatabase.app";

const CFG_DEFECTO = {
  auto: true,            // lanzar predicciones solas
  intervalo: 15,         // minutos entre predicciones
  variacion: 3,          // ± minutos al azar para que no sea siempre igual
  ventana: 120,          // segundos con las apuestas abiertas (Twitch: 30–1800)
  soloEnDirecto: true,   // no lanzar si el canal no está en directo
  conMoneda: true, conDados: true, conRuleta: true,   // qué juegos entran
  orden: "turnos",       // "turnos" | "azar"
  numDados: 2,           // 1 o 2; par/impar es sobre la suma
  tituloMoneda: "¿Cara o cruz?",
  tituloDados: "¿Los dados salen par o impar?",
  tituloRuleta: "¿Rojo, negro o 0?",
  c1: "#9146ff",
  c2: "#ff4fd8",
  escala: 100,
  volumen: 70,           // sonido de la moneda y los dados (0 = apagado)
};

// Guion de cada tirada, en segundos. Lo siguen a la vez la animación y el sonido.
// botes = [momento, fuerza del golpe].
const TIRADA = {
  moneda: { lanza: .35, vueltas: 13, suelo: 2.3, botes: [[2.3, 1], [2.72, .55], [2.96, .3], [3.08, .18]],
            asienta: 3.1, quieta: 3.72, levanta: 3.85, fin: 4.5 },
  dados:  { lanza: .4, retraso: .17, botes: [[1.0, 1], [1.55, .65], [1.93, .42], [2.2, .26], [2.38, .15], [2.5, .08]],
            levanta: 3.2, fin: 4.0 },
  // La bola corre por el borde, cae, salta de casilla en casilla y se queda en la última.
  ruleta: { vueltas: 10, baja: 4.9, botes: [[5.4, 1], [5.82, .75], [6.16, .55], [6.42, .38], [6.62, .24], [6.76, .14]],
            acerca: 6.7, fin: 8.0 },
};

// Las dos opciones de cada juego, en el orden en que se crean en Twitch.
const OPCIONES = {
  moneda: ["Cara", "Cruz"],
  dados: ["Par", "Impar"],
  ruleta: ["Rojo", "Negro", "0"],
};
const JUEGOS = Object.keys(OPCIONES);

// Ruleta europea: los números en el orden en que van en la rueda, en el sentido del reloj.
const RUEDA = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const ROJOS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const colorRuleta = n => n === 0 ? 2 : ROJOS.includes(n) ? 0 : 1;      // posición en OPCIONES.ruleta
const COLORES_RULETA = ["#e0233b", "#34343f", "#12a150"];

// Mezcla lo guardado con los valores por defecto. Hasta la versión 5 el juego iba en un solo
// campo ("juegos"): se respeta lo que hubiera, y la ruleta queda apagada hasta que la activen.
function leerCfg(guardada) {
  const g = guardada || {}, c = Object.assign({}, CFG_DEFECTO, g), v = g.juegos;
  if (v) {
    if (g.conMoneda === undefined) c.conMoneda = v !== "dados";
    if (g.conDados === undefined) c.conDados = v !== "moneda";
    if (g.conRuleta === undefined) c.conRuleta = false;
    if (g.orden === undefined) c.orden = v === "azar" ? "azar" : "turnos";
  }
  return c;
}

// ── Código del apartado ──────────────────────────────────────
function codigoDeUrl() {
  const c = new URLSearchParams(location.search).get("c") || "";
  return /^[a-z0-9]{8,32}$/.test(c) ? c : "";
}

function codigoNuevo() {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, b => abc[b % abc.length]).join("");
}

function urlBase() {
  return location.href.split(/[?#]/)[0].replace(/[^/]*$/, "");
}

// Entero aleatorio en [0, n) sin sesgo, con el generador del sistema.
function azar(n) {
  const limite = Math.floor(0x100000000 / n) * n;
  const caja = new Uint32Array(1);
  do crypto.getRandomValues(caja); while (caja[0] >= limite);
  return caja[0] % n;
}

// Como setInterval, pero el reloj va en un worker: con la ventana tapada o
// minimizada, Chrome frena los de la página hasta una vez por minuto.
function cadaRato(ms, fn) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: "text/javascript" }));
    const w = new Worker(url);
    let alternativa = null;
    w.onmessage = fn;
    w.onerror = () => { alternativa = alternativa || setInterval(fn, ms); };
    return w;
  } catch { return setInterval(fn, ms); }
}

// ── Firebase por REST (sesión anónima) ───────────────────────
async function tokenFirebase(forzar = false) {
  const guardado = JSON.parse(localStorage.getItem("predic_fb") || "null");
  if (!forzar && guardado && Date.now() < guardado.caduca) return guardado.token;
  const a = await (await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" + FB_API_KEY,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }
  )).json();
  const nuevo = { token: a.idToken,
                  caduca: Date.now() + (parseInt(a.expiresIn || "3600", 10) - 300) * 1000 };
  localStorage.setItem("predic_fb", JSON.stringify(nuevo));
  return nuevo.token;
}

async function nube(codigo, metodo, sub = "", cuerpo = null, reintento = false) {
  const t = await tokenFirebase();
  const r = await fetch(`${FB_DB}/hogares/predic-${codigo}${sub}.json?auth=${t}`,
    { method: metodo, body: cuerpo === null ? undefined : JSON.stringify(cuerpo) });
  if (r.status === 401 && !reintento) {
    await tokenFirebase(true);                 // token caducado: renovar una vez
    return nube(codigo, metodo, sub, cuerpo, true);
  }
  if (!r.ok) throw new Error("Firebase " + r.status);
  return r.json();
}

// Escucha en directo el apartado (streaming REST con EventSource).
// alCambiar(estado) se llama con el estado completo tras cada cambio.
function escuchar(codigo, alCambiar, alEstado = () => {}) {
  let estado = {}, fuente = null, turno = 0;
  let ultimaSenal = Date.now(), abiertaEn = 0;

  function aplicar(ruta, datos, esPatch) {
    if (esPatch) {                 // un patch son varios "put" bajo la ruta
      for (const [k, v] of Object.entries(datos || {})) aplicar(ruta + "/" + k, v, false);
      return;
    }
    const partes = ruta.split("/").filter(Boolean);
    if (!partes.length) { estado = datos || {}; return; }
    let nodo = estado;
    for (const p of partes.slice(0, -1)) nodo = nodo[p] = (nodo[p] && typeof nodo[p] === "object") ? nodo[p] : {};
    const ult = partes[partes.length - 1];
    if (datos === null) delete nodo[ult];
    else nodo[ult] = datos;
  }

  async function abrir(forzar) {
    const mio = ++turno;
    ultimaSenal = abiertaEn = Date.now();
    if (fuente) fuente.close();
    let t;
    try { t = await tokenFirebase(forzar); } catch { return alEstado(false); }    // lo reintenta el vigilante
    if (mio !== turno) return;
    const f = fuente = new EventSource(`${FB_DB}/hogares/predic-${codigo}.json?auth=${t}`);
    f.onopen = () => { ultimaSenal = Date.now(); alEstado(true); };
    f.onerror = () => alEstado(false);
    f.addEventListener("keep-alive", () => ultimaSenal = Date.now());
    for (const tipo of ["put", "patch"]) {
      f.addEventListener(tipo, e => {
        ultimaSenal = Date.now();
        const m = JSON.parse(e.data);
        aplicar(m.path, m.data, tipo === "patch");
        alCambiar(estado);
      });
    }
    f.addEventListener("auth_revoked", () => abrir(true));
    f.addEventListener("cancel", () => { ultimaSenal = 0; });
  }

  abrir(false);
  // Vigilante: Firebase da señales cada 30 s. Si calla (wifi caído, PC suspendido),
  // se abre de nuevo. Y cada 50 min se renueva, porque el token dura 1 h.
  cadaRato(5000, () => {
    const callada = Date.now() - ultimaSenal > 75000, cerrada = !fuente || fuente.readyState === 2;
    if (Date.now() - abiertaEn > 50 * 60 * 1000) abrir(true);
    else if (callada || (cerrada && Date.now() - abiertaEn > 10000)) abrir(cerrada);
  });
}
