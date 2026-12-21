// ── Sonido de la moneda y los dados ──────────────────────────
// Se fabrica al momento con Web Audio, sin archivos. Un objeto golpeado suena a
// la suma de sus frecuencias propias, cada una apagándose a su ritmo; en una
// moneda no son múltiplos unas de otras, y por eso suena a metal y no a nota.
// Los golpes caen en los mismos instantes que la animación (TIRADA, en comun.js).

const MODOS_MONEDA = [[2960, 1, .62], [4870, .8, .5], [6630, .62, .4], [8410, .45, .3], [11250, .3, .2], [14100, .16, .13]];
const MODOS_DADO = [[910, 1, .035], [1730, .7, .028], [2890, .5, .02], [4300, .25, .012]];

function crearRuido(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate * .3, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

// Un golpe: sus frecuencias, el chasquido del contacto y el "toc" de la mesa.
function golpe(ctx, salida, ruido, t, { modos, fuerza, largo = 1, tono = 1, mesa = 0, chasquido = .3 }) {
  for (const [f, a, dura] of modos) {
    const o = ctx.createOscillator(), g = ctx.createGain(), d = dura * largo;
    o.frequency.value = f * tono * (1 + (Math.random() - .5) * .006);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(a * fuerza * .16, t + .0012);
    g.gain.setTargetAtTime(0, t + .0012, d / 3);
    o.connect(g).connect(salida);
    o.start(t); o.stop(t + d * 2 + .05);
  }
  const soplo = (tipo, f, q, vol, dura) => {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = ruido; fl.type = tipo; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dura);
    s.connect(fl).connect(g).connect(salida);
    s.start(t, Math.random() * .1, dura + .02);
  };
  if (chasquido) soplo("highpass", 3500, .7, chasquido * fuerza, .012);
  if (mesa) {
    soplo("bandpass", 420, 1.2, mesa * fuerza * 1.4, .06);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(95, t + .07);
    g.gain.setValueAtTime(mesa * fuerza * .6, t); g.gain.exponentialRampToValueAtTime(.0001, t + .11);
    o.connect(g).connect(salida); o.start(t); o.stop(t + .13);
  }
}

function sonarMoneda(ctx, salida, t0) {
  const M = TIRADA.moneda, ruido = crearRuido(ctx), vuelo = M.suelo - M.lanza;
  // El pulgar la lanza: "tinnng" largo que tiembla al ritmo de los giros.
  const giro = ctx.createGain(), lfo = ctx.createOscillator(), hondo = ctx.createGain();
  giro.gain.value = .62; hondo.gain.value = .38;
  lfo.frequency.value = M.vueltas * 2 / vuelo;            // cada vuelta enseña el canto dos veces
  lfo.connect(hondo).connect(giro.gain);
  lfo.start(t0 + M.lanza); lfo.stop(t0 + M.suelo + .1);
  giro.connect(salida);
  golpe(ctx, giro, ruido, t0 + M.lanza, { modos: MODOS_MONEDA, fuerza: .75, largo: 3.6, tono: 1.04, chasquido: .22 });
  // El aire que corta al girar.
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), aire = ctx.createGain();
  s.buffer = ruido; s.loop = true; f.type = "bandpass"; f.frequency.value = 2400; f.Q.value = 1.5;
  g.gain.setValueAtTime(0, t0 + M.lanza);
  g.gain.linearRampToValueAtTime(.05, t0 + M.lanza + .2);
  g.gain.linearRampToValueAtTime(.015, t0 + M.lanza + vuelo * .55);
  g.gain.linearRampToValueAtTime(.06, t0 + M.suelo - .03);
  g.gain.linearRampToValueAtTime(0, t0 + M.suelo);
  aire.gain.value = .5; hondo.connect(aire.gain);
  s.connect(f).connect(aire).connect(g).connect(salida);
  s.start(t0 + M.lanza); s.stop(t0 + M.suelo + .02);
  // Botes.
  M.botes.forEach(([t, fuerza], i) => golpe(ctx, salida, ruido, t0 + t,
    { modos: MODOS_MONEDA, fuerza, largo: .75 - i * .12, tono: 1 + i * .012, mesa: .55, chasquido: .5 }));
  // Se asienta: el borde va golpeando cada vez más rápido y más flojo.
  let t = M.asienta, paso = .078, fuerza = .2;
  while (t < M.quieta) {
    golpe(ctx, salida, ruido, t0 + t, { modos: MODOS_MONEDA, fuerza, largo: .2, tono: .98 + Math.random() * .05, mesa: .25, chasquido: .25 });
    t += paso; paso = Math.max(.019, paso * .9); fuerza *= .93;
  }
}

function sonarDados(ctx, salida, t0, cuantos) {
  const D = TIRADA.dados, ruido = crearRuido(ctx);
  for (let i = 0; i < cuantos; i++) D.botes.forEach(([t, fuerza], j) => {
    const cae = t0 + t + i * D.retraso;
    golpe(ctx, salida, ruido, cae, { modos: MODOS_DADO, fuerza: fuerza * 1.15, tono: 1 + i * .09 + Math.random() * .08, mesa: .8, chasquido: .5 });
    if (j) golpe(ctx, salida, ruido, cae + .035 + Math.random() * .02,      // la segunda esquina
      { modos: MODOS_DADO, fuerza: fuerza * .7, tono: 1.15, mesa: .3, chasquido: .3 });
  });
}

let audio = null, sonando = null;
// El overlay lo llama al cargar: el audio tarda un momento en arrancar y así está listo en la primera tirada.
function prepararSonido() { try { audio = audio || new AudioContext(); } catch { /* sin sonido */ } }

// "ya" = segundos que han pasado desde el inicio: si la página llega tarde, no suena a destiempo.
function sonarTirada(juego, cuantos, volumen, ya = 0) {
  if (!(volumen > 0) || ya > .5) return;
  prepararSonido();
  if (!audio) return;
  if (audio.state !== "running") {
    // Si el navegador no deja sonar hasta que hagan clic, mejor mudo que a destiempo.
    const pedido = performance.now();
    audio.resume().then(() => {
      const tarde = (performance.now() - pedido) / 1000;
      if (tarde < .5) sonarTirada(juego, cuantos, volumen, ya + tarde);
    }).catch(() => {});
    return;
  }
  try {
    pararSonido();
    const vol = audio.createGain(), limite = audio.createDynamicsCompressor();
    vol.gain.value = volumen / 100 * 1.1;
    limite.threshold.value = -8; limite.ratio.value = 8; limite.attack.value = .002; limite.release.value = .08;
    vol.connect(limite).connect(audio.destination);
    sonando = vol;
    const t0 = audio.currentTime + .03 - ya;
    if (juego === "moneda") sonarMoneda(audio, vol, t0); else sonarDados(audio, vol, t0, cuantos);
  } catch { /* sin sonido */ }
}
function pararSonido() { if (sonando) { sonando.disconnect(); sonando = null; } }
