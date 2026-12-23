// Moneda, dados y ruleta en 3D. Se empaqueta con three.js en ../escena3d.js (ver LEEME.md).
// Usa las constantes globales TIRADA, RUEDA, colorRuleta y COLORES_RULETA (comun.js).
import {
  AmbientLight, BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group,
  LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Quaternion, RepeatWrapping, RingGeometry, Scene, ShadowMaterial, SphereGeometry, SRGBColorSpace, ACESFilmicToneMapping,
  TorusGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const PI = Math.PI, R = 1.2, GROSOR = .2, LADO = 1.24, RADIO = .19;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const giro = (eje, a) => new Quaternion().setFromAxisAngle(eje, a);
const lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const suave = u => { u = lim(u); return u * u * (3 - 2 * u); };
const rebasa = u => { u = lim(u) - 1; return 1 + 2.2 * u * u * u + 1.2 * u * u; };      // se pasa un poco y vuelve
const mezcla = (a, b, u) => a + (b - a) * u;

// Botes: entre dos golpes la altura es una parábola con la gravedad de verdad.
const G = 16;
function alturaBotes(t, golpes) {
  for (let i = 0; i < golpes.length - 1; i++) {
    const [a] = golpes[i], [b] = golpes[i + 1];
    if (t >= a && t < b) return G / 2 * (t - a) * (b - t);
  }
  return 0;
}

// ── Texturas ──
function lienzo(n, pintar) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  pintar(c.getContext("2d"), n);
  return c;
}
function textura(c, color) {
  const t = new CanvasTexture(c);
  t.anisotropy = 8;
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
}
function dibujoCorona(g, u) {
  g.beginPath();
  g.moveTo(-1.5 * u, .8 * u); g.lineTo(-1.75 * u, -.75 * u); g.lineTo(-.8 * u, 0); g.lineTo(0, -1.25 * u);
  g.lineTo(.8 * u, 0); g.lineTo(1.75 * u, -.75 * u); g.lineTo(1.5 * u, .8 * u); g.closePath(); g.fill();
  g.fillRect(-1.5 * u, 1.0 * u, 3 * u, .35 * u);
  for (const [x, y] of [[-1.75, -.95], [0, -1.5], [1.75, -.95]]) { g.beginPath(); g.arc(x * u, y * u, .24 * u, 0, 7); g.fill(); }
}
function dibujoCruz(g, u) {
  for (let i = 0; i < 4; i++) {
    g.rotate(PI / 2);
    g.beginPath();
    g.moveTo(-.2 * u, 0); g.lineTo(-.72 * u, -1.5 * u); g.quadraticCurveTo(0, -1.18 * u, .72 * u, -1.5 * u); g.lineTo(.2 * u, 0);
    g.closePath(); g.fill();
  }
  g.beginPath(); g.arc(0, 0, .42 * u, 0, 7); g.fill();
}
// La misma cara en tres versiones: color, relieve y brillo (verde = rugosidad, azul = metal).
function caraMoneda(modo, esmalte, cruz) {
  return textura(lienzo(1024, (g, n) => {
    const oro = { color: "#f0b429", relieve: "#808080", brillo: "#0048ff" }[modo];
    const alto = { color: "#ffdf7e", relieve: "#ffffff", brillo: "#0030ff" }[modo];
    g.fillStyle = oro; g.fillRect(0, 0, n, n);
    g.translate(n / 2, n / 2);
    const anillo = (r, ancho, color) => { g.strokeStyle = color; g.lineWidth = ancho; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); };
    anillo(488, 44, alto);
    g.fillStyle = alto;
    for (let i = 0; i < 60; i++) { const a = i / 60 * 2 * PI; g.beginPath(); g.arc(Math.cos(a) * 440, Math.sin(a) * 440, 11, 0, 7); g.fill(); }
    g.beginPath(); g.arc(0, 0, 400, 0, 7);
    g.fillStyle = { color: modo === "color" && oscuro(esmalte, .62), relieve: "#484848", brillo: "#009000" }[modo]; g.fill();
    if (modo === "color") {
      const s = g.createRadialGradient(-120, -160, 40, 0, 0, 400);
      s.addColorStop(0, "rgba(255,255,255,.28)"); s.addColorStop(.6, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,.35)");
      g.fillStyle = s; g.fill();
    }
    anillo(400, 14, alto);
    if (modo === "color") { g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 14; g.shadowOffsetY = 7; }
    g.fillStyle = alto;
    g.save(); g.translate(0, -75); if (cruz) dibujoCruz(g, 128); else { g.translate(0, 18); dibujoCorona(g, 122); } g.restore();
    g.font = "800 168px Poppins, 'Segoe UI', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(cruz ? "CRUZ" : "CARA", 0, 222, 560);
  }), modo === "color");
}
function crearMoneda(c1, c2) {
  const g = new Group();
  const oro = { metalness: 1, roughness: .27, envMapIntensity: 1.25 };
  for (const cruz of [false, true]) {
    const brillo = caraMoneda("brillo", "", cruz);
    const m = new Mesh(new CircleGeometry(R - .02, 96), new MeshStandardMaterial({
      map: caraMoneda("color", cruz ? c2 : c1, cruz), bumpMap: caraMoneda("relieve", "", cruz), bumpScale: 5,
      metalnessMap: brillo, roughnessMap: brillo, metalness: 1, roughness: 1, envMapIntensity: .95 }));
    m.rotation.x = cruz ? PI / 2 : -PI / 2;
    m.position.y = (cruz ? -1 : 1) * GROSOR / 2;
    m.castShadow = true;
    g.add(m);
  }
  const estrias = textura(lienzo(64, (x, n) => { x.fillStyle = "#fff"; x.fillRect(0, 0, n, n); x.fillStyle = "#222"; x.fillRect(0, 0, n * .4, n); }));
  estrias.wrapS = RepeatWrapping; estrias.repeat.set(110, 1);
  const canto = new Mesh(new CylinderGeometry(R, R, GROSOR, 128, 1, true),
    new MeshStandardMaterial({ color: "#eaa81f", bumpMap: estrias, bumpScale: 6, ...oro }));
  canto.castShadow = true;
  g.add(canto);
  for (const s of [1, -1]) {                     // el borde redondeado
    const b = new Mesh(new TorusGeometry(R - .035, .04, 12, 128), new MeshStandardMaterial({ color: "#ffcf55", ...oro }));
    b.rotation.x = PI / 2; b.position.y = s * GROSOR / 2;
    g.add(b);
  }
  return g;
}

const PUNTOS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const CARAS = [3, 4, 1, 6, 2, 5];                // valor en +x, −x, +y, −y, +z, −z (las opuestas suman 7)
const NORMAL = { 3: [1, 0, 0], 4: [-1, 0, 0], 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1] };
function crearDado(color) {
  const caras = CARAS.map(v => {
    const pinta = relieve => textura(lienzo(256, (g, n) => {
      g.fillStyle = relieve ? "#fff" : "#f7f4ff"; g.fillRect(0, 0, n, n);
      for (const i of PUNTOS[v]) {
        const x = n * (.235 + .265 * (i % 3)), y = n * (.235 + .265 * Math.floor(i / 3)), r = n * (v === 1 ? .125 : .092);
        g.fillStyle = relieve ? "#000" : color;
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
    }), !relieve);
    return new MeshStandardMaterial({ map: pinta(false), bumpMap: pinta(true), bumpScale: 4, roughness: .22, metalness: 0, envMapIntensity: .75 });
  });
  const m = new Mesh(new RoundedBoxGeometry(LADO, LADO, LADO, 6, RADIO), caras);
  m.castShadow = true;
  const g = new Group();
  g.add(m);
  return g;
}

// ── Ruleta ──
// Ángulos vistos desde arriba: 0 = delante (hacia la cámara) y crecen hacia la derecha.
const PASO = 2 * PI / 37, R_NUM = 2.06, R_CASILLA = 1.66, R_CENTRO = 1.2, R_PISTA = 2.42, R_BOLA = .115;
const anguloCasilla = numero => -RUEDA.indexOf(numero) * PASO;
function dibujoRueda(g, n) {
  const e = n / 2 / R_NUM;
  g.translate(n / 2, n / 2);
  RUEDA.forEach((num, i) => {
    const a = PI / 2 + i * PASO;
    g.fillStyle = ["#b3122a", "#121217", "#0b7a3b"][colorRuleta(num)];
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, n / 2, a - PASO / 2, a + PASO / 2); g.closePath(); g.fill();
  });
  g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.arc(0, 0, R_CASILLA * e, 0, 7); g.fill();
  g.strokeStyle = "#e3b34a"; g.lineWidth = .014 * e;
  RUEDA.forEach((_, i) => {
    const a = PI / 2 + (i + .5) * PASO;
    g.beginPath(); g.moveTo(Math.cos(a) * R_CASILLA * e, Math.sin(a) * R_CASILLA * e); g.lineTo(Math.cos(a) * n / 2, Math.sin(a) * n / 2); g.stroke();
  });
  for (const r of [R_CASILLA, R_NUM - .012]) { g.beginPath(); g.arc(0, 0, r * e, 0, 7); g.stroke(); }
  g.fillStyle = "#fff"; g.font = `800 ${.25 * e}px Poppins, 'Segoe UI', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  RUEDA.forEach((num, i) => {
    const t = -i * PASO, r = (R_CASILLA + R_NUM) / 2 * e;
    g.save(); g.translate(Math.sin(t) * r, Math.cos(t) * r); g.rotate(-t); g.fillText(num, 0, .01 * e); g.restore();
  });
}
// Corona plana vista desde arriba, con la altura cambiando del borde interior al exterior.
function corona(r0, r1, y0, y1, material) {
  const geo = new RingGeometry(r0, r1, 148, 1), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), u = (Math.hypot(x, y) - r0) / (r1 - r0);
    uv.setXY(i, .5 + x / R_NUM / 2, .5 + y / R_NUM / 2);
    p.setZ(i, mezcla(y0, y1, u));
  }
  geo.rotateX(-PI / 2);
  geo.computeVertexNormals();
  const m = new Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}
const torno = (puntos, material) => {
  const m = new Mesh(new LatheGeometry(puntos.map(([x, y]) => new Vector2(x, y)), 128), material);
  m.castShadow = m.receiveShadow = true;
  return m;
};
function crearRuleta() {
  const madera = textura(lienzo(512, (g, n) => {
    g.fillStyle = "#5a2a14"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(${i % 2 ? "20,6,0" : "170,90,45"},${.05 + Math.random() * .13})`; g.lineWidth = 1 + Math.random() * 3;
      const y = Math.random() * n; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(n / 3, y + 14, n * .66, y - 14, n, y); g.stroke();
    }
  }), true);
  madera.wrapS = madera.wrapT = RepeatWrapping; madera.repeat.set(6, 1);
  const barniz = { map: madera, roughness: .24, metalness: 0, envMapIntensity: 1, side: DoubleSide };
  const oro = { color: "#eeb63c", metalness: 1, roughness: .24, envMapIntensity: 1.25 };
  const todo = new Group(), rotor = new Group();
  todo.add(torno([[2.3, 0], [2.72, .1], [2.92, .42], [2.9, .56], [2.8, .6], [2.68, .58], [2.6, .44], [2.34, .3], [2.09, .16]], new MeshStandardMaterial(barniz)));
  for (const [r, y, g] of [[2.8, .6, .028], [2.6, .44, .014]]) {
    const a = new Mesh(new TorusGeometry(r, g, 10, 160), new MeshStandardMaterial(oro));
    a.rotation.x = PI / 2; a.position.y = y; todo.add(a);
  }
  for (let i = 0; i < 8; i++) {                    // los rombos donde tropieza la bola
    const a = (i + .5) * PI / 4, d = new Mesh(new SphereGeometry(.06, 12, 8), new MeshStandardMaterial(oro));
    d.scale.set(.55, .6, i % 2 ? 1.6 : .8); d.position.set(Math.sin(a) * 2.27, .275, Math.cos(a) * 2.27); d.rotation.y = a; d.castShadow = true;
    todo.add(d);
  }
  const casillas = new MeshStandardMaterial({ map: textura(lienzo(2048, dibujoRueda), true), roughness: .32, envMapIntensity: .8 });
  rotor.add(corona(R_CASILLA, R_NUM, .1, .17, casillas), corona(R_CENTRO, R_CASILLA, .02, .02, casillas));
  const tabique = new BoxGeometry(.022, .13, R_CASILLA - R_CENTRO), metal = new MeshStandardMaterial(oro);
  for (let i = 0; i < 37; i++) {
    const a = (i + .5) * PASO, t = new Mesh(tabique, metal), r = (R_CENTRO + R_CASILLA) / 2;
    t.position.set(Math.sin(a) * r, .065, Math.cos(a) * r); t.rotation.y = a; rotor.add(t);
  }
  rotor.add(torno([[R_CENTRO + .02, .02], [R_CENTRO, .15], [.95, .24], [.42, .36], [.3, .38]], new MeshStandardMaterial(barniz)));
  rotor.add(torno([[.34, .36], [.3, .44], [.13, .5], [.1, .74], [.17, .82], [.13, .93], [0, .97]], new MeshStandardMaterial(oro)));
  for (let i = 0; i < 4; i++) {
    const b = new Group(), brazo = new Mesh(new CylinderGeometry(.03, .04, .5, 12), metal), pomo = new Mesh(new SphereGeometry(.07, 16, 12), metal);
    brazo.rotation.x = PI / 2; brazo.position.z = .33; pomo.position.z = .6; brazo.castShadow = pomo.castShadow = true;
    b.add(brazo, pomo); b.position.y = .66; b.rotation.y = i * PI / 2; rotor.add(b);
  }
  todo.add(rotor);
  // La bola y su estela.
  todo.userData = { rotor, bolas: Array.from({ length: 7 }, (_, i) => {
    const m = new Mesh(new SphereGeometry(R_BOLA, 24, 16), new MeshStandardMaterial({ color: "#ffffff", roughness: .15, envMapIntensity: 1.1,
      transparent: i > 0, opacity: i ? .34 * (1 - i / 7) : 1, depthWrite: !i }));
    m.castShadow = !i;
    todo.add(m);
    return m;
  }) };
  return todo;
}

// Oscurece un color: los puntos del dado sobre blanco y el esmalte bajo el dibujo.
function oscuro(hex, cuanto = .55) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v * cuanto)).join()})`;
}

export class Escena3D {
  constructor(contenedor, ancho, alto, abajo) {
    this.r = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.r.toneMapping = ACESFilmicToneMapping;
    this.r.toneMappingExposure = .78;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = PCFShadowMap;
    contenedor.appendChild(this.r.domElement);
    this.escena = new Scene();
    const pm = new PMREMGenerator(this.r);
    this.escena.environment = pm.fromScene(new RoomEnvironment(), .03).texture;
    this.camara = new PerspectiveCamera(30, ancho / alto, .1, 50);
    this.camara.position.set(0, 8.1, 6.4);
    this.camara.lookAt(0, .35, 0);
    this.encuadre = this.camara.position.clone();
    this.alza = Math.atan2(6.4, 7.75);           // lo que hay que inclinar algo tumbado para que mire a la cámara
    this.escena.add(new AmbientLight("#fff", .15));
    const sol = new DirectionalLight("#fff6e0", 1.9);
    sol.position.set(-3, 8, 3.5);
    sol.castShadow = true;
    sol.shadow.mapSize.set(1024, 1024);
    Object.assign(sol.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
    sol.shadow.radius = 5; sol.shadow.bias = -.0005; sol.shadow.normalBias = .02;
    this.escena.add(sol);
    this.suelo = new Mesh(new PlaneGeometry(24, 24), new ShadowMaterial({ opacity: .36 }));
    this.suelo.rotation.x = -PI / 2; this.suelo.receiveShadow = true;
    this.escena.add(this.suelo);
    this.aros = [0, 1].map(() => {
      const a = new Mesh(new RingGeometry(.92, 1, 96), new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false }));
      a.visible = false;
      this.escena.add(a);
      return a;
    });
    this.piezas = [];
    this.medida(ancho, alto, abajo);
    this.viva = false;
  }
  // "abajo" = px que se baja el centro, para que haya aire por encima al lanzar.
  medida(ancho, alto, abajo) {
    this.r.setPixelRatio(Math.min(2, Math.max(1, devicePixelRatio || 1)));
    this.r.setSize(ancho, alto);
    this.camara.aspect = ancho / alto;
    this.camara.setViewOffset(ancho, alto, 0, -abajo, ancho, alto);
  }
  montar({ juego, numDados, colores }) {
    const [c1, c2] = colores;
    for (const p of this.piezas) {
      this.escena.remove(p);
      p.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) { for (const k of ["map", "bumpMap", "metalnessMap"]) if (m[k]) m[k].dispose(); m.dispose(); }
      });
    }
    this.juego = juego; this.colores = colores; this.tirada = null;
    this.camara.position.copy(this.encuadre); this.camara.lookAt(0, .35, 0);
    this.piezas = juego === "ruleta" ? [crearRuleta()] : juego === "moneda" ? [crearMoneda(c1, c2)]
      : Array.from({ length: numDados || 1 }, (_, i) => crearDado(oscuro(i ? c2 : c1)));
    this.piezas.forEach(p => this.escena.add(p));
    this.giroRueda = Math.random() * 2 * PI; this.giroBola = Math.random() * 2 * PI;
    this.montadaEn = performance.now();
    this.mover();
  }
  tirar(tirada, ya = 0) {
    this.salida = this.piezas.map(p => ({ p: p.position.clone(), q: p.quaternion.clone() }));
    if (this.juego === "ruleta") this.planRuleta(tirada.numero);
    this.tirada = tirada;
    this.tiradaEn = performance.now() - ya;
    // Rumbo de cada tirada: solo adorno, el resultado ya viene decidido.
    this.azarVisual = this.piezas.map(() => [Math.random(), Math.random(), Math.random()]);
  }
  poner(activa) {
    if (activa === this.viva) return;
    this.viva = activa;
    const cuadro = () => { if (!this.viva) return; this.mover(); requestAnimationFrame(cuadro); };
    if (activa) requestAnimationFrame(cuadro);
  }
  mover(forzado) {
    const t = forzado ?? (this.tirada ? (performance.now() - this.tiradaEn) / 1000 : -1);
    if (this.juego === "ruleta") this.moverRuleta(t, (performance.now() - this.montadaEn) / 1000);
    else if (!this.tirada) this.flotar((performance.now() - this.montadaEn) / 1000);
    else if (this.juego === "moneda") this.moverMoneda(t);
    else this.moverDados(t);
    this.moverAros(this.tirada ? t - TIRADA[this.juego].fin : -1);
    this.r.render(this.escena, this.camara);
  }
  flotar(s) {
    const entra = rebasa(s / .7), n = this.piezas.length;
    this.piezas.forEach((p, i) => {
      p.scale.setScalar(Math.max(.001, entra));
      if (this.juego === "moneda") {
        p.children[1].rotation.z = PI;               // al girar de lado, la cruz también se lee derecha
        p.position.set(0, .7 + Math.sin(s * 1.7) * .07, 0);
        p.quaternion.copy(giro(X, this.alza)).multiply(giro(Z, s * 1.5));
      } else {
        p.position.set((i - (n - 1) / 2) * 2.35, 1 + Math.sin(s * 1.7 + i * 1.6) * .1, .5);
        p.quaternion.copy(giro(new Vector3(.5, 1, .25).normalize(), s * (i ? -.9 : .9) + i)).multiply(giro(X, s * .55 + i * 2));
      }
    });
  }
  // Todo se calcula hacia atrás: la casilla que ha salido acaba delante, con la bola dentro.
  planRuleta(numero) {
    const vuelta = 2 * PI, resto = x => ((x % vuelta) + vuelta) % vuelta, casilla = anguloCasilla(numero);
    const rueda = this.ruedaAhora, bola = this.bolaAhora;
    const avance = vuelta + resto(-casilla - rueda);                  // la rueda da entre una y dos vueltas más
    // La bola va al revés que la rueda, y sale de donde estaba.
    const contra = TIRADA.ruleta.vueltas * vuelta + resto(bola - rueda - casilla);
    this.plan = { casilla, fin: rueda + avance, avance, contra };
  }
  moverRuleta(t, s) {
    const L = TIRADA.ruleta, { rotor, bolas } = this.piezas[0].userData, quieta = L.botes[L.botes.length - 1][0], primero = L.botes[0][0];
    const entra = lim(rebasa(s / .7), .001, 2);
    this.piezas[0].scale.setScalar(entra);
    const rueda = tt => tt < 0 ? this.giroRueda + s * .5 : this.plan.fin - this.plan.avance * (1 - lim(tt / L.fin)) ** 1.7;
    const bola = tt => {
      if (tt < 0) return { a: this.giroBola - (s + tt - t) * .9, r: R_PISTA, y: .345 + R_BOLA * .9 };
      const u = lim(1 - tt / quieta), a = rueda(tt) + this.plan.casilla + this.plan.contra * u ** 1.6;
      const cae = suave((tt - L.baja) / (primero - L.baja)), dentro = suave((tt - primero) / (quieta - primero));
      const hondo = R_BOLA + .03;
      const r = tt < primero ? mezcla(R_PISTA, 2.2, cae) : mezcla(2.2, 1.5, dentro ** .6);
      const y = tt < primero ? mezcla(.345 + R_BOLA * .9, .235 + R_BOLA, cae) : mezcla(.235 + R_BOLA, hondo, lim(dentro * 2.2)) + alturaBotes(tt, L.botes) * .85;
      return { a, r, y };
    };
    this.ruedaAhora = rueda(t);
    rotor.rotation.y = this.ruedaAhora;
    this.bolaAhora = bola(t).a;
    bolas.forEach((m, i) => {
      const b = bola(t < 0 ? t : Math.max(0, t - i * .011));
      m.position.set(Math.sin(b.a) * b.r, b.y, Math.cos(b.a) * b.r);
      m.visible = !i || (t > 0 && t < quieta);
    });
    // La cámara sigue la bola de lejos y al final se acerca a la casilla.
    const z = suave((t - L.acerca) / (L.fin - L.acerca));
    this.camara.position.set(0, mezcla(5.15, 2.95, z), mezcla(8.35, 4.25, z));
    this.camara.lookAt(0, .1, mezcla(.36, 1.6, z));
  }
  moverMoneda(t) {
    const M = TIRADA.moneda, p = this.piezas[0], ini = this.salida[0], az = this.azarVisual[0];
    const fin = this.tirada.lado ? PI : 0;                          // cruz = boca abajo
    p.scale.setScalar(1);
    if (t < M.lanza) {                                              // coge impulso
      const u = suave(t / M.lanza);
      p.quaternion.copy(ini.q).slerp(giro(X, this.alza), u);
      p.position.set(0, mezcla(ini.p.y, .75, u), 0);
      return;
    }
    p.children[1].rotation.z = 0;                                   // en el aire voltea: vuelve a su sitio
    let q, y, z = 0;
    if (t < M.suelo) {
      const u = (t - M.lanza) / (M.suelo - M.lanza);
      const ang = mezcla(this.alza, M.vueltas * 2 * PI + fin, u);
      q = giro(Y, Math.sin(u * PI) * (az[0] - .5) * 1.1).multiply(giro(X, ang));
      y = mezcla(.75, GROSOR / 2, u) + 2.1 * 4 * u * (1 - u);
    } else {
      // Tras el golpe baila sobre el borde: la inclinación baja y el giro se acelera.
      const s = t - M.suelo, dura = M.quieta - M.suelo, r = lim(1 - s / dura);
      const inclina = .5 * Math.min(1, s / .07) * r ** 1.4, fase = az[1] * 6 + 13 * s + 16 * s * s;
      const sube = rebasa((t - M.levanta) / (M.fin - M.levanta)), a = t > M.levanta ? sube : 0;
      const calma = Math.max(0, t - M.fin);
      q = giro(X, this.alza * a + Math.sin(calma * 1.6) * .05 * a)
        .multiply(giro(Z, Math.sin(calma * 1.1) * .09 * lim(calma)))
        .multiply(giro(new Vector3(Math.cos(fase), 0, Math.sin(fase)), inclina)).multiply(giro(X, fin));
      y = GROSOR / 2 + alturaBotes(t, M.botes) + a * .7;
      p.scale.setScalar(1 + .07 * a);
      z = .3 * a;
    }
    // Nunca atraviesa el suelo: lo que baja el borde según lo inclinada que está.
    const n = new Vector3(0, 1, 0).applyQuaternion(q).y;
    p.position.set(0, Math.max(y, R * Math.sqrt(Math.max(0, 1 - n * n)) + GROSOR / 2 * Math.abs(n)), z);
    p.quaternion.copy(q);
  }
  moverDados(t) {
    const D = TIRADA.dados, n = this.piezas.length;
    this.piezas.forEach((p, i) => {
      const lado = i ? 1 : -1, sitio = (i - (n - 1) / 2) * 2.35, ini = this.salida[i], az = this.azarVisual[i];
      const s = t - i * D.retraso, golpes = D.botes, primero = golpes[0][0], quieto = golpes[golpes.length - 1][0];
      const [nx, ny, nz] = NORMAL[this.tirada.dados[i]];
      const final = giro(Y, (az[0] - .5) * .7).multiply(new Quaternion().setFromUnitVectors(new Vector3(nx, ny, nz), Y));
      if (s < D.lanza) {                                            // se aparta para tomar carrerilla
        const u = suave(s / D.lanza);
        p.position.set(mezcla(ini.p.x, lado * 6.2, u * u), mezcla(ini.p.y, 2.4, u), .5);
        p.quaternion.copy(ini.q).multiply(giro(X, -u * 1.5));
        p.scale.setScalar(1);
        return;
      }
      const u = lim((s - D.lanza) / (quieto - D.lanza)), queda = (1 - u) ** 1.9;
      const rueda = giro(new Vector3((az[1] - .5) * .9, (az[2] - .5) * .5, lado).normalize(), queda * 17);
      const a = t > D.levanta ? rebasa((t - D.levanta) / (D.fin - D.levanta)) : 0;
      const q = giro(X, this.alza * .62 * a).multiply(rueda).multiply(final);
      let y = s < primero ? 2.4 * (1 - ((s - D.lanza) / (primero - D.lanza)) ** 2) : alturaBotes(s, golpes);
      // Apoyo exacto del cubo redondeado según su giro.
      let apoyo = RADIO;
      for (const e of [X, Y, Z]) apoyo += (LADO / 2 - RADIO) * Math.abs(e.clone().applyQuaternion(q).y);
      p.position.set(sitio + lado * (6.2 - Math.abs(sitio)) * queda, y + apoyo + a * .55, .5 + .55 * a + (az[2] - .5) * 1.6 * queda);
      p.quaternion.copy(q);
      p.scale.setScalar(1 + .08 * a);
    });
  }
  moverAros(s) {                                                     // onda del color ganador al mostrarse
    this.aros.forEach((a, i) => {
      const u = (s + .12 - i * .16) / .85;
      a.visible = u > 0 && u < 1;
      if (!a.visible) return;
      a.material.color.set(this.juego === "ruleta" && this.tirada.gana === 1 ? "#c9c9d6" : this.colores[this.tirada.gana]);
      a.material.opacity = (1 - u) ** 1.5 * .9;
      a.scale.setScalar(1.2 + 1.35 * (1 - (1 - u) ** 3));
      if (this.juego === "ruleta") a.position.set(0, .3, 1.5); else a.position.set(0, 1, -.6);
      a.quaternion.copy(this.camara.quaternion);
    });
  }
}
window.Escena3D = Escena3D;
