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
// (07/12, Ronda D) Muebles orientativos en el piso del 3D de Armá tu casa (vista de arriba), como en
// las láminas de las viviendas tipo: cama y mesas de luz en los dormitorios, sillón y mesa con sillas
// en el estar, mesada con pileta y anafe en la cocina, y ducha, inodoro y lavatorio en el baño.
// Se apoyan contra la pared que no tiene puertas (y, si se puede, tampoco ventanas).
function amueblar(cx, geo, X, Y, px) {
  const abs = aberturas(geo);
  const lineas = '#6B7280', blanco = '#FFFFFF';
  const caja = (u0, v0, u1, v1, fill = blanco, rad = 4) => {
    const x = X(Math.min(u0, u1)), y = Y(Math.min(v0, v1)), w = Math.abs(u1 - u0) * px, h = Math.abs(v1 - v0) * px;
    cx.beginPath(); if (cx.roundRect) cx.roundRect(x, y, w, h, rad); else cx.rect(x, y, w, h);
    cx.fillStyle = fill; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = lineas; cx.stroke();
  };
  const circulo = (u, v, rM, fill = blanco) => { cx.beginPath(); cx.arc(X(u), Y(v), rM * px, 0, Math.PI * 2); cx.fillStyle = fill; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = lineas; cx.stroke(); };
  // Paredes del ambiente: largo, profundidad y si tienen puertas o ventanas
  const paredes = (r) => ['u0', 'u1', 'v0', 'v1'].map(e => {
    const g = edge(r, e), eje = g.du === 0 ? 'v' : 'u', c = g.du === 0 ? g.su : g.sv;
    const a0 = eje === 'v' ? r.v0 : r.u0, a1 = eje === 'v' ? r.v1 : r.u1;
    const en = abs.filter(o => o.eje === eje && Math.abs(o.c - c) < 0.2 && o.b > a0 + 0.05 && o.a < a1 - 0.05);
    // pared que no existe: el ambiente sigue en otro del mismo grupo (estar y cocina integrados, pasillo)
    const abierta = geo.rooms.some(x => x !== r && !x.semi && grupo(x) === grupo(r) && (eje === 'v'
      ? (Math.abs(x.u1 - c) < 0.05 || Math.abs(x.u0 - c) < 0.05) && x.v1 > a0 + 0.05 && x.v0 < a1 - 0.05
      : (Math.abs(x.v1 - c) < 0.05 || Math.abs(x.v0 - c) < 0.05) && x.u1 > a0 + 0.05 && x.u0 < a1 - 0.05));
    return { e, ln: g.ln, prof: eje === 'v' ? r.u1 - r.u0 : r.v1 - r.v0, puerta: abierta || en.some(o => o.tipo === 'puerta'), ventana: en.some(o => o.tipo === 'ventana') };
  });
  // Rectángulo de un mueble de ancho W (a lo largo de la pared) y fondo F, centrado en "c" (desde el inicio de la pared)
  const contra = (r, e, W, F, c) => {
    if (e === 'u0') return [r.u0, r.v0 + c - W / 2, r.u0 + F, r.v0 + c + W / 2];
    if (e === 'u1') return [r.u1 - F, r.v0 + c - W / 2, r.u1, r.v0 + c + W / 2];
    if (e === 'v0') return [r.u0 + c - W / 2, r.v0, r.u0 + c + W / 2, r.v0 + F];
    return [r.u0 + c - W / 2, r.v1 - F, r.u0 + c + W / 2, r.v1];
  };
  // Punto a "d" metros de la pared e, a "c" metros desde su inicio
  const punto = (r, e, c, d) => e === 'u0' ? [r.u0 + d, r.v0 + c] : e === 'u1' ? [r.u1 - d, r.v0 + c] : e === 'v0' ? [r.u0 + c, r.v0 + d] : [r.u0 + c, r.v1 - d];
  const elegir = (r, W, F, sinVentana = true) => {
    const ok = paredes(r).filter(p => !p.puerta && p.ln >= W && p.prof >= F + 0.5);
    ok.sort((a, b) => (sinVentana ? (a.ventana - b.ventana) : 0) || b.ln - a.ln);
    return ok[0] || null;
  };
  const opuesta = { u0: 'u1', u1: 'u0', v0: 'v1', v1: 'v0' };
  geo.rooms.forEach(r => {
    if (r.semi || r.noLabel) return;
    const nombre = String(r.n || '').toLowerCase();
    if (/^d|dormitorio/.test(r.id) || nombre.startsWith('dormitorio')) {
      const doble = r.id === 'd1' || /dormitorio 1|principal/.test(nombre);
      const BW = doble ? 1.4 : 0.9, BL = 1.9;
      const p = elegir(r, BW + (doble ? 0.9 : 0.5), BL) || elegir(r, BW, BL, false);
      if (!p) return;
      const c = p.ln / 2;
      const [u0, v0, u1, v1] = contra(r, p.e, BW, BL, c);
      caja(u0, v0, u1, v1);
      // almohadas contra la pared y el doblez de la frazada
      const n = doble ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const w = (BW - 0.15) / n;
        const sub = contra(r, p.e, w - 0.08, 0.3, c - (BW - 0.15) / 2 + w * (i + 0.5));
        const k = 0.05; const dd = p.e === 'u0' ? [k, 0] : p.e === 'u1' ? [-k, 0] : p.e === 'v0' ? [0, k] : [0, -k];
        caja(sub[0] + dd[0], sub[1] + dd[1], sub[2] + dd[0], sub[3] + dd[1], '#F3F4F6', 6);
      }
      const [fa, fb] = punto(r, p.e, c - BW / 2, 0.75), [fc, fd] = punto(r, p.e, c + BW / 2, 0.75);
      cx.beginPath(); cx.moveTo(X(fa), Y(fb)); cx.lineTo(X(fc), Y(fd)); cx.lineWidth = 2; cx.strokeStyle = lineas; cx.stroke();
      // mesas de luz
      if (p.ln >= BW + 1.0) [-1, 1].forEach(sg => { const m = contra(r, p.e, 0.45, 0.4, c + sg * (BW / 2 + 0.3)); caja(...m); });
      return;
    }
    if (r.banio) {
      const pd = paredes(r).find(x => x.puerta);
      const p = pd ? paredes(r).find(x => x.e === opuesta[pd.e]) : paredes(r).sort((a, b) => b.ln - a.ln)[0];
      if (!p) return;
      const L = p.ln;
      // ducha en una punta, inodoro al medio, lavatorio en la otra punta
      const du = Math.min(0.85, L * 0.42);
      const d = contra(r, p.e, du, Math.min(0.85, p.prof - 0.3), du / 2 + 0.02); caja(...d, '#EEF4FA', 2);
      const [dc, dv] = punto(r, p.e, du / 2, Math.min(0.85, p.prof - 0.3) / 2); circulo(dc, dv, 0.04, '#9CA3AF');
      if (L >= du + 0.55) {
        const ci = du + Math.min(0.45, (L - du) / 2);
        const t = contra(r, p.e, 0.4, 0.18, ci); caja(...t, blanco, 3);
        const [iu, iv] = punto(r, p.e, ci, 0.42); cx.beginPath(); cx.ellipse(X(iu), Y(iv), (p.e[0] === 'u' ? 0.24 : 0.18) * px, (p.e[0] === 'u' ? 0.18 : 0.24) * px, 0, 0, Math.PI * 2); cx.fillStyle = blanco; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = lineas; cx.stroke();
      }
      if (L >= du + 1.05) { const l = contra(r, p.e, 0.5, 0.4, L - 0.32); caja(...l, blanco, 10); const [lu, lv] = punto(r, p.e, L - 0.32, 0.22); circulo(lu, lv, 0.1, '#F3F4F6'); }
      return;
    }
    if (r.cocina) {
      if (geo.mueblesCocina === 'no') return;
      const p = paredes(r).filter(x => !x.puerta && x.prof >= 1.4).sort((a, b) => (a.ventana - b.ventana) * 0 || b.ln - a.ln)[0];
      if (!p) return;
      const largo = Math.min(p.ln - 0.1, 3.0);
      const ini = 0.05;
      const m = contra(r, p.e, largo, 0.6, ini + largo / 2); caja(...m, '#F9FAFB', 2);
      // pileta y anafe
      const pi = contra(r, p.e, 0.55, 0.4, ini + largo * 0.3); const k = 0.08, dd = p.e === 'u0' ? [k, 0] : p.e === 'u1' ? [-k, 0] : p.e === 'v0' ? [0, k] : [0, -k];
      caja(pi[0] + dd[0], pi[1] + dd[1], pi[2] + dd[0], pi[3] + dd[1], '#E5EEF6', 6);
      if (largo >= 1.5) { const ca = ini + largo * 0.72; [[-0.12, 0.18], [0.12, 0.18], [-0.12, 0.42], [0.12, 0.42]].forEach(([a, b]) => { const [qu, qv] = punto(r, p.e, ca + a, b); circulo(qu, qv, 0.08); }); }
      // heladera en la otra pared, si entra
      const q = paredes(r).find(x => x.e !== p.e && !x.puerta && x.e !== opuesta[p.e] && x.ln >= 1.4);
      if (q) { const h = contra(r, q.e, 0.7, 0.7, q.ln - 0.4); caja(...h, blanco, 3); }
      return;
    }
    if (/estar|comedor/.test(nombre)) {
      const ancho = r.u1 - r.u0, alto = r.v1 - r.v0;
      const sof = elegir(r, 2.4, 3.0);
      if (sof) { const s2 = contra(r, sof.e, 2.0, 0.85, sof.ln / 2); caja(...s2, '#F3F4F6', 8); const b = contra(r, sof.e, 1.8, 0.22, sof.ln / 2); caja(...b, '#E5E7EB', 6); }
      // mesa de comedor con 6 sillas, en la otra mitad
      const largaU = ancho >= alto;
      let cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2;
      if (sof) { const lejos = sof.e === 'u0' ? [1, 0] : sof.e === 'u1' ? [-1, 0] : sof.e === 'v0' ? [0, 1] : [0, -1]; const dist = (sof.e[0] === 'u' ? ancho : alto) * 0.22; cu += lejos[0] * dist; cv += lejos[1] * dist; }
      const TL = Math.min(1.6, (largaU ? ancho : alto) - 1.4), TW = 0.9;
      if (TL < 0.8) return;
      const [hu, hv] = largaU ? [TL / 2, TW / 2] : [TW / 2, TL / 2];
      [-1, 0, 1].forEach(i => [-1, 1].forEach(sg => {
        const su = largaU ? cu + i * TL / 3 : cu + sg * (hu + 0.22), sv = largaU ? cv + sg * (hv + 0.22) : cv + i * TL / 3;
        if (TL < 1.2 && i !== 0 && i !== -1) return;
        caja(su - 0.2, sv - 0.2, su + 0.2, sv + 0.2, blanco, 4);
      }));
      caja(cu - hu, cv - hv, cu + hu, cv + hv, '#F9FAFB', 4);
    }
  });
}

// Función de altura del techo (cara superior) según el tipo
function funcionTecho(geo, rects) {
  const HM = geo.HM, pend = geo.pend, AL = geo.techo === 'plana' ? 0 : geo.AL;
  if (geo.techo === 'plana') return { h: () => HM + 0.14, AL: 0, bordes: [] };
  const alFrente = geo.sentido === 'frente'; // (02/12) aguas hacia el frente y el fondo
  if (geo.techo === '1') return alFrente ? { h: (u) => HM + u * pend, AL, bordes: [] } : { h: (u, v) => HM + geo.sube - v * pend, AL, bordes: [] };
  // 2 y 4 aguas: altura = alero + pendiente × distancia L∞ al borde del techo
  // (para plantas ortogonales da limatesas y limahoyas a 45°). Sobre la medianera no hay alero.
  const bordes = bordesUnion(rects).filter(b => geo.techo === '4' || b.eje === (alFrente ? 'v' : 'u'));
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
// (02/12) Líneas del techo para el cómputo: cumbreras (horizontales), limatesas
// (aristas que bajan, convexas) y limahoyas (canales, cóncavas). Se miden sobre la
// misma superficie del 3D: cada punto del techo cae en una de 4 direcciones (±u, ±v);
// donde cambia la dirección hay una línea. Devuelve metros reales (con la pendiente).
function rectsTecho(geo) {
  const AL0 = geo.techo === 'plana' ? 0 : geo.AL;
  return geo.rooms.map(r => ({ u0: r.u0 - AL0, u1: r.u1 + AL0, v0: Math.abs(r.v0) < EPS ? 0 : r.v0 - AL0, v1: r.v1 + AL0 }));
}
const cacheLineas = new Map();
function lineasTecho(geo, paso = 0.05) {
  const out = { cumbrera: 0, limatesa: 0, limahoya: 0 };
  if (!geo || geo.techo === 'plana' || geo.techo === '1') return out;
  const clave = JSON.stringify([geo.techo, geo.sentido, geo.pend, geo.AL, paso, geo.rooms.map(r => [r.u0, r.u1, r.v0, r.v1])]);
  if (cacheLineas.has(clave)) return { ...cacheLineas.get(clave) };
  if (cacheLineas.size > 40) cacheLineas.clear();
  const rects = rectsTecho(geo), F = funcionTecho(geo, rects), h = F.h, pend = geo.pend;
  const u0 = Math.min(...rects.map(r => r.u0)), u1 = Math.max(...rects.map(r => r.u1));
  const v0 = Math.min(...rects.map(r => r.v0)), v1 = Math.max(...rects.map(r => r.v1));
  const nu = Math.ceil((u1 - u0) / paso), nv = Math.ceil((v1 - v0) / paso);
  const dentro = (u, v) => rects.some(r => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1);
  const e = paso * 0.2, lab = new Int8Array(nu * nv).fill(-1);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = u0 + (i + 0.5) * paso, v = v0 + (j + 0.5) * paso;
    if (!dentro(u, v)) continue;
    const gu = h(u + e, v) - h(u - e, v), gv = h(u, v + e) - h(u, v - e);
    if (Math.abs(gu) < 1e-9 && Math.abs(gv) < 1e-9) { lab[i * nv + j] = 4; continue; }
    lab[i * nv + j] = Math.abs(gu) >= Math.abs(gv) ? (gu > 0 ? 0 : 1) : (gv > 0 ? 2 : 3); // 0:+u 1:-u 2:+v 3:-v
  }
  const fDiag = Math.sqrt(1 + pend * pend / 2);
  // Etiquetas: 0 sube hacia +u, 1 hacia −u, 2 hacia +v, 3 hacia −v. Cruce de la celda a a la b en el eje `eje`:
  // Λ si alguna de las dos sube hacia la otra (en ese eje); V si baja.
  const sumar = (i, j, i2, j2, eje) => {
    const a = lab[i * nv + j], b = lab[i2 * nv + j2];
    if (a === b || a < 0 || b < 0 || a === 4 || b === 4) return;
    const axA = a < 2 ? 'u' : 'v', axB = b < 2 ? 'u' : 'v';
    const haciaB = eje === 'u' ? a === 0 : a === 2, haciaA = eje === 'u' ? b === 1 : b === 3; // sube hacia el vecino
    if (axA === axB) {
      if (axA !== eje) return; // las dos caen de costado: no hay línea en este cruce
      if (haciaB && haciaA) out.cumbrera += paso; else if (!haciaB && !haciaA) out.limahoya += paso;
      return;
    }
    const conv = axA === eje ? haciaB : haciaA;
    const ml = (paso / Math.SQRT2) * fDiag;
    if (conv) out.limatesa += ml; else out.limahoya += ml;
  };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (i + 1 < nu) sumar(i, j, i + 1, j, 'u');
    if (j + 1 < nv) sumar(i, j, i, j + 1, 'v');
  }
  Object.keys(out).forEach(k => { out[k] = Math.round(out[k] * 10) / 10; });
  cacheLineas.set(clave, { ...out });
  return out;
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
// (02/12) Sol: posición aproximada con la latitud, la época y la hora solar.
// Orientativo (no es un estudio de asoleamiento): días de solsticio y equinoccio.
// --------------------------------------------------------------------------
const SOL_HORA = { manana: 9, mediodia: 12, tarde: 16 };
const SOL_DECL = { invierno: 23.44, equinoccio: 0, verano: -23.44 }; // hemisferio sur: invierno = 21 de junio
const RAD = Math.PI / 180;
/** Devuelve el acimut (rad, desde el norte hacia el este) y la altura (rad) del sol. */
function posSol(lat, hora, decl) {
  const H = (hora - 12) * 15 * RAD, d = decl * RAD, f = lat * RAD;
  const E = -Math.cos(d) * Math.sin(H);
  const N = Math.cos(f) * Math.sin(d) - Math.sin(f) * Math.cos(d) * Math.cos(H);
  const U = Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H);
  return { az: Math.atan2(E, N), alt: Math.asin(Math.max(-1, Math.min(1, U))) };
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
      <p class="c3d-ayuda">Arrastrá para girar · ${movil ? 'pellizcá' : 'rueda del mouse'} para acercar</p>
      ${geo.orient ? `<div class="c3d-sol" role="group" aria-label="El sol en la casa (hora solar, orientativo)">
        <div class="c3d-seg" role="group" aria-label="Hora">
          <button type="button" data-c3d-sol="hora:manana" aria-pressed="false"><span class="l">Mañana · 9 h</span><span class="s">9 h</span></button>
          <button type="button" data-c3d-sol="hora:mediodia" aria-pressed="true"><span class="l">Mediodía</span><span class="s">12 h</span></button>
          <button type="button" data-c3d-sol="hora:tarde" aria-pressed="false"><span class="l">Tarde · 16 h</span><span class="s">16 h</span></button>
        </div>
        <div class="c3d-seg" role="group" aria-label="Época del año">
          <button type="button" data-c3d-sol="epoca:invierno" aria-pressed="true"><span class="l">Invierno</span><span class="s">Inv.</span></button>
          <button type="button" data-c3d-sol="epoca:equinoccio" aria-pressed="false"><span class="l">Otoño y primavera</span><span class="s">Equin.</span></button>
          <button type="button" data-c3d-sol="epoca:verano" aria-pressed="false"><span class="l">Verano</span><span class="s">Ver.</span></button>
        </div>
        <p class="c3d-sol-nota">Sol orientativo, en hora solar</p>
      </div>` : ''}`;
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
    // (02/12) raiz: se espeja según de qué lado queda la medianera, para que el norte (y el sol) sean los reales
    this.raiz = new THREE.Group(); this.scene.add(this.raiz);
    Object.values(this.g).forEach(x => this.raiz.add(x));
    this.gNorte = new THREE.Group(); this.scene.add(this.gNorte);
    this.solCfg = { hora: 'mediodia', epoca: 'invierno' };
    this.sz = 1; this.inv = false;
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
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-c3d-sol]'); if (!b) return;
      const [k, v] = b.dataset.c3dSol.split(':');
      this.solCfg[k] = v;
      el.querySelectorAll(`[data-c3d-sol^="${k}:"]`).forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
      this.ponerSol(); this.pedir();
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
    const chapa = tex(128, 8, (cx) => { for (let i = 0; i < 128; i++) { const s0 = Math.sin(i / 128 * Math.PI * 8); const k = 0.5 + 0.5 * s0, br = Math.pow(Math.max(0, s0), 6) * 40; const c = Math.round(118 + 56 * k + br); cx.fillStyle = `rgb(${c},${c + 6},${c + 12})`; cx.fillRect(i, 0, 1, 8); } });
    const teja = tex(64, 64, (cx) => { for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const k = 0.5 + 0.5 * Math.sin(x / 64 * Math.PI * 4); const fila = (y % 16) < 2 ? 0.55 : 1; cx.fillStyle = `rgb(${Math.round((122 + 38 * k) * fila)},${Math.round((58 + 18 * k) * fila)},${Math.round((40 + 10 * k) * fila)})`; cx.fillRect(x, y, 1, 1); } });
    // (02/12) ladrillo con variación de tono por pieza; revoque con grano fino (mismo color base, apenas manchado)
    let semilla = 7; const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
    const ladrillo = tex(128, 128, (cx) => {
      cx.fillStyle = '#E2D3C2'; cx.fillRect(0, 0, 128, 128);
      for (let f = 0; f < 16; f++) for (let k = -1; k < 5; k++) {
        const t = 0.86 + azar() * 0.22; cx.fillStyle = `rgb(${Math.round(181 * t)},${Math.round(101 * t)},${Math.round(58 * t)})`;
        cx.fillRect(k * 32 + (f % 2) * 16 + 1, f * 8 + 1, 30, 6);
      }
    });
    const grano = (base) => tex(128, 128, (cx) => {
      cx.fillStyle = base; cx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 2600; i++) { const a = azar(); cx.fillStyle = a < 0.5 ? `rgba(0,0,0,${0.025 + azar() * 0.035})` : `rgba(255,255,255,${0.04 + azar() * 0.05})`; cx.fillRect(azar() * 128, azar() * 128, 1 + azar() * 1.6, 1 + azar() * 1.6); }
    });
    const revoque = grano('#EFE6D6'), revoqueClaro = grano('#F5F4F0');
    this.M = {
      muro: m('#ffffff', { map: revoque }), muroClaro: m('#ffffff', { map: revoqueClaro }), muroLad: m('#ffffff', { map: ladrillo }), zocalo: m('#B9AE9C'), interior: m('#F3EEE6'),
      pasto: m('#9DBB7E', { roughness: 1 }), pastoFuera: m('#B7C9A3', { roughness: 1 }), vereda: m('#D9D4CA'), calle: m('#6E737A', { roughness: 0.95 }), cordon: m('#C9C5BD'),
      vidrio: m('#9DBAD5', { roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.55 }),
      marcoAlu: m('#A3A9B1', { metalness: 0.4, roughness: 0.4 }), marcoNegro: m('#2B2F35', { metalness: 0.3, roughness: 0.5 }), marcoMadera: m('#7A5230'), marcoPvc: m('#F2F2F0'),
      puerta: m('#6A4A33'), madera: m('#8B5E34'), tronco: m('#6B4F3A'), copa: m('#6E9A5B', { roughness: 1 }), copa2: m('#86AE6E', { roughness: 1 }),
      cerco: m('#CFC2B0'), metal: m('#7C8590', { metalness: 0.5, roughness: 0.45 }), listones: m('#9A6B3F'),
      chapa: m('#ffffff', { map: chapa, metalness: 0.55, roughness: 0.42, side: T.DoubleSide }), teja: m('#ffffff', { map: teja, roughness: 0.8, side: T.DoubleSide }),
      membrana: m('#A9B0B8', { roughness: 0.9 }), cantoChapa: m('#7E8792', { metalness: 0.5, roughness: 0.45 }), cantoTeja: m('#8C3E26'),
      cielo: m('#D8C3A0', { side: T.DoubleSide }), muroDoble: m('#ffffff', { map: revoque, side: T.DoubleSide }), muroClaroDoble: m('#ffffff', { map: revoqueClaro, side: T.DoubleSide }), muroLadDoble: m('#ffffff', { map: ladrillo, side: T.DoubleSide })
    };
  }
  luces() {
    const T = this.T;
    this.scene.add(new T.HemisphereLight('#EEF5FF', '#8A9A70', 0.75));
    const sol = new T.DirectionalLight('#FFF4E0', 1.35);
    sol.castShadow = true; sol.shadow.mapSize.set(this.movil ? 1024 : 2048, this.movil ? 1024 : 2048);
    sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.02; sol.shadow.radius = 3;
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
    this.orientar(geo);
    this.construir(geo);
    const us = geo.rooms.map(r => r.u0).concat(geo.rooms.map(r => r.u1)), vs = geo.rooms.map(r => r.v1);
    const cu = (Math.min(...us) + Math.max(...us)) / 2, cv = Math.max(...vs) / 2;
    const centro = [this.inv ? geo.L - cu : cu, 1.3, this.sz * cv];
    const span = Math.max(Math.max(...us) - Math.min(...us), Math.max(...vs) * 1.6);
    this.orb.target = centro; this.orb.rmin = Math.max(6, span * 0.5); this.orb.rmax = span * 4 + 20;
    this.centro = centro;
    this.ponerSol();
    this.norte(geo);
    if (inicial) this.vistaInicial(false);
    this.techo(this.conTecho, false);
    this.pedir();
  }
  // (02/12) Orientación real: x = del frente hacia el fondo del lote; z = 90° a la derecha de x (vista desde arriba).
  // Si la medianera real queda del otro lado, se espeja todo en z; si la casa va dada vuelta (el estar al fondo),
  // se espeja la casa en x dentro de su lugar. Así el norte del 3D es el de la planta.
  orientar(geo) {
    const o = geo.orient;
    this.bx = o ? (o.fb + 180) : 180;
    // Viviendas tipo (con la planta amueblada de fondo): no se espejan, para que coincidan con sus láminas.
    // Quedan con el frente real y la medianera del lado que dibujan las láminas (igual de válido).
    const espejo = !!o && !this.opts.planta;
    this.sz = espejo ? (Math.cos(((o.medBien + 180) - (this.bx + 90)) * RAD) >= 0 ? 1 : -1) : 1;
    this.inv = espejo && !!o.invertir;
    this.raiz.scale.z = this.sz;
    [this.g.casa, this.g.techo].forEach(gr => { gr.scale.x = this.inv ? -1 : 1; gr.position.x = this.inv ? geo.L : 0; });
  }
  ponerSol() {
    const geo = this.geo, sol = this.sol;
    if (!geo || !this.centro) return;
    const o = geo.orient, c = this.centro;
    let dx = -14, dy = 22, dz = 18, alt = 0.9;
    if (o) {
      const p = posSol(o.lat, SOL_HORA[this.solCfg.hora], SOL_DECL[this.solCfg.epoca]);
      alt = Math.max(p.alt, 3 * RAD);
      const bx = this.bx * RAD;
      dx = Math.cos(alt) * Math.cos(p.az - bx); dz = Math.cos(alt) * Math.sin(p.az - bx); dy = Math.sin(alt);
      const k = 45; dx *= k; dy *= k; dz *= k;
    }
    sol.position.set(c[0] + dx, dy, c[2] + dz); sol.target.position.set(c[0], 0, c[2]);
    sol.target.updateMatrixWorld();
    // con el sol bajo las sombras son largas: el cuadro de sombras crece
    const ext = Math.max(geo.loteFondo, geo.loteAncho) * 0.85 + 6 + Math.min(22, 4.5 / Math.tan(alt));
    Object.assign(sol.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 140 });
    sol.shadow.camera.updateProjectionMatrix();
    // luz más cálida y tenue con el sol bajo
    const s = Math.sin(alt);
    sol.intensity = 0.75 + 0.75 * Math.min(1, s / 0.6);
    sol.color.set(s < 0.35 ? '#FFE2BC' : '#FFF4E0');
  }
  // Flecha del norte sobre el pasto del frente (no se espeja: es el norte real)
  norte(geo) {
    const T = this.T, gr = this.gNorte;
    this.limpiar(gr);
    if (!geo.orient) return;
    const bx = this.bx * RAD;
    const nx = Math.cos(bx), nz = -Math.sin(bx);
    const forma = new T.Shape();
    forma.moveTo(0, 0.95); forma.lineTo(0.42, -0.55); forma.lineTo(0, -0.28); forma.lineTo(-0.42, -0.55); forma.closePath();
    const flecha = new T.Mesh(new T.ShapeGeometry(forma), new T.MeshBasicMaterial({ color: '#C2410C' }));
    flecha.userData.propio = true;
    // la forma apunta a +y; acostada en el piso apunta a -z; la giro para que apunte a (nx, nz)
    flecha.rotation.x = -Math.PI / 2;
    const giro = new T.Group(); giro.add(flecha); giro.rotation.y = Math.atan2(-nx, -nz);
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    const cx = cv.getContext('2d'); cx.fillStyle = '#C2410C'; cx.font = '800 52px Inter, Arial, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('N', 32, 34);
    const tx = new T.CanvasTexture(cv); tx.encoding = T.sRGBEncoding;
    const letra = new T.Sprite(new T.SpriteMaterial({ map: tx, depthTest: true }));
    letra.userData.propio = true; letra.scale.set(0.9, 0.9, 1); letra.position.set(nx * 1.55, 0.5, nz * 1.55);
    const base = new T.Group(); base.add(giro); base.add(letra);
    const RET = geo.ret, LA = geo.loteAncho;
    base.position.set(-RET * 0.45, 0.06, this.sz * Math.max(1.6, LA - 1.6));
    gr.add(base);
  }
  vistaInicial(animar) {
    const geo = this.geo;
    const us = geo.rooms.map(r => r.u0).concat(geo.rooms.map(r => r.u1)), vs = geo.rooms.map(r => r.v1);
    const span = Math.max(Math.max(...us) - Math.min(...us), Math.max(...vs) * 1.6);
    const dir = [-0.82, 0.3, 0.6 * (this.sz || 1)], n = Math.hypot(...dir);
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
      });
      // (07/12, Ronda D) muebles orientativos, debajo de los nombres
      try { amueblar(cx, geo, (u) => (u - bu0) * px, (v) => (v - bv0) * px, px); } catch (e) { /* sin muebles */ }
      rooms.forEach(r => {
        const x = (r.u0 - bu0) * px, y = (r.v0 - bv0) * px, w = (r.u1 - r.u0) * px, hh = (r.v1 - r.v0) * px;
        if (r.n && !r.noLabel) {
          // (02/12) si la casa está espejada por la orientación, las letras se dan vuelta para que se lean
          cx.save(); cx.translate(x + w / 2, y + hh / 2); cx.scale(this.inv ? -1 : 1, this.sz < 0 ? -1 : 1);
          cx.font = `700 ${Math.max(14, Math.min(26, w / 7))}px Inter, Arial, sans-serif`; cx.textAlign = 'center';
          { const tw = cx.measureText(r.n).width + 16, fs = Math.max(14, Math.min(26, w / 7)); cx.fillStyle = 'rgba(255,255,255,0.78)'; cx.beginPath(); if (cx.roundRect) cx.roundRect(-tw / 2, -fs - 2, tw, fs + 34, 6); else cx.rect(-tw / 2, -fs - 2, tw, fs + 34); cx.fill(); }
          cx.fillStyle = '#18181B';
          cx.fillText(r.n, 0, 0); cx.font = `400 ${Math.max(12, Math.min(20, w / 9))}px Inter, Arial, sans-serif`; cx.fillStyle = '#4B5563';
          cx.fillText(`${((r.u1 - r.u0) * (r.v1 - r.v0)).toFixed(1).replace('.', ',')} m²`, 0, 24);
          cx.restore();
        }
      });
      tex.needsUpdate = true; this.pedir();
    };
    simple();
    if (!this.opts.planta || this.inv || this.sz < 0) return; // la planta amueblada no se puede espejar (tiene textos)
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
export { celdasUnion, bordesUnion, funcionTecho, muros, lineasTecho };
