// ── Motor de las predicciones ────────────────────────────────
// Lo usan el overlay (en OBS) y el panel. Solo uno manda a la vez, por rango:
//   2 = overlay con sesión de Twitch · 1 = panel con sesión · 0 = panel sin sesión (solo pruebas)
// Los demás escuchan. El panel pide cosas dejando una "orden" en Firebase.

const TW_SCOPE = "channel:manage:predictions";
const esperaTirada = juego => TIRADA[juego].fin * 1000 + 700;   // ms hasta pagar: que acabe la animación
const VENTANA_PRUEBA = 10;       // s de "apuestas" en la prueba sin Twitch
const MANDO_CADUCA = 20000;      // sin latido durante este tiempo, otro puede tomar el control

// ── La sesión de Twitch viaja cifrada por Firebase ──
// La llave solo está en la URL del overlay (detrás de la #, que no se envía a
// ningún servidor) y en el navegador del panel.
const aB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64 = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const claveNueva = () => aB64(crypto.getRandomValues(new Uint8Array(32)));
const claveValida = k => /^[\w-]{43}$/.test(k || "") ? k : "";
const importarClave = k => crypto.subtle.importKey("raw", deB64(k), "AES-GCM", false, ["encrypt", "decrypt"]);
const huellaClave = async k => aB64(await crypto.subtle.digest("SHA-256", deB64(k))).slice(0, 10);

async function cifrarSesion(clave, tw) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await importarClave(clave),
    new TextEncoder().encode(JSON.stringify(tw)));
  return { kid: await huellaClave(clave), iv: aB64(iv), datos: aB64(datos) };
}
async function descifrarSesion(clave, s) {
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(s.iv) }, await importarClave(clave), deB64(s.datos));
  return JSON.parse(new TextDecoder().decode(claro));
}

// null = Twitch dice que el token no vale; si no hay red, lanza error.
async function validarToken(token) {
  const r = await fetch("https://id.twitch.tv/oauth2/validate", { headers: { Authorization: "OAuth " + token } });
  if (r.status === 401) return null;
  if (!r.ok) throw new Error("Twitch " + r.status);
  const v = await r.json();
  if (!(v.scopes || []).includes(TW_SCOPE)) return null;
  return { token, id: v.user_id, login: v.login, caduca: Date.now() + (v.expires_in || 0) * 1000 };
}

function crearMotor({ codigo, clave = "", tipo, simular = false, alCambiar = () => {}, alConectar = () => {} }) {
  const miId = codigoNuevo();
  const esOverlay = tipo === "overlay";
  let estado = {}, cargado = false;
  let tw = simular ? { id: "sim", login: "simulado", token: "" } : null;
  let sesionLeida = "", claveAjena = false;
  const cfg = () => leerCfg(estado.cfg);

  // ── Guardar ──
  // El cambio se aplica aquí al momento, sin esperar a que vuelva de Firebase:
  // si tardase, el siguiente tic vería la fase antigua y repetiría el paso.
  async function guardar(cambios) {
    for (const [ruta, valor] of Object.entries(cambios)) {
      const partes = ruta.split("/"), ult = partes.pop();
      let nodo = estado;
      for (const p of partes) nodo = nodo[p] = nodo[p] || {};
      if (valor === null) delete nodo[ult]; else nodo[ult] = valor;
    }
    for (let intento = 0; intento < 3; intento++) {
      try { await nube(codigo, "PATCH", "", cambios); return true; }
      catch { await new Promise(ok => setTimeout(ok, 1000)); }
    }
    return false;
  }

  // ── Quién manda ──
  let mandoVisto = 0, mandoMarca = "", jefeDesde = 0, ultimoLatido = 0;
  const miRango = () => tw ? (esOverlay ? 2 : 1) : (esOverlay ? -1 : 0);
  function mirarMando() {
    const m = estado.mando, marca = m ? m.id + m.t : "";
    if (marca !== mandoMarca) {
      // La hora de llegada, no la del otro equipo: puede tener el reloj mal.
      mandoVisto = mandoMarca || !m ? Date.now() : Math.min(Date.now(), m.t);
      mandoMarca = marca;
    }
    if (!m || m.id !== miId) jefeDesde = 0;
    else if (!jefeDesde) jefeDesde = Date.now();
  }
  const mandoVivo = () => !!estado.mando && Date.now() - mandoVisto < MANDO_CADUCA;
  // Los 2,5 s dan tiempo a que otro que empezó a la vez se entere y se aparte.
  const soyJefe = () => mandoVivo() && jefeDesde > 0 && Date.now() - jefeDesde > 2500;
  function latir() {
    const ahora = Date.now(), rango = miRango();
    if (rango < 0) return;
    const mio = estado.mando && estado.mando.id === miId;
    const puedo = mio || !mandoVivo() || rango > (estado.mando.rango || 0);
    if (!puedo || ahora - ultimoLatido < (mio ? 5000 : 1500)) return;
    ultimoLatido = ahora;
    nube(codigo, "PATCH", "", { mando: { id: miId, t: ahora, rango, v: VERSION } }).catch(() => {});
  }

  // ── Sesión ──
  async function leerSesion() {
    if (simular || !clave) return;
    const s = estado.sesion, marca = s ? s.iv : "";
    if (marca === sesionLeida) return;
    sesionLeida = marca;
    tw = null;
    claveAjena = false;
    if (s) {
      try {
        if (s.kid !== await huellaClave(clave)) throw new Error("otra llave");
        const leida = await descifrarSesion(clave, s);
        if (sesionLeida === marca) tw = leida;
      } catch { if (sesionLeida === marca) claveAjena = true; }
    }
    alCambiar();
  }
  async function publicarSesion(nueva) {
    if (nueva) {
      const s = Object.assign(await cifrarSesion(clave, nueva), { login: nueva.login, caduca: nueva.caduca });
      return guardar({ sesion: s, sesionCaducada: null, error: null });
    }
    return guardar({ sesion: null, sesionCaducada: null });
  }
  function caducarSesion() {
    tw = null;
    // Si entre tanto han vuelto a conectar, la sesión nueva no se toca.
    if (estado.sesion && estado.sesion.iv === sesionLeida) guardar({ sesion: null, sesionCaducada: true });
    alCambiar();
  }
  async function revisarSesion() {        // Twitch pide validar cada hora
    if (simular || !tw) return;
    const de = sesionLeida;
    try { if (!await validarToken(tw.token) && de === sesionLeida) caducarSesion(); } catch { /* sin red */ }
  }

  // ── Twitch ──
  async function helix(ruta, metodo = "GET", cuerpo = null) {
    if (simular) return twitchFalso(ruta, metodo, cuerpo);
    if (!tw) throw new Error("Twitch sin conectar");
    const r = await fetch("https://api.twitch.tv/helix/" + ruta, {
      method: metodo, body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      headers: { "Authorization": "Bearer " + tw.token, "Client-Id": TWITCH_CLIENT_ID, "Content-Type": "application/json" },
    });
    if (r.status === 401) { caducarSesion(); throw Object.assign(new Error("sesión de Twitch caducada"), { status: 401 }); }
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`${datos.message || "sin explicación"} (error ${r.status})`), { status: r.status });
    return datos;
  }
  const cambiarPrediccion = (r, status, extra = {}) =>
    helix("predictions", "PATCH", { broadcaster_id: tw.id, id: r.id, status, ...extra });
  const consultar = async r => (await helix(`predictions?broadcaster_id=${tw.id}&id=${r.id}`)).data[0];

  // Twitch de mentira (?simular=1): mismas respuestas que la API real.
  function twitchFalso(ruta, metodo, cuerpo) {
    const falsas = JSON.parse(localStorage.getItem("predic_sim") || "{}");
    let p = null;
    if (ruta.startsWith("streams")) return { data: [{ type: "live" }] };
    if (metodo === "POST") {
      const id = "sim-" + codigoNuevo();
      p = falsas[id] = { id, status: "ACTIVE",
        outcomes: cuerpo.outcomes.map((o, i) => ({ id: id + "-" + i, title: o.title, channel_points: 0, users: 0 })) };
    } else if (metodo === "PATCH") {
      p = falsas[cuerpo.id];
      if (!p || ["RESOLVED", "CANCELED"].includes(p.status)) throw Object.assign(new Error("prediction event has already ended"), { status: 400 });
      p.status = cuerpo.status;
      if (cuerpo.winning_outcome_id) p.winning_outcome_id = cuerpo.winning_outcome_id;
    } else {
      p = falsas[new URLSearchParams(ruta.split("?")[1]).get("id")];
      if (p && p.status === "ACTIVE") for (const o of p.outcomes) {
        const nuevos = azar(4);
        o.users += nuevos;
        o.channel_points += nuevos * (50 + azar(950));
      }
    }
    localStorage.setItem("predic_sim", JSON.stringify(falsas));
    return { data: p ? [p] : [] };
  }

  // ── Ciclo ──
  let ocupado = false, ultimaConsulta = 0, pausaHasta = 0, fallosPago = 0;
  const tiradas = {};            // lo ya sorteado: una ronda nunca se sortea dos veces

  function rondaEnCurso() {
    const r = estado.ronda;
    return r && (r.fase === "abierta" || r.fase === "tirando") ? r : null;
  }
  function calcularProxima(c = cfg()) {
    const v = (c.variacion || 0) * 60000;
    return Date.now() + Math.max(30000, c.intervalo * 60000 + (v ? azar(2 * v + 1) - v : 0));
  }
  function elegirJuego(c) {
    const activos = [c.conMoneda && "moneda", c.conDados && "dados", c.conRuleta && "ruleta"].filter(Boolean);
    if (!activos.length) return "moneda";
    if (c.orden === "azar") return activos[azar(activos.length)];
    // Por turnos: el primero activo que venga detrás del último que salió.
    const desde = JUEGOS.indexOf(estado.ultimoJuego);
    return activos.find(j => JUEGOS.indexOf(j) > desde) || activos[0];
  }
  function anotar(campo, texto) {        // solo escribe si cambia
    if ((estado[campo] || null) !== (texto || null)) return guardar({ [campo]: texto || null });
  }

  async function lanzar(juego, { prueba = false, aMano = false } = {}) {
    if (rondaEnCurso()) return;
    const c = cfg();
    if (!prueba && !tw) return anotar("error", "Conecta Twitch para lanzar predicciones.");
    if (!prueba && !aMano && c.soloEnDirecto && !(await helix("streams?user_id=" + tw.id)).data.length) {
      return guardar({ proxima: Date.now() + 60000, espera: "Canal sin directo: espera" });
    }
    juego = juego || elegirJuego(c);
    const opciones = OPCIONES[juego];
    const titulo = { moneda: c.tituloMoneda, dados: c.tituloDados, ruleta: c.tituloRuleta }[juego].slice(0, 45) || "¿Quién acierta?";
    const ventana = prueba ? VENTANA_PRUEBA : Math.min(1800, Math.max(30, c.ventana));
    let id = "prueba-" + codigoNuevo(), ids = opciones.map((_, i) => id + "-" + i);
    if (!prueba) {
      const p = (await helix("predictions", "POST", { broadcaster_id: tw.id, title: titulo, prediction_window: ventana,
        outcomes: opciones.map(o => ({ title: enTwitch(o) })) })).data[0];
      id = p.id;
      const igual = t => String(t).trim().toLowerCase();
      ids = opciones.map(o => (p.outcomes.find(x => igual(x.title) === igual(enTwitch(o))) || {}).id);
      if (ids.includes(undefined)) {             // sin saber cuál es cuál no se puede pagar: se devuelven los puntos
        await helix("predictions", "PATCH", { broadcaster_id: tw.id, id, status: "CANCELED" });
        throw new Error("ha cambiado el nombre de las opciones: " + p.outcomes.map(x => x.title).join(" / "));
      }
    }
    fallosPago = 0;
    await guardar({
      ronda: { id, juego, titulo, opciones, ids, prueba, numDados: c.numDados, fase: "abierta",
               inicio: Date.now(), fin: Date.now() + ventana * 1000,
               apuestas: opciones.map(() => ({ puntos: 0, usuarios: 0 })) },
      ultimoJuego: juego, espera: null, error: null,
    });
  }

  // Lee las apuestas. Devuelve la predicción, o null si ya había acabado por su cuenta.
  async function actualizarApuestas(r) {
    const p = await consultar(r);
    if (!p || p.status === "CANCELED" || p.status === "RESOLVED") {
      await terminar(r, { cancelada: true, manual: !!p && p.status === "RESOLVED" });
      return null;
    }
    const apuestas = r.ids.map(id => {
      const o = p.outcomes.find(x => x.id === id) || {};
      return { puntos: o.channel_points || 0, usuarios: o.users || 0 };
    });
    if (JSON.stringify(apuestas) !== JSON.stringify(r.apuestas)) await guardar({ "ronda/apuestas": apuestas });
    return p;
  }

  async function tirar(r) {
    if (!r.prueba) {
      try { await cambiarPrediccion(r, "LOCKED"); }
      catch (e) { if (e.status === 401) throw e; /* suele ser que Twitch ya la cerró al acabar el tiempo */ }
      const p = await actualizarApuestas(r);
      if (!p) return;
      if (p.status !== "LOCKED") throw new Error("las apuestas siguen abiertas en Twitch");
    }
    // El resultado se decide ahora, con las apuestas ya cerradas.
    let tirada = tiradas[r.id];
    if (!tirada) {
      if (r.juego === "moneda") {
        const lado = azar(2);
        tirada = { lado, gana: lado };
      } else if (r.juego === "ruleta") {
        const numero = azar(37);
        tirada = { numero, gana: colorRuleta(numero) };
      } else {
        const dados = Array.from({ length: r.numDados || 1 }, () => 1 + azar(6));
        tirada = { dados, gana: dados.reduce((a, b) => a + b, 0) % 2 };   // opción 0 = Par
      }
      tiradas[r.id] = tirada;
    }
    await guardar({ "ronda/fase": "tirando", "ronda/tirada": tirada, "ronda/tiradaEn": Date.now() });
  }

  async function resolver(r) {
    let fallo = "";
    if (!r.prueba) {
      const ganador = r.ids[r.tirada.gana];
      try { await cambiarPrediccion(r, "RESOLVED", { winning_outcome_id: ganador }); }
      catch (e) {
        // ¿Ya estaba pagada (un aviso que se perdió, o alguien desde Twitch)?
        const p = e.status === 401 ? null : await consultar(r).catch(() => null);
        const pagada = p && p.status === "RESOLVED" && p.winning_outcome_id === ganador;
        if (!pagada && p && (p.status === "RESOLVED" || p.status === "CANCELED"))
          return terminar(r, { cancelada: true, manual: p.status === "RESOLVED" });
        if (!pagada && (e.status === 401 || ++fallosPago < 60)) throw e;      // se reintenta: hay puntos en juego
        if (!pagada) fallo = "No se pudo pagar en Twitch: " + e.message + ". Resuélvela a mano desde el canal.";
      }
    }
    fallosPago = 0;
    await terminar(r, {});
    await anotar("error", fallo);
  }

  async function terminar(r, { cancelada = false, manual = false }) {
    const ahora = Date.now();
    const cambios = {
      "ronda/fase": cancelada ? "cancelada" : "resultado",
      "ronda/resueltaEn": ahora,
      ["historial/" + ahora]: {
        t: ahora, juego: r.juego, prueba: !!r.prueba, cancelada, manual,
        puntos: (r.apuestas || []).reduce((s, a) => s + (a.puntos || 0), 0),
        gana: cancelada ? null : r.opciones[r.tirada.gana],
        dados: (!cancelada && r.tirada.dados) || [],
        numero: !cancelada && r.juego === "ruleta" ? r.tirada.numero : null,
      },
    };
    for (const viejo of Object.keys(estado.historial || {}).sort().slice(0, -40)) cambios["historial/" + viejo] = null;
    if (!r.prueba || !estado.proxima || estado.proxima < ahora) cambios.proxima = calcularProxima();
    await guardar(cambios);
  }

  async function atender(orden) {
    await guardar({ orden: null });
    const r = rondaEnCurso();
    if (orden.que === "cancelar") {
      if (!r || r.fase !== "abierta") return;
      if (!r.prueba) await cambiarPrediccion(r, "CANCELED");
      return terminar(r, { cancelada: true });
    }
    const [que, juego] = orden.que.split(":");
    if (que === "prueba") return lanzar(JUEGOS.includes(juego) ? juego : null, { prueba: true });
    if (JUEGOS.includes(que)) return lanzar(que, { aMano: true });
    return anotar("error", "OBS no conoce ese juego: actualiza la fuente del overlay.");
  }

  // Ejecuta un paso sin solapar con otro. Si falla, se apunta el error y se espera un poco.
  async function paso(fn) {
    if (ocupado) return;
    ocupado = true;
    try { await fn(); }
    catch (e) {
      const texto = String(e.message || e);
      pausaHasta = Date.now() + 3000;
      if (!rondaEnCurso()) await guardar({ proxima: Date.now() + 60000 });
      await anotar("error", /active prediction|already (active|has)/i.test(texto)
        ? "Ya hay una predicción abierta en el canal. Se volverá a intentar en 1 minuto."
        : (rondaEnCurso() ? "Fallo con Twitch, se reintenta solo: " : "No se ha podido lanzar. Twitch dice: ") + texto);
    } finally { ocupado = false; alCambiar(); }
  }

  // Al abrir el panel nuevo, el overlay que ya estaba en OBS se pone al día él solo.
  // Nunca a mitad de una predicción, y como mucho una vez cada 5 minutos.
  function ponerseAlDia() {
    if (!esOverlay || !(estado.version > VERSION) || rondaEnCurso() || ocupado) return;
    const u = new URL(location.href), ultima = Number(u.searchParams.get("r")) || 0;
    if (Date.now() - ultima < 300000) return;
    u.searchParams.set("r", Date.now());         // dirección distinta: que no salga la copia en caché
    location.replace(u.href);
  }

  let ordenVista = "", ordenDesde = 0, proximaRevision = Date.now() + 3600000;
  function tic() {
    alCambiar();
    if (!cargado) return;
    ponerseAlDia();
    mirarMando();
    latir();
    const ahora = Date.now(), o = estado.orden;
    if (ahora > proximaRevision) { proximaRevision = ahora + 3600000; revisarSesion(); }
    if (o && o.id !== ordenVista) { ordenVista = o.id; ordenDesde = ahora; }
    if (!soyJefe() || ocupado || ahora < pausaHasta) return;

    if (o) return void paso(() => ahora - ordenDesde > 30000 ? guardar({ orden: null }) : atender(o));
    const r = rondaEnCurso(), c = cfg();
    if (r && !r.prueba && !tw) return;                       // sin sesión no se toca: seguirá al volver a conectar
    if (r && r.fase === "abierta") {
      if (ahora >= r.fin + (r.prueba ? 0 : 1500)) paso(() => tirar(r));
      else if (!r.prueba && ahora - ultimaConsulta > 5000) { ultimaConsulta = ahora; paso(() => actualizarApuestas(r)); }
    } else if (r) {
      if (ahora >= r.tiradaEn + esperaTirada(r.juego)) paso(() => resolver(r));
    } else if (tw && c.auto) {
      if (!estado.proxima) guardar({ proxima: calcularProxima(c) });
      else if (ahora >= estado.proxima) paso(() => lanzar());
    }
  }

  escuchar(codigo, nuevo => {
    estado = nuevo;
    if (!cargado) {
      cargado = true;
      if (!estado.cfg && !esOverlay) guardar({ cfg: CFG_DEFECTO });
      if (tipo === "panel" && !(estado.version >= VERSION)) guardar({ version: VERSION });
      if (tipo !== "vista") leerSesion().then(revisarSesion);
    }
    if (tipo !== "vista") { mirarMando(); leerSesion(); }
    alCambiar();
  }, alConectar);
  if (tipo !== "vista") cadaRato(1000, tic);

  return {
    miId, cfg, guardar, soyJefe, mandoVivo, rondaEnCurso, calcularProxima, publicarSesion,
    get estado() { return estado; },
    get cargado() { return cargado; },
    get tw() { return tw; },
    get claveAjena() { return claveAjena; },
    pedir: que => guardar({ orden: { que, id: codigoNuevo() } }),
  };
}
