// Moneda y dados en 3D. Se empaqueta con three.js en ../escena3d.js (ver LEEME.md).
// Usa la constante global TIRADA (comun.js) para ir a la vez que el sonido.
import {
  AmbientLight, BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  Quaternion, RepeatWrapping, RingGeometry, Scene, ShadowMaterial, SRGBColorSpace, ACESFilmicToneMapping,
  TorusGeometry, Vector3, WebGLRenderer,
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
  montar({ juego, numDados, c1, c2 }) {
    for (const p of this.piezas) {
      this.escena.remove(p);
      p.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) { for (const k of ["map", "bumpMap", "metalnessMap"]) if (m[k]) m[k].dispose(); m.dispose(); }
      });
    }
    this.juego = juego; this.colores = [c1, c2]; this.tirada = null;
    this.piezas = juego === "moneda" ? [crearMoneda(c1, c2)]
      : Array.from({ length: numDados || 1 }, (_, i) => crearDado(oscuro(i ? c2 : c1)));
    this.piezas.forEach(p => this.escena.add(p));
    this.montadaEn = performance.now();
    this.mover();
  }
  tirar(tirada, ya = 0) {
    this.salida = this.piezas.map(p => ({ p: p.position.clone(), q: p.quaternion.clone() }));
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
    if (!this.tirada) this.flotar((performance.now() - this.montadaEn) / 1000);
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
      a.material.color.set(this.colores[this.tirada.gana]);
      a.material.opacity = (1 - u) ** 1.5 * .9;
      a.scale.setScalar(1.2 + 1.35 * (1 - (1 - u) ** 3));
      a.position.set(0, 1, -.6);
      a.quaternion.copy(this.camara.quaternion);
    });
  }
}
window.Escena3D = Escena3D;
