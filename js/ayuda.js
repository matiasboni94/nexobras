// =========================================================
// ayuda.js — (01/12) Ayuda del sitio: preguntas frecuentes con buscador,
// "Mostrame dónde" y recorridos guiados. Sin IA y sin costo: todo corre en
// el navegador con los textos de js/ayuda-datos.js.
//  · Botón "Ayuda" fijo abajo a la izquierda → panel con buscador.
//  · Cada respuesta puede llevar a la pantalla y marcar el botón con un globito.
//  · Recorridos: se ofrecen una sola vez (inicio, Calculadora, Mi Proveedor).
//    "Saltear" los cancela, desde Ayuda se vuelven a ver, y queda guardado
//    que ya se hicieron (en el navegador y, con cuenta, en la base: migración 053).
//  · Las búsquedas sin respuesta se anotan para el admin (Admin → Ayuda).
// =========================================================
import * as ST from './state.js';
import { PREGUNTAS, RECORRIDOS, TEMAS, SINONIMOS } from './ayuda-datos.js';

const CLAVE_LOCAL = 'nexobra_recorridos';
let estados = leerLocal();          // { recorrido: { estado: 'visto' | 'salteado', at } }
let remotoCargado = null;           // uid cuyo estado remoto ya se trajo
let recorridoActivo = null;         // { id, i }
let marcaActual = null;             // { el, globo, foco, limpiar }
const buscadasSinRespuesta = new Set();

// ---------------------------------------------------------
// Estado de los recorridos (navegador + base si hay sesión)
// ---------------------------------------------------------
function leerLocal() {
  try { return JSON.parse(localStorage.getItem(CLAVE_LOCAL) || '{}') || {}; } catch (e) { return {}; }
}
function guardarLocal() {
  try { localStorage.setItem(CLAVE_LOCAL, JSON.stringify(estados)); } catch (e) { /* modo privado */ }
}
async function traerRemoto() {
  const uid = ST.authState.user && ST.authState.user.id;
  if (!uid || !ST.supabaseClient || remotoCargado === uid) return;
  remotoCargado = uid;
  try {
    const { data, error } = await ST.supabaseClient.from('ayuda_recorridos').select('recorrido, estado, actualizado_at');
    if (error || !data) return;
    data.forEach(r => { if (!estados[r.recorrido]) estados[r.recorrido] = { estado: r.estado, at: r.actualizado_at }; });
    guardarLocal();
  } catch (e) { /* sin la migración 053 queda solo en el navegador */ }
}
async function marcarRecorrido(id, estado) {
  estados[id] = { estado, at: new Date().toISOString() };
  guardarLocal();
  const uid = ST.authState.user && ST.authState.user.id;
  if (!uid || !ST.supabaseClient) return;
  try {
    await ST.supabaseClient.from('ayuda_recorridos').upsert({ user_id: uid, recorrido: id, estado, actualizado_at: new Date().toISOString() }, { onConflict: 'user_id,recorrido' });
  } catch (e) { /* idem */ }
}
export function recorridoHecho(id) { return Boolean(estados[id]); }

// ---------------------------------------------------------
// Utilidades
// ---------------------------------------------------------
function modo() {
  if (ST.authState.profile && ST.authState.profile.role === 'admin') return 'admin';
  return document.documentElement.dataset.modo || (ST.authState.user ? 'usuario' : 'visitante');
}
function paraMi(item) {
  const m = modo();
  if (m === 'admin' || !item.para || item.para === 'todos') return true;
  return item.para.includes(m);
}
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ\s]/g, ' ');
const VACIAS = new Set('de la el los las un una unos unas y o a en con por para que como mi mis me se es lo al del su sus tu tus yo hay cual cuales donde cuando puedo quiero necesito hago hacer tengo'.split(' '));
const SIN = new Map();
SINONIMOS.forEach(g => g.forEach(w => SIN.set(norm(w).trim(), g.map(x => norm(x).trim()))));
function palabras(s) { return norm(s).split(/\s+/).filter(w => w.length > 1 && !VACIAS.has(w)); }
function raiz(w) { return w.length > 5 ? w.slice(0, 5) : w; }
function textoRico(t) { return ST.escapeHtml(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }

const indice = PREGUNTAS.map(q => ({
  q,
  p: palabras(q.p).map(raiz),
  c: palabras(q.claves).map(raiz),
  r: palabras(q.r.replace(/\*\*/g, '')).map(raiz),
}));

export function buscar(texto) {
  const ws = palabras(texto);
  if (!ws.length) return [];
  // cada palabra con sus sinónimos; el sinónimo suma menos que la palabra escrita
  const grupos = ws.map(w => [[raiz(w), 1], ...[...new Set(SIN.get(w) || [])].filter(x => x !== w).map(x => [raiz(x), 0.6])]);
  const res = [];
  for (const it of indice) {
    let puntos = 0, acertadas = 0;
    for (const g of grupos) {
      let mejor = 0;
      for (const [w, f] of g) {
        let v = 0;
        if (it.p.includes(w)) v = 3;
        else if (it.c.includes(w)) v = 2.5;
        else if (it.r.includes(w)) v = 1;
        else if (w.length >= 4 && [...it.p, ...it.c].some(x => x.length >= 4 && (x.startsWith(w) || w.startsWith(x)))) v = 1.5;
        mejor = Math.max(mejor, v * f);
      }
      if (mejor) acertadas++;
      puntos += mejor;
    }
    if (!acertadas) continue;
    puntos *= acertadas / grupos.length;     // premia las que cubren todas las palabras
    if (paraMi(it.q)) puntos *= 1.25;
    res.push({ q: it.q, puntos });
  }
  res.sort((a, b) => b.puntos - a.puntos);
  const tope = res.length ? res[0].puntos : 0;
  return res.filter(r => r.puntos >= 1.2 && r.puntos >= tope * 0.45).slice(0, 6).map(r => r.q);
}

// ---------------------------------------------------------
// Botón y panel
// ---------------------------------------------------------
export function initAyuda() {
  // (09/12) Una sola ayuda: el "?" del encabezado abre este panel (ya no hay botón flotante que tape contenido).
  if (document.getElementById('ayuda-panel')) return;
  const b = document.getElementById('btn-header-guia');
  b?.addEventListener('click', () => { const p = document.getElementById('ayuda-panel'); if (p && !p.hidden) cerrarPanel(); else abrirPanel(); });

  const p = document.createElement('div');
  p.id = 'ayuda-panel'; p.className = 'ayuda-panel'; p.hidden = true;
  p.setAttribute('role', 'dialog'); p.setAttribute('aria-labelledby', 'ayuda-titulo');
  p.innerHTML = `
    <div class="ayuda-cab">
      <h2 id="ayuda-titulo">¿En qué te ayudamos?</h2>
      <button type="button" class="ayuda-cerrar" aria-label="Cerrar ayuda">&times;</button>
    </div>
    <label class="sr-only" for="ayuda-buscar">Escribí tu pregunta</label>
    <input type="search" id="ayuda-buscar" class="ayuda-buscar" placeholder="Escribí tu duda acá" autocomplete="off">
    <div id="ayuda-cuerpo" class="ayuda-cuerpo" aria-live="polite"></div>`;
  document.body.appendChild(p);
  p.querySelector('.ayuda-cerrar').addEventListener('click', cerrarPanel);
  const input = p.querySelector('#ayuda-buscar');
  let t = null;
  input.addEventListener('input', () => { if (!input.value.trim()) pantalla = { nivel: 'inicio' }; pintarResultados(input.value); clearTimeout(t); t = setTimeout(() => anotarSinRespuesta(input.value), 1500); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') anotarSinRespuesta(input.value, true); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (marcaActual) { quitarMarca(); if (recorridoActivo) terminarRecorrido('salteado'); }
    else if (!p.hidden) cerrarPanel();
  });
  document.addEventListener('nexobra:vista', e => ofrecerRecorrido(e.detail));
  // Primera visita: ofrecer el recorrido general
  setTimeout(() => ofrecerRecorrido(ST.state.currentView || 'home'), 3500);
}

export function abrirPanel(texto = '') {
  const p = document.getElementById('ayuda-panel');
  if (!p) return;
  quitarInvitacion();
  traerRemoto();
  // (09/12) Se abre debajo del encabezado (que puede tener arriba la franja de "Versión de prueba")
  const hdr = document.querySelector('.header');
  const tope = hdr ? Math.max(8, Math.round(hdr.getBoundingClientRect().bottom) + 8) : 84;
  p.style.top = tope + 'px';
  p.style.maxHeight = `min(620px, calc(100vh - ${tope + 12}px))`;
  p.hidden = false;
  document.getElementById('btn-header-guia')?.setAttribute('aria-expanded', 'true');
  const input = p.querySelector('#ayuda-buscar');
  input.value = texto;
  pantalla = { nivel: 'inicio' };
  pintarResultados(texto);
  setTimeout(() => input.focus(), 30);
}
export function cerrarPanel() {
  const p = document.getElementById('ayuda-panel');
  if (!p) return;
  p.hidden = true;
  document.getElementById('btn-header-guia')?.setAttribute('aria-expanded', 'false');
}

// (01/12-f) El panel va por pasos: buscador + "sobre esta pantalla" + temas; al tocar un tema,
// pocas preguntas; al tocar una pregunta, solo su respuesta. Nunca la lista entera de una.
const TEMA_DE_VISTA = { catalog: 'precios', material: 'precios', labor: 'precios', apu: 'calculadora', 'my-apu-budgets': 'calculadora',
  'providers-directory': 'proveedores', 'provider-public': 'proveedores', home: 'general', cuenta: 'cuenta', provider: 'negocio',
  favorites: 'proveedores', alerts: 'precios', guide: 'general', contact: 'general' };
const POR_TEMA = 5;
let pantalla = { nivel: 'inicio' };   // inicio | tema | respuesta | recorridos

function ordenadas(lista) { return [...lista].sort((a, b) => (paraMi(b) ? 1 : 0) - (paraMi(a) ? 1 : 0)); }
function botonPregunta(q) { return `<button type="button" class="ayuda-pregunta" data-q="${q.id}">${ST.escapeHtml(q.p)}</button>`; }
function volver(txt = 'Volver') { return `<button type="button" class="ayuda-volver" data-volver="1">← ${txt}</button>`; }

function pintarPantalla() {
  const cuerpo = document.getElementById('ayuda-cuerpo');
  if (!cuerpo) return;
  const m = modo();
  if (pantalla.nivel === 'respuesta') {
    const q = PREGUNTAS.find(x => x.id === pantalla.id);
    cuerpo.innerHTML = `${volver()}
      <div class="ayuda-respuesta">
        <h3>${ST.escapeHtml(q.p)}</h3>
        <p>${textoRico(q.r)}</p>
        ${q.ir ? `<button type="button" class="ayuda-ir" data-ir="${q.id}">Mostrame dónde</button>` : ''}
      </div>
      <p class="ayuda-pie">¿No era esto? Escribí tu duda arriba con otras palabras.</p>`;
  } else if (pantalla.nivel === 'tema') {
    const todas = ordenadas(PREGUNTAS.filter(q => q.tema === pantalla.tema && (paraMi(q) || pantalla.todas)));
    const lista = pantalla.todas ? todas : todas.slice(0, POR_TEMA);
    const resto = ordenadas(PREGUNTAS.filter(q => q.tema === pantalla.tema)).length - lista.length;
    cuerpo.innerHTML = `${volver()}
      <h3 class="ayuda-tema">${ST.escapeHtml(TEMAS[pantalla.tema])}</h3>
      <div class="ayuda-lista">${lista.map(botonPregunta).join('')}</div>
      ${resto > 0 ? `<button type="button" class="ayuda-mas" data-mas="1">Ver ${resto} más de este tema</button>` : ''}`;
  } else if (pantalla.nivel === 'recorridos') {
    const recorridos = Object.entries(RECORRIDOS).filter(([, r]) => m === 'admin' || r.para === 'todos' || r.para.includes(m));
    cuerpo.innerHTML = `${volver()}
      <h3 class="ayuda-tema">Recorridos guiados</h3>
      ${recorridos.map(([id, r]) => `<div class="ayuda-rec">
          <div><strong>${ST.escapeHtml(r.titulo)}</strong><span>${ST.escapeHtml(r.descripcion)}${recorridoHecho(id) ? ' · <em>ya lo viste</em>' : ''}</span></div>
          <button type="button" class="ayuda-ir" data-recorrido="${id}">${recorridoHecho(id) ? 'Ver de nuevo' : 'Empezar'}</button>
        </div>`).join('')}`;
  } else {
    const mias = PREGUNTAS.filter(paraMi);
    const temaAqui = TEMA_DE_VISTA[ST.state.currentView] || 'general';
    const aqui = ordenadas(mias.filter(q => q.tema === temaAqui)).slice(0, 3);
    const temas = Object.keys(TEMAS).filter(k => mias.some(q => q.tema === k));
    cuerpo.innerHTML = `
      ${aqui.length ? `<h3>Sobre esta pantalla</h3><div class="ayuda-lista">${aqui.map(botonPregunta).join('')}</div>` : ''}
      <h3>O elegí un tema</h3>
      <div class="ayuda-temas">${temas.map(k => `<button type="button" class="ayuda-chip" data-tema="${k}">${ST.escapeHtml(TEMAS[k])}</button>`).join('')}</div>
      <button type="button" class="ayuda-rec-link" data-recorridos="1"><span aria-hidden="true">▶</span> Ver un recorrido guiado por la pantalla</button>
      <a href="/guia-de-uso" class="ayuda-guia-link" data-guia="1">Guía de uso completa, con ejemplos <span aria-hidden="true">→</span></a>`;
  }
  enganchar(cuerpo);
}

function pintarResultados(texto) {
  const cuerpo = document.getElementById('ayuda-cuerpo');
  if (!cuerpo) return;
  const t = String(texto || '').trim();
  if (t.length < 2) { pintarPantalla(); return; }
  const res = buscar(t).slice(0, 5);
  if (!res.length) {
    cuerpo.innerHTML = `<div class="ayuda-vacio"><p>No encontramos una respuesta para eso todavía. Probá con otras palabras, o escribinos y te contestamos.</p>
      <button type="button" class="ayuda-ir" data-contacto="1">Escribirnos</button></div>`;
  } else {
    const [q0] = res;
    cuerpo.innerHTML = `<div class="ayuda-respuesta ayuda-respuesta-top">
        <h3>${ST.escapeHtml(q0.p)}</h3>
        <p>${textoRico(q0.r)}</p>
        ${q0.ir ? `<button type="button" class="ayuda-ir" data-ir="${q0.id}">Mostrame dónde</button>` : ''}
      </div>
      ${res.length > 1 ? `<h3>¿Era otra cosa?</h3><div class="ayuda-lista">${res.slice(1).map(botonPregunta).join('')}</div>` : ''}`;
  }
  enganchar(cuerpo);
}

function enganchar(cuerpo) {
  const input = document.getElementById('ayuda-buscar');
  const ir = nivel => { pantalla = nivel; if (input) input.value = ''; pintarPantalla(); cuerpo.scrollTop = 0; };
  cuerpo.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => ir({ nivel: 'respuesta', id: b.dataset.q, desde: pantalla })));
  cuerpo.querySelectorAll('[data-tema]').forEach(b => b.addEventListener('click', () => ir({ nivel: 'tema', tema: b.dataset.tema })));
  cuerpo.querySelectorAll('[data-mas]').forEach(b => b.addEventListener('click', () => ir({ ...pantalla, todas: true })));
  cuerpo.querySelectorAll('[data-recorridos]').forEach(b => b.addEventListener('click', () => ir({ nivel: 'recorridos' })));
  cuerpo.querySelectorAll('[data-volver]').forEach(b => b.addEventListener('click', () => ir(pantalla.desde && pantalla.desde.nivel !== 'respuesta' ? pantalla.desde : { nivel: 'inicio' })));
  cuerpo.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => {
    const q = PREGUNTAS.find(x => x.id === b.dataset.ir);
    if (q) { cerrarPanel(); mostrarDonde(q.ir); }
  }));
  cuerpo.querySelectorAll('[data-recorrido]').forEach(b => b.addEventListener('click', () => { cerrarPanel(); iniciarRecorrido(b.dataset.recorrido); }));
  cuerpo.querySelectorAll('[data-contacto]').forEach(b => b.addEventListener('click', () => { cerrarPanel(); window.nexoBraApp.switchView('contact'); }));
  cuerpo.querySelectorAll('[data-guia]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); cerrarPanel(); window.nexoBraApp.switchView('guide'); }));
}

async function anotarSinRespuesta(texto, forzar = false) {
  const t = String(texto || '').trim().slice(0, 120);
  if (t.length < 4 || buscar(t).length || buscadasSinRespuesta.has(norm(t).trim())) return;
  if (!forzar && t.split(/\s+/).length < 2 && t.length < 6) return;
  buscadasSinRespuesta.add(norm(t).trim());
  try { await ST.supabaseClient?.rpc('ayuda_registrar_busqueda', { p_texto: t, p_perfil: modo(), p_vista: ST.state.currentView || null }); } catch (e) { /* sin la 053 */ }
}

// ---------------------------------------------------------
// "Mostrame dónde": navegar y marcar un elemento con un globito
// ---------------------------------------------------------
function visible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}
function abrirDetailsPadres(el) {
  let d = el && el.parentElement;
  while (d) { if (d.tagName === 'DETAILS' && !d.open) d.open = true; d = d.parentElement; }
}
async function buscarElemento(sels, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    for (const s of sels) {
      const el = document.querySelector(s);
      if (el) { abrirDetailsPadres(el); if (visible(el)) return el; }
    }
    await new Promise(r => setTimeout(r, 120));
  }
  return null;
}
async function irA(ir, ms = 3000) {
  const app = window.nexoBraApp;
  if (ir.vista === 'apu' && ir.paso) app.openApuStep(ir.paso);
  else if (ir.vista && ST.state.currentView !== ir.vista) app.switchView(ir.vista);
  return buscarElemento([ir.sel, ...(ir.alt || [])].filter(Boolean), ms);
}

export async function mostrarDonde(ir) {
  quitarMarca();
  const el = await irA(ir);
  if (!el) {
    ST.showToast(ST.authState.user ? 'Eso no está disponible en tu versión o en esta pantalla.' : 'Para eso necesitás ingresar con tu cuenta (es gratis).');
    return;
  }
  marcar(el, { titulo: null, texto: ir.texto, botones: [{ txt: 'Entendido', fn: quitarMarca, principal: true }] });
}

function marcar(el, { titulo, texto, paso, botones }) {
  quitarMarca();
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const foco = document.createElement('div'); foco.className = 'ayuda-foco'; foco.setAttribute('aria-hidden', 'true');
  const globo = document.createElement('div'); globo.className = 'ayuda-globo'; globo.setAttribute('role', 'dialog'); globo.setAttribute('aria-live', 'polite');
  globo.setAttribute('aria-label', titulo || 'Ayuda');
  globo.innerHTML = `${paso ? `<span class="ayuda-paso">${paso}</span>` : ''}${titulo ? `<strong class="ayuda-globo-tit">${ST.escapeHtml(titulo)}</strong>` : ''}
    <p>${textoRico(texto || '')}</p><div class="ayuda-globo-bot"></div>`;
  const cont = globo.querySelector('.ayuda-globo-bot');
  botones.forEach(b => {
    const x = document.createElement('button'); x.type = 'button'; x.textContent = b.txt;
    x.className = b.principal ? 'ayuda-btn-pri' : 'ayuda-btn-sec';
    x.addEventListener('click', b.fn); cont.appendChild(x);
  });
  document.body.appendChild(foco); document.body.appendChild(globo);
  const ubicar = () => {
    const r = el.getBoundingClientRect(), pad = 6;
    Object.assign(foco.style, { top: `${r.top - pad}px`, left: `${r.left - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    const gw = Math.min(320, window.innerWidth - 24), gh = globo.offsetHeight || 140;
    let top = r.bottom + 12;
    if (top + gh > window.innerHeight - 8) top = Math.max(8, r.top - gh - 12);
    let left = Math.min(Math.max(12, r.left + r.width / 2 - gw / 2), window.innerWidth - gw - 12);
    Object.assign(globo.style, { top: `${top}px`, left: `${left}px`, width: `${gw}px` });
  };
  ubicar();
  setTimeout(ubicar, 450);  // después del scroll suave
  window.addEventListener('scroll', ubicar, true); window.addEventListener('resize', ubicar);
  marcaActual = { el, foco, globo, limpiar: () => { window.removeEventListener('scroll', ubicar, true); window.removeEventListener('resize', ubicar); } };
  setTimeout(() => globo.querySelector('.ayuda-btn-pri')?.focus({ preventScroll: true }), 500);
}
export function quitarMarca() {
  if (!marcaActual) return;
  marcaActual.limpiar(); marcaActual.foco.remove(); marcaActual.globo.remove(); marcaActual = null;
}

// ---------------------------------------------------------
// Recorridos guiados
// ---------------------------------------------------------
export async function iniciarRecorrido(id) {
  const r = RECORRIDOS[id];
  if (!r) return;
  quitarInvitacion();
  recorridoActivo = { id, i: 0 };
  await mostrarPaso(0, 1);
}
let pasoToken = 0;
async function mostrarPaso(i, dir) {
  if (!recorridoActivo) return;
  const token = ++pasoToken;
  const r = RECORRIDOS[recorridoActivo.id];
  quitarMarca();
  // saltea los pasos cuyo elemento no se ve (otra versión, pantalla chica)
  while (i >= 0 && i < r.pasos.length) {
    const el = await irA(r.pasos[i], 1500);
    if (token !== pasoToken || !recorridoActivo) return;
    if (el) {
      recorridoActivo.i = i;
      const ultimo = !r.pasos.slice(i + 1).length;
      const botones = [{ txt: 'Saltear recorrido', fn: () => terminarRecorrido('salteado') }];
      if (i > 0) botones.push({ txt: 'Anterior', fn: () => mostrarPaso(i - 1, -1) });
      botones.push({ txt: ultimo ? 'Terminar' : 'Siguiente', principal: true, fn: () => (ultimo ? terminarRecorrido('visto') : mostrarPaso(i + 1, 1)) });
      marcar(el, { titulo: r.pasos[i].titulo, texto: r.pasos[i].texto, paso: `${i + 1} de ${r.pasos.length}`, botones });
      return;
    }
    i += dir;
  }
  terminarRecorrido('visto');
}
function terminarRecorrido(estado) {
  if (!recorridoActivo) return;
  const id = recorridoActivo.id;
  recorridoActivo = null;
  quitarMarca();
  marcarRecorrido(id, estado);
  ST.showToast(estado === 'visto' ? 'Listo. Si querés verlo de nuevo, está en Ayuda.' : 'Recorrido salteado. Lo podés ver cuando quieras desde Ayuda.');
}

// Invitación: una sola vez por recorrido, con "Ver recorrido" y "No, gracias"
const RECORRIDO_DE_VISTA = { home: 'inicio', apu: 'calculadora', provider: 'mi-negocio' };
async function ofrecerRecorrido(vista) {
  const id = RECORRIDO_DE_VISTA[vista];
  if (!id || recorridoActivo || marcaActual || document.getElementById('ayuda-invita')) return;
  if (vista === 'home' && document.getElementById('avisame-modal')?.open) return;
  await traerRemoto();
  const r = RECORRIDOS[id], m = modo();
  if (recorridoHecho(id) || m === 'admin' || (r.para !== 'todos' && !r.para.includes(m))) return;
  await new Promise(res => setTimeout(res, 1200));
  if (ST.state.currentView !== vista || recorridoHecho(id) || recorridoActivo) return;
  const c = document.createElement('div');
  c.id = 'ayuda-invita'; c.className = 'ayuda-invita'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', r.titulo);
  c.innerHTML = `<strong>${ST.escapeHtml(r.titulo)}</strong><p>${ST.escapeHtml(r.descripcion)} ¿Te lo mostramos?</p>
    <div class="ayuda-globo-bot"><button type="button" class="ayuda-btn-sec" data-no>No, gracias</button><button type="button" class="ayuda-btn-pri" data-si>Ver recorrido</button></div>
    <small>Lo podés ver cuando quieras desde Ayuda.</small>`;
  document.body.appendChild(c);
  c.querySelector('[data-si]').addEventListener('click', () => iniciarRecorrido(id));
  c.querySelector('[data-no]').addEventListener('click', () => { quitarInvitacion(); marcarRecorrido(id, 'salteado'); });
}
function quitarInvitacion() { document.getElementById('ayuda-invita')?.remove(); }

// ---------------------------------------------------------
// Admin → Ayuda: búsquedas sin respuesta
// ---------------------------------------------------------
export async function cargarAdminAyuda() {
  const root = document.getElementById('admin-ayuda-root');
  if (!root) return;
  root.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const { data, error } = await ST.supabaseClient.rpc('admin_ayuda_busquedas', { p_dias: 90 });
  if (error) {
    root.innerHTML = `<p class="qr-error">${/admin_ayuda|function|schema cache/i.test(error.message || '') ? 'Falta correr la migración 053 (ayuda) en Supabase.' : ST.escapeHtml(error.message)}</p>`;
    return;
  }
  const filas = data || [];
  root.innerHTML = `<p>Lo que la gente buscó en Ayuda y no encontró respuesta (últimos 90 días). Sumá la pregunta en <code>js/ayuda-datos.js</code> y marcala como resuelta.</p>
    ${filas.length ? `<div class="table-view-container"><table class="materials-table">
      <thead><tr><th>Búsqueda</th><th>Veces</th><th>Perfiles</th><th>Última</th><th></th></tr></thead>
      <tbody>${filas.map(f => `<tr><td>${ST.escapeHtml(f.texto)}</td><td>${f.veces}</td><td>${ST.escapeHtml(f.perfiles || '')}</td>
        <td>${f.ultima ? new Date(f.ultima).toLocaleDateString('es-AR') : ''}</td>
        <td><button type="button" class="qr-link" data-resolver="${ST.escapeHtml(f.texto_norm)}">Resuelta</button></td></tr>`).join('')}</tbody></table></div>`
      : '<p class="qr-vacio">Todavía no hay búsquedas sin respuesta.</p>'}
    <h3 style="margin-top:1.5rem;">Recorridos</h3><p>Cada persona ve la invitación una sola vez. "Saltear" o "No, gracias" también cuentan como visto; desde Ayuda lo pueden volver a ver.</p>`;
  root.querySelectorAll('[data-resolver]').forEach(b => b.addEventListener('click', async () => {
    const { error: e } = await ST.supabaseClient.rpc('admin_ayuda_resolver', { p_texto_norm: b.dataset.resolver });
    if (e) { ST.showToast('No se pudo marcar: ' + e.message); return; }
    b.closest('tr').remove();
  }));
}
