// NEXOBRA - casa-3d.js
// ============================================================================
// (02/12) Visor 3D que se puede orbitar, para las viviendas tipo y "Armá tu casa".
// Arma la casa con la MISMA geometría del configurador (casa.js: geometriaTipo /
// geometriaActual): muros con sus aberturas (también los interiores, para verla
// sin techo), techo a 1, 2 o 4 aguas o plano, de chapa o teja, galería, cochera
// y el lote. three.js (r149) se descarga recién cuando alguien abre el 3D.
// Controles propios: arrastrar = girar, rueda o pellizco = acercar, flechas.
// Dibuja solo cuando algo cambia (no gasta batería con la vista quieta).
// ============================================================================
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js';
const THREE_SRI = 'sha384-RRHfJ6w1mTlKUBMYT/hvnRiOzEB/vyRV3DrQOseb6oYfvaZSfdd0byS4bHps0k2R';
let cargaThree = null;
function cargarThree() {
  if (window.THREE) return Promise.resolve(window.THREE);
  if (cargaThree) return cargaThree;
  cargaThree = new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = THREE_URL; s.integrity = THREE_SRI; s.crossOrigin = 'anonymous'; s.async = true;
    s.onload = () => (window.THREE ? ok(window.THREE) : mal(new Error('No se pudo iniciar el visor 3D.')));
    s.onerror = () => { cargaThree = null; s.remove(); mal(new Error('No se pudo descargar el visor 3D. Revisá la conexión.')); };
    document.head.appendChild(s);
  });
  return cargaThree;
}
export function hayWebGL() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; }
}
/** Crea el visor dentro de `cont`. opts: { planta: url del SVG de la planta (viviendas tipo), alCerrar: fn } */
export async function crearVisor(cont, geo, opts = {}) {
  const THREE = await cargarThree();
  return new Visor(THREE, cont, geo, opts);
}

// --------------------------------------------------------------------------
// Geometría: muros (misma lógica que la planta), aberturas y techo
// --------------------------------------------------------------------------
const EPS = 1e-6;
function edge(r, e) {
  return {
    u0: { su: r.u0, sv: r.v0, du: 0, dv: 1, iu: 1, iv: 0, ln: r.v1 - r.v0 },
    u1: { su: r.u1, sv: r.v0, du: 0, dv: 1, iu: -1, iv: 0, ln: r.v1 - r.v0 },
    v0: { su: r.u0, sv: r.v0, du: 1, dv: 0, iu: 0, iv: 1, ln: r.u1 - r.u0 },
    v1: { su: r.u0, sv: r.v1, du: 1, dv: 0, iu: 0, iv: -1, ln: r.u1 - r.u0 }
  }[e];
}
const grupo = (r) => r.g || r.id;
function muros(rooms) {
  const solid = rooms.filter(r => !r.semi);
  const at = (u, v) => solid.find(r => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1) || null;
  const segs = [];
  solid.forEach((r, ri) => {
    ['u0', 'u1', 'v0', 'v1'].forEach(e => {
      const g = edge(r, e), n = Math.round(g.ln / 0.1);
      const base = g.du === 0 ? g.sv : g.su, c = g.du === 0 ? g.su : g.sv, eje = g.du === 0 ? 'v' : 'u';
      let run = null;
      const flush = () => {
        if (!run) return;
        const med = run.t === 'ext' && e === 'v0' && Math.abs(r.v0) < EPS;
        segs.push({ t: med ? 'med' : run.t, eje, c, a: base + run.a, b: base + run.b, out: [-g.iu, -g.iv] });
        run = null;
      };
      for (let k = 0; k < n; k++) {
        const m = (k + 0.5) * 0.1;
        const vec = at(g.su + g.du * m - g.iu * 0.05, g.sv + g.dv * m - g.iv * 0.05);
        const t = !vec ? 'ext' : grupo(vec) === grupo(r) ? null : (solid.indexOf(vec) > ri ? 'int' : null); // como plano() de casa.js: estar, cocina y pasillo sin muros entre sí
        if (run && run.t === t) run.b = (k + 1) * 0.1;
        else { flush(); if (t) run = { t, a: k * 0.1, b: (k + 1) * 0.1 }; }
      }
      flush();
    });
  });
  return segs;
}
function aberturas(geo) {
  const rooms = geo.rooms, out = [];
  const pos = (r, e, desde, ancho) => {
    const g = edge(r, e);
    const base = g.du === 0 ? g.sv : g.su;
    return { eje: g.du === 0 ? 'v' : 'u', c: g.du === 0 ? g.su : g.sv, a: base + desde, b: base + desde + ancho };
  };
  geo.doors.forEach(d => { const r = rooms.find(x => x.id === d.r); if (r) out.push({ ...pos(r, d.e, d.p, d.w), y0: 0, y1: 2.05, tipo: 'puerta', w: d.w }); });
  geo.wins.forEach(w => { const r = rooms.find(x => x.id === w.r); if (!r) return; const h = w.h || 1.1; out.push({ ...pos(r, w.e, w.c - w.w / 2, w.w), y0: 2.1 - h, y1: 2.1, tipo: 'ventana' }); });
  return out;
}
// Función de altura del techo (cara superior) según el tipo
function funcionTecho(geo, rects) {
  const HM = geo.HM, pend = geo.pend, AL = geo.techo === 'plana' ? 0 : geo.AL;
  if (geo.techo === 'plana') return { h: () => HM + 0.14, AL: 0, bordes: [] };
  if (geo.techo === '1') return { h: (u, v) => HM + geo.sube - v * pend, AL, bordes: [] };
  // 2 y 4 aguas: altura = alero + pendiente × distancia L∞ al borde del techo
  // (para plantas ortogonales da limatesas y limahoyas a 45°). Sobre la medianera no hay alero.
  const bordes = bordesUnion(rects).filter(b => geo.techo === '4' || b.eje === 'u');
  const dist = (u, v) => {
    let d = Infinity;
    for (const b of bordes) {
      let x;
      if (b.eje === 'u') x = Math.max(Math.max(b.a - u, 0, u - b.b), Math.abs(v - b.c));
      else x = Math.max(Math.abs(u - b.c), Math.max(b.a - v, 0, v - b.b));
      if (b.eje === 'u' && Math.abs(b.c) < EPS) x += AL; // medianera: la pared sube hasta el alero
      if (x < d) d = x;
    }
    return d;
  };
  return { h: (u, v) => HM - AL * pend + pend * dist(u, v), AL, bordes };
}
// Unión de rectángulos como grilla de celdas (disjuntas) y su borde
function celdasUnion(rects) {
  const us = [...new Set(rects.flatMap(r => [r.u0, r.u1]).map(x => +x.toFixed(4)))].sort((a, b) => a - b);
  const vs = [...new Set(rects.flatMap(r => [r.v0, r.v1]).map(x => +x.toFixed(4)))].sort((a, b) => a - b);
  const dentro = (u, v) => rects.some(r => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1);
  const cel = [];
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) {
    cel.push({ i, j, u0: us[i], u1: us[i + 1], v0: vs[j], v1: vs[j + 1], in: dentro((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2) });
  }
  const get = (i, j) => cel.find(c => c.i === i && c.j === j);
  return { us, vs, cel, get };
}
function bordesUnion(rects) {
  const { us, vs, cel, get } = celdasUnion(rects);
  const lados = [];
  cel.filter(c => c.in).forEach(c => {
    const vec = (i, j) => { const x = get(i, j); return x && x.in; };
    if (!vec(c.i, c.j - 1)) lados.push({ eje: 'u', c: c.v0, a: c.u0, b: c.u1, dentro: 1 });
    if (!vec(c.i, c.j + 1)) lados.push({ eje: 'u', c: c.v1, a: c.u0, b: c.u1, dentro: -1 });
    if (!vec(c.i - 1, c.j)) lados.push({ eje: 'v', c: c.u0, a: c.v0, b: c.v1, dentro: 1 });
    if (!vec(c.i + 1, c.j)) lados.push({ eje: 'v', c: c.u1, a: c.v0, b: c.v1, dentro: -1 });
  });
  // unir tramos colineales contiguos
  lados.sort((x, y) => (x.eje < y.eje ? -1 : x.eje > y.eje ? 1 : 0) || x.c - y.c || x.dentro - y.dentro || x.a - y.a);
  const out = [];
  lados.forEach(l => {
    const p = out[out.length - 1];
    if (p && p.eje === l.eje && Math.abs(p.c - l.c) < EPS && p.dentro === l.dentro && Math.abs(p.b - l.a) < EPS) p.b = l.b;
    else out.push({ ...l });
  });
  void us; void vs;
  return out;
}

// --------------------------------------------------------------------------
// Controles de órbita (propios: sin dependencias)
// --------------------------------------------------------------------------
class Orbita {
  constructor(el, alCambiar) {
    this.el = el; this.alCambiar = alCambiar; this.punteros = new Map();
    this.theta = 0; this.phi = 1; this.r = 20; this.rmin = 5; this.rmax = 80; this.target = [0, 1, 0];
    this._d = (e) => this.down(e); this._m = (e) => this.move(e); this._u = (e) => this.up(e); this._w = (e) => this.wheel(e); this._k = (e) => this.key(e);
    el.addEventListener('pointerdown', this._d); el.addEventListener('pointermove', this._m);
    el.addEventListener('pointerup', this._u); el.addEventListener('pointercancel', this._u); el.addEventListener('pointerleave', this._u);
    el.addEventListener('wheel', this._w, { passive: false }); el.addEventListener('keydown', this._k);
  }
  down(e) { this.el.setPointerCapture?.(e.pointerId); this.punteros.set(e.pointerId, [e.clientX, e.clientY]); this.el.classList.add('girando'); }
  move(e) {
    if (!this.punteros.has(e.pointerId)) return;
    const prev = this.punteros.get(e.pointerId);
    if (this.punteros.size === 1) {
      this.theta -= (e.clientX - prev[0]) * 0.0085;
      this.phi = Math.min(1.32, Math.max(0.1, this.phi - (e.clientY - prev[1]) * 0.0085));
      this.punteros.set(e.pointerId, [e.clientX, e.clientY]);
    } else if (this.punteros.size === 2) {
      const [a, b] = [...this.punteros.values()];
      const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
      this.punteros.set(e.pointerId, [e.clientX, e.clientY]);
      const [c, d] = [...this.punteros.values()];
      const d1 = Math.hypot(c[0] - d[0], c[1] - d[1]);
      if (d0 > 0 && d1 > 0) this.zoom(d0 / d1);
    }
    this.alCambiar();
  }
  up(e) { this.punteros.delete(e.pointerId); if (!this.punteros.size) this.el.classList.remove('girando'); }
  wheel(e) { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); this.alCambiar(); }
  key(e) {
    const k = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key];
    if (k) { e.preventDefault(); this.theta += k[0]; this.phi = Math.min(1.32, Math.max(0.1, this.phi + k[1])); this.alCambiar(); }
    else if (e.key === '+' || e.key === '=') { this.zoom(0.88); this.alCambiar(); }
    else if (e.key === '-') { this.zoom(1.12); this.alCambiar(); }
  }
  zoom(f) { this.r = Math.min(this.rmax, Math.max(this.rmin, this.r * f)); }
  aplicar(cam) {
    const t = this.target;
    cam.position.set(t[0] + this.r * Math.sin(this.phi) * Math.sin(this.theta), t[1] + this.r * Math.cos(this.phi), t[2] + this.r * Math.sin(this.phi) * Math.cos(this.theta));
    cam.lookAt(t[0], t[1], t[2]);
  }
  destruir() {
    const el = this.el;
    el.removeEventListener('pointerdown', this._d); el.removeEventListener('pointermove', this._m);
    el.removeEventListener('pointerup', this._u); el.removeEventListener('pointercancel', this._u); el.removeEventListener('pointerleave', this._u);
    el.removeEventListener('wheel', this._w); el.removeEventListener('keydown', this._k);
  }
}

// --------------------------------------------------------------------------
// Visor
// --------------------------------------------------------------------------
class Visor {
  constructor(THREE, cont, geo, opts) {
    this.T = THREE; this.opts = opts; this.conTecho = true; this.geo = null;
    if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
    const movil = Math.min(window.innerWidth, window.innerHeight) < 700 || matchMedia('(pointer: coarse)').matches;
    this.movil = movil;
    // DOM
    const el = document.createElement('div');
    el.className = 'c3d';
    el.innerHTML = `
      <div class="c3d-lienzo" tabindex="0" role="img" aria-label="Modelo 3D de la casa. Arrastrá para girarla, usá la rueda o pellizcá para acercarte, o las flechas del teclado."></div>
      <div class="c3d-barra">
        <button type="button" data-c3d="techo" aria-pressed="false"><span class="l">Sacar el techo</span><span class="s">Sin techo</span></button>
        <button type="button" data-c3d="reset"><span class="l">Vista inicial</span><span class="s">Inicio</span></button>
        ${document.fullscreenEnabled ? '<button type="button" data-c3d="full"><span class="l">Pantalla completa</span><span class="s">Ampliar</span></button>' : ''}
        ${opts.alCerrar ? '<button type="button" data-c3d="cerrar"><span class="l">Ver la foto</span><span class="s">Foto</span></button>' : ''}
      </div>
      <p class="c3d-ayuda">Arrastrá para girar · ${movil ? 'pellizcá' : 'rueda del mouse'} para acercar</p>`;
    cont.appendChild(el);
    this.el = el; this.lienzo = el.querySelector('.c3d-lienzo');
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, movil ? 1.5 : 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
    this.lienzo.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#DCE9F4');
    this.scene.fog = new THREE.Fog('#DCE9F4', 70, 170);
    this.cam = new THREE.PerspectiveCamera(36, 1.6, 0.1, 400);
    this.g = { entorno: new THREE.Group(), casa: new THREE.Group(), techo: new THREE.Group() };
    Object.values(this.g).forEach(x => this.scene.add(x));
    this.materiales();
    this.luces();
    this.orb = new Orbita(this.lienzo, () => this.pedir());
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-c3d]'); if (!b) return;
      const a = b.dataset.c3d;
      if (a === 'techo') this.techo(!this.conTecho);
      else if (a === 'reset') this.vistaInicial(true);
      else if (a === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => {}); }
      else if (a === 'cerrar') opts.alCerrar?.();
    });
    this._fs = () => { const b = el.querySelector('[data-c3d="full"]'); const fs = document.fullscreenElement === el; if (b) b.innerHTML = fs ? '<span class="l">Salir de pantalla completa</span><span class="s">Salir</span>' : '<span class="l">Pantalla completa</span><span class="s">Ampliar</span>'; this.medir(); };
    document.addEventListener('fullscreenchange', this._fs);
    this.ro = new ResizeObserver(() => this.medir());
    this.ro.observe(this.lienzo);
    this.actualizar(geo, true);
    this.medir();
  }
  materiales() {
    const T = this.T;
    const m = (c, o = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85, metalness: 0 }, o));
    const tex = (w, h, pintar, rep = true) => {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; pintar(cv.getContext('2d'), w, h);
      const t = new T.CanvasTexture(cv); t.encoding = T.sRGBEncoding; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
    };
    const chapa = tex(64, 8, (cx) => { for (let i = 0; i < 64; i++) { const k = 0.5 + 0.5 * Math.sin(i / 64 * Math.PI * 8); const c = Math.round(128 + 50 * k); cx.fillStyle = `rgb(${c},${c + 6},${c + 12})`; cx.fillRect(i, 0, 1, 8); } });
    const teja = tex(64, 64, (cx) => { for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const k = 0.5 + 0.5 * Math.sin(x / 64 * Math.PI * 4); const fila = (y % 16) < 2 ? 0.55 : 1; cx.fillStyle = `rgb(${Math.round((122 + 38 * k) * fila)},${Math.round((58 + 18 * k) * fila)},${Math.round((40 + 10 * k) * fila)})`; cx.fillRect(x, y, 1, 1); } });
    const ladrillo = tex(64, 64, (cx) => { cx.fillStyle = '#E6D7C7'; cx.fillRect(0, 0, 64, 64); cx.fillStyle = '#B5653A'; for (let f = 0; f < 8; f++) for (let k = -1; k < 3; k++) cx.fillRect(k * 32 + (f % 2) * 16 + 1, f * 8 + 1, 30, 6); });
    this.M = {
      muro: m('#EFE6D6'), muroClaro: m('#F5F4F0'), muroLad: m('#ffffff', { map: ladrillo }), zocalo: m('#B9AE9C'), interior: m('#F3EEE6'),
      pasto: m('#9DBB7E', { roughness: 1 }), pastoFuera: m('#B7C9A3', { roughness: 1 }), vereda: m('#D9D4CA'), calle: m('#6E737A', { roughness: 0.95 }), cordon: m('#C9C5BD'),
      vidrio: m('#9DBAD5', { roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.55 }),
      marcoAlu: m('#A3A9B1', { metalness: 0.4, roughness: 0.4 }), marcoNegro: m('#2B2F35', { metalness: 0.3, roughness: 0.5 }), marcoMadera: m('#7A5230'), marcoPvc: m('#F2F2F0'),
      puerta: m('#6A4A33'), madera: m('#8B5E34'), tronco: m('#6B4F3A'), copa: m('#6E9A5B', { roughness: 1 }), copa2: m('#86AE6E', { roughness: 1 }),
      cerco: m('#CFC2B0'), metal: m('#7C8590', { metalness: 0.5, roughness: 0.45 }), listones: m('#9A6B3F'),
      chapa: m('#ffffff', { map: chapa, metalness: 0.55, roughness: 0.42, side: T.DoubleSide }), teja: m('#ffffff', { map: teja, roughness: 0.8, side: T.DoubleSide }),
      membrana: m('#A9B0B8', { roughness: 0.9 }), cantoChapa: m('#7E8792', { metalness: 0.5, roughness: 0.45 }), cantoTeja: m('#8C3E26'),
      cielo: m('#D8C3A0', { side: T.DoubleSide }), muroDoble: m('#EFE6D6', { side: T.DoubleSide }), muroClaroDoble: m('#F5F4F0', { side: T.DoubleSide }), muroLadDoble: m('#ffffff', { map: ladrillo, side: T.DoubleSide })
    };
  }
  luces() {
    const T = this.T;
    this.scene.add(new T.HemisphereLight('#EEF5FF', '#8A9A70', 0.75));
    const sol = new T.DirectionalLight('#FFF4E0', 1.35);
    sol.castShadow = true; sol.shadow.mapSize.set(this.movil ? 1024 : 2048, this.movil ? 1024 : 2048);
    sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.02;
    this.sol = sol; this.scene.add(sol); this.scene.add(sol.target);
  }
  // --- construir la escena con la geometría ---
  limpiar(gr) {
    for (let i = gr.children.length - 1; i >= 0; i--) {
      const o = gr.children[i];
      o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.userData.propio && x.material) { if (x.material.map) x.material.map.dispose(); x.material.dispose(); } });
      gr.remove(o);
    }
  }
  actualizar(geo, inicial = false) {
    const clave = JSON.stringify(geo);
    if (!inicial && clave === this.clave) return;
    this.clave = clave; this.geo = geo;
    Object.values(this.g).forEach(gr => this.limpiar(gr));
    this.construir(geo);
    const us = geo.rooms.map(r => r.u0).concat(geo.rooms.map(r => r.u1)), vs = geo.rooms.map(r => r.v1);
    const centro = [(Math.min(...us) + Math.max(...us)) / 2, 1.3, Math.max(...vs) / 2];
    const span = Math.max(Math.max(...us) - Math.min(...us), Math.max(...vs) * 1.6);
    this.orb.target = centro; this.orb.rmin = Math.max(6, span * 0.5); this.orb.rmax = span * 4 + 20;
    const sol = this.sol, LA = geo.loteAncho, LF = geo.loteFondo;
    sol.position.set(centro[0] - 14, 22, centro[2] + 18); sol.target.position.set(centro[0], 0, centro[2]);
    const ext = Math.max(LF, LA) * 0.85 + 6;
    Object.assign(sol.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 120 });
    sol.shadow.camera.updateProjectionMatrix();
    if (inicial) this.vistaInicial(false);
    this.techo(this.conTecho, false);
    this.pedir();
  }
  vistaInicial(animar) {
    const geo = this.geo;
    const us = geo.rooms.map(r => r.u0).concat(geo.rooms.map(r => r.u1)), vs = geo.rooms.map(r => r.v1);
    const span = Math.max(Math.max(...us) - Math.min(...us), Math.max(...vs) * 1.6);
    const dir = [-0.82, 0.3, 0.6], n = Math.hypot(...dir);
    const fin = { theta: Math.atan2(dir[0], dir[2]), phi: Math.acos(dir[1] / n) + (this.conTecho ? 0 : -0.45), r: span * 1.15 + 6 };
    this.animarA(fin, animar);
  }
  animarA(fin, animar = true) {
    const o = this.orb;
    if (!animar) { Object.assign(o, fin); this.pedir(); return; }
    const ini = { theta: o.theta, phi: o.phi, r: o.r };
    let dt = fin.theta - ini.theta; dt = ((dt + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    const t0 = performance.now(), dur = 450;
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      o.theta = ini.theta + dt * e; o.phi = ini.phi + (fin.phi - ini.phi) * e; o.r = ini.r + (fin.r - ini.r) * e;
      this.dibujar();
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }
  techo(con, animar = true) {
    this.conTecho = con;
    this.g.techo.visible = con;
    const b = this.el.querySelector('[data-c3d="techo"]');
    if (b) { b.setAttribute('aria-pressed', con ? 'false' : 'true'); b.innerHTML = con ? '<span class="l">Sacar el techo</span><span class="s">Sin techo</span>' : '<span class="l">Poner el techo</span><span class="s">Con techo</span>'; }
    if (animar) { const o = this.orb; this.animarA({ theta: o.theta, phi: con ? Math.max(o.phi, 1.05) : Math.min(o.phi, 0.72), r: o.r }, true); }
    else this.pedir();
  }
  medir() {
    const r = this.lienzo.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    this.el.classList.toggle('c3d-chico', r.width < 560);
    this.renderer.setSize(r.width, r.height, false);
    this.cam.aspect = r.width / r.height; this.cam.updateProjectionMatrix();
    this.pedir();
  }
  pedir() { if (this._pend) return; this._pend = requestAnimationFrame(() => { this._pend = 0; this.dibujar(); }); }
  dibujar() { this.orb.aplicar(this.cam); this.renderer.render(this.scene, this.cam); }
  destruir() {
    cancelAnimationFrame(this._pend); this.ro.disconnect(); this.orb.destruir();
    document.removeEventListener('fullscreenchange', this._fs);
    Object.values(this.g).forEach(gr => this.limpiar(gr));
    Object.values(this.M).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
    this.renderer.dispose(); this.renderer.forceContextLoss?.();
    this.el.remove();
  }

  construir(geo) {
    const T = this.T, M = this.M, G = this.g;
    const add = (gr, mesh, sombra = true) => { mesh.castShadow = sombra; mesh.receiveShadow = true; gr.add(mesh); return mesh; };
    const caja = (gr, x0, y0, z0, x1, y1, z1, mat, sombra = true) => {
      const a = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], b = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
      if (b[0] - a[0] < 1e-3 || b[1] - a[1] < 1e-3 || b[2] - a[2] < 1e-3) return null;
      const geom = new T.BoxGeometry(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      if (mat.map && mat.map !== M.chapa.map && mat.map !== M.teja.map) {
        const P = geom.attributes.position, N = geom.attributes.normal, UV = geom.attributes.uv;
        for (let i = 0; i < P.count; i++) {
          const x = P.getX(i) + c[0], y = P.getY(i) + c[1], z = P.getZ(i) + c[2], nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i));
          if (ny > 0.5) UV.setXY(i, x * 2, z * 2); else if (nx > 0.5) UV.setXY(i, z * 2, y * 2); else UV.setXY(i, x * 2, y * 2);
        }
        UV.needsUpdate = true;
      }
      const mm = add(gr, new T.Mesh(geom, mat), sombra);
      mm.position.set(c[0], c[1], c[2]); return mm;
    };
    const malla = (gr, tris, mat, sombra = true) => { // tris: [[x,y,z,u,v] × 3]...
      const pos = [], uv = [];
      tris.forEach(t => t.forEach(p => { pos.push(p[0], p[1], p[2]); uv.push(p[3] || 0, p[4] || 0); }));
      if (!pos.length) return null;
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      return add(gr, new T.Mesh(g, mat), sombra);
    };
    const rooms = geo.rooms, solid = rooms.filter(r => !r.semi), HM = geo.HM;
    const RET = geo.ret, LA = geo.loteAncho, LF = geo.loteFondo;
    const estilo = geo.fachada || 'revoque';
    const matMuro = estilo === 'ladrillo' ? M.muroLad : estilo === 'contemporanea' ? M.muroClaro : M.muro;
    const matMuroDoble = estilo === 'ladrillo' ? M.muroLadDoble : estilo === 'contemporanea' ? M.muroClaroDoble : M.muroDoble;
    const matMarco = estilo === 'contemporanea' ? M.marcoNegro : ({ madera: M.marcoMadera, pvc: M.marcoPvc }[geo.abert] || M.marcoAlu);
    const dentro = (u, v, lista) => lista.some(r => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1);

    // ---- entorno: lote, calle, vereda, cerco, vegetación ----
    const E = G.entorno;
    caja(E, -RET - 14, -0.06, -16, LF + 16, -0.01, LA + 18, M.pastoFuera, false);
    caja(E, -RET, -0.01, 0, LF - RET, 0.0, LA, M.pasto, false);
    caja(E, -RET - 2.6, -0.01, -16, -RET, 0.04, LA + 18, M.vereda, false);
    caja(E, -RET - 2.75, -0.01, -16, -RET - 2.6, 0.16, LA + 18, M.cordon, false);
    caja(E, -RET - 12, -0.03, -16, -RET - 2.75, 0.0, LA + 18, M.calle, false);
    caja(E, -RET, 0, -0.1, LF - RET, 1.0, -0.02, M.cerco);
    caja(E, LF - RET - 0.08, 0, 0, LF - RET, 1.0, LA, M.cerco);
    caja(E, -RET, 0, LA, LF - RET, 0.45, LA + 0.08, M.cerco);
    rooms.forEach(r => caja(E, r.u0 - 0.5, 0, Math.max(0, r.v0 - 0.5), r.u1 + 0.5, 0.035, r.v1 + 0.5, M.vereda, false));
    rooms.filter(r => r.semi).forEach(r => caja(E, r.u0, 0, r.v0, r.u1, 0.06, r.v1, M.vereda, false));
    const est = rooms.find(x => x.id === 'estar'), pAcc = geo.doors.find(d => d.r === 'estar' && d.e === 'u0');
    const umin = Math.min(...rooms.map(r => r.u0));
    if (est && pAcc) { const vv = est.v0 + pAcc.p + pAcc.w / 2; caja(E, -RET, 0, vv - 0.6, umin, 0.03, vv + 0.6, M.vereda, false); }
    const arbol = (u, v, h = 4.5, r = 1.6) => {
      const tr = add(E, new T.Mesh(new T.CylinderGeometry(0.12, 0.16, h * 0.45, 8), M.tronco)); tr.position.set(u, h * 0.225, v);
      const c1 = add(E, new T.Mesh(new T.IcosahedronGeometry(r, 1), M.copa)); c1.position.set(u, h * 0.62, v);
      const c2 = add(E, new T.Mesh(new T.IcosahedronGeometry(r * 0.7, 1), M.copa2)); c2.position.set(u + r * 0.45, h * 0.72, v + r * 0.3);
    };
    arbol(LF - RET - 2.5, LA - 2.2, 5.5, 1.9); arbol(-RET - 1.4, 1.2, 4.2, 1.3);
    const vmax = Math.max(...rooms.map(r => r.v1)), umax = Math.max(...rooms.map(r => r.u1));
    [[-1.2, vmax + 0.9], [-0.4, vmax + 1.3], [umax * 0.45, vmax + 1.0], [umax * 0.75, vmax + 0.9]].forEach(([u, v]) => {
      if (v < LA - 0.5 && !dentro(u, v, rooms) && !(geo.coch && u > geo.coch.u0 - 0.6 && u < geo.coch.u1 + 0.6 && v > geo.coch.v0 - 0.6 && v < geo.coch.v1 + 0.6)) {
        const b = add(E, new T.Mesh(new T.IcosahedronGeometry(0.55, 1), M.copa2)); b.position.set(u, 0.33, v); b.scale.y = 0.75;
      }
    });

    // ---- piso de los locales: la planta (SVG de la vivienda tipo) o un plano simple ----
    this.piso(geo);

    // ---- muros con aberturas ----
    const C = G.casa;
    const HT = HM - 0.05; // la pared termina apenas abajo del techo (si coinciden, se ve una línea)
    const segs = muros(rooms), abs = aberturas(geo);
    segs.forEach(s => {
      const th = s.t === 'int' ? 0.12 : s.t === 'med' ? 0.18 : 0.2;
      const ext = s.t === 'int' ? 0 : th / 2;
      let c0 = s.c - th / 2, c1 = s.c + th / 2;
      if (s.t === 'med') { c0 = 0; c1 = 0.18; }
      const mat = s.t === 'int' ? M.interior : matMuro;
      const box = (p0, p1, y0, y1, m = mat, d0 = c0, d1 = c1) => s.eje === 'u' ? caja(C, p0, y0, d0, p1, y1, d1, m) : caja(C, d0, y0, p0, d1, y1, p1, m);
      const ops = abs.filter(o => o.eje === s.eje && Math.abs(o.c - s.c) < 1e-3 && o.b > s.a + 1e-3 && o.a < s.b - 1e-3).sort((x, y) => x.a - y.a);
      let cur = s.a - ext;
      const zoc = (p0, p1, y1) => { if (s.t !== 'int' && y1 > 0) box(p0, p1, 0, Math.min(0.35, y1), M.zocalo, c0 - 0.015, c1 + 0.015); };
      ops.forEach(o => {
        const a = Math.max(o.a, s.a), b = Math.min(o.b, s.b);
        box(cur, a, 0, HT); zoc(cur, a, HT);
        if (o.y0 > 0) { box(a, b, 0, o.y0); zoc(a, b, o.y0); }
        box(a, b, o.y1, HT);
        if (s.t !== 'int') {
          const fe = 0.05, mid0 = (c0 + c1) / 2 - 0.03, mid1 = (c0 + c1) / 2 + 0.03;
          if (o.tipo === 'ventana') {
            const vid = box(a, b, o.y0 + fe, o.y1 - fe, M.vidrio, mid0 + 0.02, mid1 - 0.02); if (vid) vid.castShadow = false;
            box(a, a + fe, o.y0, o.y1, matMarco, mid0, mid1); box(b - fe, b, o.y0, o.y1, matMarco, mid0, mid1);
            box(a, b, o.y0, o.y0 + fe, matMarco, mid0, mid1); box(a, b, o.y1 - fe, o.y1, matMarco, mid0, mid1);
            if (b - a > 0.9) box((a + b) / 2 - 0.025, (a + b) / 2 + 0.025, o.y0, o.y1, matMarco, mid0, mid1);
            const so = s.out[s.eje === 'u' ? 1 : 0] || 1; // alféizar hacia afuera
            box(a - 0.06, b + 0.06, o.y0 - 0.04, o.y0, M.zocalo, so > 0 ? c1 - 0.05 : c0 - 0.05, so > 0 ? c1 + 0.05 : c0 + 0.05);
          } else {
            box(a, a + fe, 0, o.y1, matMarco, mid0, mid1); box(b - fe, b, 0, o.y1, matMarco, mid0, mid1); box(a, b, o.y1 - fe, o.y1, matMarco, mid0, mid1);
            box(a + fe, b - fe, 0.01, o.y1 - fe, M.puerta, mid0 + 0.005, mid1 - 0.005);
            if (o.w >= 0.9) box(a + 0.15, b - 0.15, 1.15, 1.85, M.vidrio, mid0 - 0.002, mid1 + 0.002);
          }
        }
        cur = b;
      });
      box(cur, s.b + ext, 0, HT); zoc(cur, s.b + ext, HT);
    });
    // revestimiento de listones (fachada contemporánea), junto a la puerta de entrada
    if (estilo === 'contemporanea' && est && pAcc) {
      const v0 = est.v0 + pAcc.p + pAcc.w + 0.15;
      caja(C, est.u0 - 0.13, 0.35, v0, est.u0 - 0.1, HM - 0.05, Math.min(est.v1 - 0.2, v0 + 2.2), M.listones);
    }

    // ---- techo ----
    const R = G.techo;
    const plana = geo.techo === 'plana';
    const AL0 = plana ? 0 : geo.AL;
    const rects = rooms.map(r => ({ u0: r.u0 - AL0, u1: r.u1 + AL0, v0: Math.abs(r.v0) < EPS ? 0 : r.v0 - AL0, v1: r.v1 + AL0 }));
    const F = funcionTecho(geo, rects);
    const h = F.h, esp = plana ? 0.25 : 0.12;
    const { cel } = celdasUnion(rects);
    const matTecho = plana ? M.membrana : geo.techoMat === 'teja' ? M.teja : M.chapa;
    const matCanto = plana ? matMuro : geo.techoMat === 'teja' ? M.cantoTeja : M.cantoChapa;
    const arriba = [], abajo = [];
    const tri = (A, B, Cc, lista, inv = false) => {
      // uv según la dirección de la pendiente: los nervios de la chapa (o las tejas) bajan con el agua
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2];
      let nx = uy * vz - uz * vy, nz = ux * vy - uy * vx; const ln = Math.hypot(nx, nz);
      let d = [0, 1]; if (ln > 0.02) d = [nx / ln, nz / ln];
      const p = [-d[1], d[0]];
      const uv = (P) => [P[0], P[1], P[2], (P[0] * p[0] + P[2] * p[1]) * 3.2, (P[0] * d[0] + P[2] * d[1]) * 3.2];
      lista.push(inv ? [uv(A), uv(Cc), uv(B)] : [uv(A), uv(B), uv(Cc)]);
    };
    cel.filter(c => c.in).forEach(c => {
      const nu = Math.max(1, Math.ceil((c.u1 - c.u0) / 0.3)), nv = Math.max(1, Math.ceil((c.v1 - c.v0) / 0.3));
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const u0 = c.u0 + (c.u1 - c.u0) * i / nu, u1 = c.u0 + (c.u1 - c.u0) * (i + 1) / nu, v0 = c.v0 + (c.v1 - c.v0) * j / nv, v1 = c.v0 + (c.v1 - c.v0) * (j + 1) / nv;
        const h00 = h(u0, v0), h10 = h(u1, v0), h01 = h(u0, v1), h11 = h(u1, v1), hc = h((u0 + u1) / 2, (v0 + v1) / 2);
        const P = (u, v, y) => [u, y, v];
        const diag1 = Math.abs(hc - (h00 + h11) / 2) <= Math.abs(hc - (h10 + h01) / 2);
        const q = (dy, lista, inv) => {
          const a = P(u0, v0, h00 - dy), b = P(u1, v0, h10 - dy), cc = P(u0, v1, h01 - dy), d = P(u1, v1, h11 - dy);
          if (diag1) { tri(a, d, b, lista, inv); tri(a, cc, d, lista, inv); } else { tri(a, cc, b, lista, inv); tri(b, cc, d, lista, inv); }
        };
        q(0, arriba, false); q(esp, abajo, true);
      }
    });
    malla(R, arriba, matTecho);
    malla(R, abajo, plana ? M.interior : M.cielo, false);
    // cantos (cenefa) por todo el borde
    const cantos = [];
    bordesUnion(rects).forEach(b => {
      const n = Math.max(1, Math.ceil((b.b - b.a) / 0.3));
      for (let k = 0; k < n; k++) {
        const t0 = b.a + (b.b - b.a) * k / n, t1 = b.a + (b.b - b.a) * (k + 1) / n;
        const p = (t) => b.eje === 'u' ? [t, b.c] : [b.c, t];
        const [u0, v0] = p(t0), [u1, v1] = p(t1);
        const A = [u0, h(u0, v0), v0], B = [u1, h(u1, v1), v1], C2 = [u1, h(u1, v1) - esp, v1], D = [u0, h(u0, v0) - esp, v0];
        cantos.push([A, B, C2].map(x => [...x, 0, 0]), [A, C2, D].map(x => [...x, 0, 0]));
      }
    });
    const mc = malla(R, cantos, matCanto); if (mc) { mc.material = matCanto.clone(); mc.material.side = T.DoubleSide; mc.userData.propio = true; }
    // parapeto del techo plano
    if (plana) {
      bordesUnion(rects).forEach(b => {
        const d0 = b.c, d1 = b.c + 0.2 * b.dentro;
        if (b.eje === 'u') caja(R, b.a, HM, d0, b.b, HM + 0.6, d1, matMuro); else caja(R, d0, HM, b.a, d1, HM + 0.6, b.b, matMuro);
      });
    }
    // hastiales y tímpanos: muro exterior desde la altura de muro hasta abajo del techo
    const hastial = [];
    segs.filter(s => s.t !== 'int').forEach(s => {
      const ext = 0.1, cc = s.t === 'med' ? 0 : s.c + (s.eje === 'u' ? s.out[1] : s.out[0]) * 0.1; // en la cara exterior del muro
      const a = s.a - ext, b = s.b + ext, n = Math.max(1, Math.ceil((b - a) / 0.2));
      for (let k = 0; k < n; k++) {
        const t0 = a + (b - a) * k / n, t1 = a + (b - a) * (k + 1) / n;
        const P = (t) => s.eje === 'u' ? [t, cc] : [cc, t];
        const [u0, v0] = P(t0), [u1, v1] = P(t1);
        const y0 = h(u0, v0) - esp, y1 = h(u1, v1) - esp;
        if (y0 <= HT + 0.01 && y1 <= HT + 0.01) continue;
        const A = [u0, HT - 0.01, v0], B = [u1, HT - 0.01, v1], C2 = [u1, Math.max(HT, y1), v1], D = [u0, Math.max(HT, y0), v0];
        const uvL = (X) => [...X, (X[0] + X[2]) * 2, X[1] * 2];
        hastial.push([A, B, C2].map(uvL), [A, C2, D].map(uvL));
      }
    });
    malla(R, hastial, matMuroDoble);
    // postes de la galería
    rooms.filter(r => r.semi).forEach(r => {
      [[r.u0, r.v0], [r.u0, r.v1], [r.u1, r.v0], [r.u1, r.v1]].forEach(([pu, pv]) => {
        if (pv <= EPS) return;
        if ([-0.05, 0.05].some(a => [-0.05, 0.05].some(b => dentro(pu + a, pv + b, solid)))) return;
        const iu = pu === r.u0 ? 0.1 : -0.1, iv = pv === r.v0 ? 0.1 : -0.1;
        caja(C, pu + iu - 0.075, 0, pv + iv - 0.075, pu + iu + 0.075, h(pu + iu, pv + iv) - esp, pv + iv + 0.075, estilo === 'contemporanea' ? M.marcoNegro : M.madera);
      });
    });
    // cochera semicubierta
    if (geo.coch) {
      const c = geo.coch;
      [[c.u0 + 0.1, c.v0 + 0.1], [c.u0 + 0.1, c.v1 - 0.1], [c.u1 - 0.1, c.v0 + 0.1], [c.u1 - 0.1, c.v1 - 0.1]].forEach(([pu, pv]) => caja(C, pu - 0.05, 0, pv - 0.05, pu + 0.05, 2.45, pv + 0.05, M.metal));
      caja(R, c.u0 - 0.15, 2.45, c.v0 - 0.15, c.u1 + 0.15, 2.51, c.v1 + 0.15, M.cantoChapa);
      caja(E, c.u0, 0, c.v0, c.u1, 0.05, c.v1, M.vereda, false);
    }
  }
  // Piso: la planta amueblada (SVG) recortada a la casa, o un plano simple con los nombres
  piso(geo) {
    const T = this.T, rooms = geo.rooms;
    const bu0 = Math.min(...rooms.map(r => r.u0)), bu1 = Math.max(...rooms.map(r => r.u1)), bv0 = 0, bv1 = Math.max(...rooms.map(r => r.v1));
    const px = 64, W = Math.round((bu1 - bu0) * px), H = Math.round((bv1 - bv0) * px);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d');
    const plano = new T.Mesh(new T.PlaneGeometry(bu1 - bu0, bv1 - bv0), null);
    const tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.anisotropy = 4;
    plano.material = new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.95 });
    plano.userData.propio = true;
    plano.rotation.x = -Math.PI / 2; plano.position.set((bu0 + bu1) / 2, 0.075, (bv0 + bv1) / 2); plano.receiveShadow = true;
    this.g.casa.add(plano);
    const simple = () => {
      cx.clearRect(0, 0, W, H);
      rooms.forEach(r => {
        const x = (r.u0 - bu0) * px, y = (r.v0 - bv0) * px, w = (r.u1 - r.u0) * px, hh = (r.v1 - r.v0) * px;
        cx.fillStyle = r.semi ? '#E9DCC6' : (r.banio || r.cocina) ? '#DDE8F2' : '#F3ECE0'; cx.fillRect(x, y, w, hh);
        if (r.n && !r.noLabel) {
          cx.fillStyle = '#1F2937'; cx.font = `700 ${Math.max(14, Math.min(26, w / 7))}px Inter, Arial, sans-serif`; cx.textAlign = 'center';
          cx.fillText(r.n, x + w / 2, y + hh / 2); cx.font = `400 ${Math.max(12, Math.min(20, w / 9))}px Inter, Arial, sans-serif`; cx.fillStyle = '#4B5563';
          cx.fillText(`${((r.u1 - r.u0) * (r.v1 - r.v0)).toFixed(1).replace('.', ',')} m²`, x + w / 2, y + hh / 2 + 24);
        }
      });
      tex.needsUpdate = true; this.pedir();
    };
    simple();
    if (!this.opts.planta) return;
    // Viviendas tipo: la planta amueblada. El SVG trae su origen (data-u0, data-v0) y escala (data-esc, px por metro).
    fetch(this.opts.planta).then(r => r.ok ? r.text() : Promise.reject()).then(txt => {
      const m = (k) => Number((txt.match(new RegExp(`data-${k}="([-\\d.]+)"`)) || [])[1]);
      const u0 = m('u0'), v0 = m('v0'), esc = m('esc');
      if (!isFinite(u0) || !isFinite(v0) || !esc) return;
      const img = new Image();
      img.onload = () => {
        cx.clearRect(0, 0, W, H);
        cx.drawImage(img, (bu0 - u0) * esc, (bv0 - v0) * esc, (bu1 - bu0) * esc, (bv1 - bv0) * esc, 0, 0, W, H);
        tex.needsUpdate = true; this.pedir();
      };
      img.src = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' }));
    }).catch(() => {});
  }
}
// (para pruebas locales)
export { celdasUnion, bordesUnion, funcionTecho, muros };
