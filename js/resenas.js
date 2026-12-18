// (09/12) Reseñas por criterios, con fotos y "Me sirvió" (migración 072), estilo Mercado Libre.
// Una nota general + 4 criterios del 1 al 5, hasta 3 fotos y un texto breve.
// Se usa en la ficha del mapa, la página pública del proveedor y al calificar un trabajo de Pedí presupuesto.
// Sin la 072 corrida, muestra y guarda como antes (estrellas y comentario).
import * as ST from './state.js';
import * as Perfil from './perfil.js';
import * as Ver from './verificacion.js';

export const CRITERIOS = {
  services: [
    ['plazos', 'Cumplimiento de plazos', '¿Terminó cuando dijo?'],
    ['presupuesto', 'Cumplimiento del presupuesto', '¿Cobró lo acordado, sin extras sin avisar?'],
    ['calidad', 'Calidad del resultado', '¿Quedó bien hecho?'],
    ['trato', 'Trato y prolijidad', '¿Fue amable y dejó limpio?'],
  ],
  materiales: [
    ['atencion', 'Atención', '¿Te atendieron bien y te respondieron rápido?'],
    ['precio', 'Respetó el precio', '¿Te cobraron lo que te habían dicho?'],
    ['entrega', 'Cumplió la entrega', '¿Llegó cuando y como acordaron?'],
    ['productos', 'Calidad de los productos', '¿Lo que compraste estaba bien?'],
  ],
};
export const CORTO = { plazos: 'Plazos', presupuesto: 'Presupuesto', calidad: 'Calidad', trato: 'Trato', atencion: 'Atención', precio: 'Precio', entrega: 'Entrega', productos: 'Productos' };
const PALABRA = ['', 'Muy mal', 'Mal', 'Regular', 'Bien', 'Excelente'];
const MAX_FOTOS = 3;
const BUCKET = 'resenas';
const esc = (t) => ST.escapeHtml(String(t ?? ''));
const num = (n) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const INSIGNIA = ' <span class="ver-insignia" title="Perfil verificado por NEXOBRA"><svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Verificado</span>';
const SVG_EST = '<path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z"/>';

let mediaId = 0;
/** Estrellas de solo lectura (con medias). */
export function estrellas(n, size = 16) {
  const v = Math.max(0, Math.min(5, Number(n) || 0));
  let s = '';
  for (let i = 1; i <= 5; i++) {
    const cls = v >= i ? 'llena' : (v >= i - 0.5 ? 'media' : 'vacia');
    if (cls === 'media') {
      const id = `rsm${++mediaId}`;
      s += `<svg class="rs-est media" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><defs><clipPath id="${id}"><rect x="0" y="0" width="12" height="24"/></clipPath></defs><path class="rs-fondo" d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z"/><path clip-path="url(#${id})" d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z"/></svg>`;
    } else s += `<svg class="rs-est ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${SVG_EST}</svg>`;
  }
  return `<span class="rs-estrellas" role="img" aria-label="${num(v)} de 5 estrellas">${s}</span>`;
}

export function urlFoto(path) {
  try { return ST.supabaseClient.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; } catch (e) { return ''; }
}

function haceCuanto(fecha) {
  const d = Math.floor((Date.now() - new Date(fecha).getTime()) / 86400000);
  if (d < 1) return 'hoy';
  if (d === 1) return 'ayer';
  if (d < 14) return `hace ${d} días`;
  if (d < 60) return `hace ${Math.round(d / 7)} semanas`;
  if (d < 365) return `hace ${Math.round(d / 30)} meses`;
  return `hace ${Math.round(d / 365)} ${Math.round(d / 365) === 1 ? 'año' : 'años'}`;
}

// ---------------------------------------------------------------------------------------------
// Formulario (nota general + criterios + fotos + texto). Estado propio, sin variables globales.
// ---------------------------------------------------------------------------------------------
export function nuevoForm(kind, previa = null) {
  const crit = {};
  if (previa && previa.criterios) Object.entries(previa.criterios).forEach(([k, v]) => { crit[k] = Number(v); });
  return {
    kind: kind === 'services' ? 'services' : 'materiales',
    general: previa ? Number(previa.rating) || 0 : 0,
    crit, txt: previa?.comment || '',
    fotos: (previa?.fotos || []).map(p => ({ path: p, url: urlFoto(p) })),
    editando: !!previa, enviando: false,
  };
}
export function formCompleto(st) {
  return st.general > 0 && CRITERIOS[st.kind].every(([k]) => st.crit[k] > 0);
}
function picker(clave, titulo, ayuda, val, idBase) {
  const id = `${idBase}-${clave}`;
  return `<div class="rs-fila">
    <span class="rs-fila-tit" id="${id}">${esc(titulo)}</span>${ayuda ? `<span class="rs-ayuda">${esc(ayuda)}</span>` : ''}
    <span class="rs-picker-fila"><span class="rs-picker" role="radiogroup" aria-labelledby="${id}">${[1, 2, 3, 4, 5].map(n =>
      `<button type="button" role="radio" aria-checked="${val === n}" aria-label="${n} de 5" class="${n <= val ? 'on' : ''}" data-rs-star="${clave}|${n}"><svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">${SVG_EST}</svg></button>`).join('')}</span>
    <span class="rs-palabra">${val ? PALABRA[val] : ''}</span></span>
  </div>`;
}
export function formHtml(st, { idBase = 'rs', boton = 'Publicar opinión', titulo = '' } = {}) {
  const faltan = CRITERIOS[st.kind].filter(([k]) => !st.crit[k]).map(([, t]) => t);
  const fotos = st.fotos.map((f, i) => `<span class="rs-foto-prev"><img src="${esc(f.url)}" alt="Foto ${i + 1} de tu opinión"><button type="button" class="rs-foto-quitar" data-rs-quitar="${i}" aria-label="Quitar foto ${i + 1}">×</button></span>`).join('');
  return `<div class="rs-form">
    ${titulo ? `<h4 class="rs-form-tit">${esc(titulo)}</h4>` : ''}
    <div class="rs-filas">
      ${picker('general', 'Nota general', 'En general, ¿cómo te fue?', st.general, idBase)}
      ${CRITERIOS[st.kind].map(([k, t, a]) => picker(k, t, a, st.crit[k] || 0, idBase)).join('')}
    </div>
    <div class="rs-form-bloque">
      <span class="rs-fila-tit">Fotos <span class="rs-opc">(opcional, hasta ${MAX_FOTOS})</span></span>
      <div class="rs-fotos-edit">${fotos}${st.fotos.length < MAX_FOTOS ? `<label class="rs-foto-add"><input type="file" accept="image/*" multiple data-rs-fotos class="sr-only"><span aria-hidden="true">+</span>Agregar</label>` : ''}</div>
      <span class="rs-ayuda">Se achican antes de subir y se les borra la ubicación.</span>
    </div>
    <div class="rs-form-bloque">
      <label class="rs-fila-tit" for="${idBase}-txt">Contalo en pocas palabras <span class="rs-opc">(opcional)</span></label>
      <textarea id="${idBase}-txt" rows="3" maxlength="500" data-rs-txt placeholder="Ej: terminó en el plazo, prolijo, buen trato…">${esc(st.txt)}</textarea>
      <span class="rs-cuenta" data-rs-cuenta>${st.txt.length} / 500</span>
    </div>
    <button type="button" class="btn-computo rs-enviar" data-rs-enviar${formCompleto(st) && !st.enviando ? '' : ' disabled'}>${st.enviando ? 'Enviando…' : esc(st.editando ? 'Guardar cambios' : boton)}</button>
    ${!formCompleto(st) ? `<p class="rs-ayuda" data-rs-faltan>${st.general ? '' : 'Elegí la nota general'}${!st.general && faltan.length ? ' y ' : ''}${faltan.length ? `calificá: ${esc(faltan.join(', '))}` : ''}.</p>` : ''}
  </div>`;
}
/** Engancha el formulario dentro de `root`. onCambio vuelve a pintar; onEnviar manda. */
export function engancharForm(root, st, { onCambio, onEnviar }) {
  root.addEventListener('click', (e) => {
    const s = e.target.closest('[data-rs-star]');
    if (s) { const [k, n] = s.dataset.rsStar.split('|'); if (k === 'general') st.general = Number(n); else st.crit[k] = Number(n); onCambio(); return; }
    const q = e.target.closest('[data-rs-quitar]');
    if (q) { const f = st.fotos.splice(Number(q.dataset.rsQuitar), 1)[0]; if (f && f.blob) URL.revokeObjectURL(f.url); onCambio(); return; }
    if (e.target.closest('[data-rs-enviar]')) onEnviar();
  });
  root.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-rs-fotos]')) return;
    const files = [...(e.target.files || [])].slice(0, MAX_FOTOS - st.fotos.length);
    for (const file of files) {
      try { const blob = await ST.compressImageForUpload(file, { maxDim: 1280, quality: 0.72 }); st.fotos.push({ blob, url: URL.createObjectURL(blob) }); }
      catch (err) { ST.showToast('No se pudo leer esa foto.'); }
    }
    onCambio();
  });
  root.addEventListener('input', (e) => {
    if (!e.target.matches('[data-rs-txt]')) return;
    st.txt = e.target.value;
    const c = root.querySelector('[data-rs-cuenta]'); if (c) c.textContent = `${st.txt.length} / 500`;
  });
}
/** Sube las fotos nuevas a resenas/<uid>/ y devuelve todas las rutas (las ya subidas quedan). */
export async function subirFotos(st) {
  const uid = ST.authState.user.id, rutas = [], nuevas = [];
  for (let i = 0; i < st.fotos.length; i++) {
    const f = st.fotos[i];
    if (f.path) { rutas.push(f.path); continue; }
    const ruta = `${uid}/${Date.now()}-${i + 1}.jpg`;
    const { error } = await ST.supabaseClient.storage.from(BUCKET).upload(ruta, f.blob, { contentType: 'image/jpeg', upsert: false });
    if (error) { if (nuevas.length) ST.supabaseClient.storage.from(BUCKET).remove(nuevas).catch(() => {}); throw error; }
    nuevas.push(ruta); rutas.push(ruta);
  }
  return { rutas, nuevas };
}
export function criteriosDe(st) {
  const o = {}; CRITERIOS[st.kind].forEach(([k]) => { if (st.crit[k]) o[k] = st.crit[k]; }); return o;
}

// ---------------------------------------------------------------------------------------------
// Reseñas de un proveedor (ficha del mapa y página pública)
// ---------------------------------------------------------------------------------------------
const ESTADO = {}; // por containerId
const kindCache = new Map();

async function infoProveedor(providerId) {
  if (kindCache.has(providerId)) return kindCache.get(providerId);
  let info = { kind: 'materiales', owner: null };
  try {
    const { data: p } = await ST.supabaseClient.from('providers').select('id, owner_id, category_id').eq('id', providerId).maybeSingle();
    if (p) {
      info.owner = p.owner_id || null;
      if (p.category_id) {
        const { data: c } = await ST.supabaseClient.from('provider_categories').select('id, kind').eq('id', p.category_id).maybeSingle();
        if (c && c.kind === 'services') info.kind = 'services';
      }
    }
  } catch (e) { /* queda como comercio */ }
  kindCache.set(providerId, info);
  return info;
}
async function idsVerificados(ids) {
  const out = new Set();
  if (!ids.length) return out;
  try { const { data, error } = await ST.supabaseClient.rpc('verificados_publicos', { p_ids: ids }); if (!error) (data || []).forEach(r => out.add(r.id)); } catch (e) { /* sin la 060 */ }
  return out;
}
function resumenLocal(reviews) {
  const n = reviews.length, dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, sum = {}, cnt = {};
  let tot = 0, conFotos = 0, nFotos = 0, trabajos = 0;
  reviews.forEach(r => {
    dist[r.rating] = (dist[r.rating] || 0) + 1; tot += r.rating;
    if (r.fotos && r.fotos.length) { conFotos++; nFotos += r.fotos.length; }
    if (r.trabajo_id) trabajos++;
    Object.entries(r.criterios || {}).forEach(([k, v]) => { sum[k] = (sum[k] || 0) + Number(v); cnt[k] = (cnt[k] || 0) + 1; });
  });
  const criterios = {}; Object.keys(sum).forEach(k => { criterios[k] = Math.round(sum[k] / cnt[k] * 10) / 10; });
  return { n, promedio: n ? Math.round(tot / n * 10) / 10 : null, dist, criterios, con_fotos: conFotos, n_fotos: nFotos, trabajos };
}

/** (17/12) Nombre visible de quienes opinan: función nombres_publicos (migración 077); si todavía no corrió, la vista vieja. */
export async function nombresPublicos(ids) {
  const m = {};
  if (!ids || !ids.length || !ST.supabaseClient) return m;
  let { data, error } = await ST.supabaseClient.rpc('nombres_publicos', { p_ids: ids });
  if (error) ({ data } = await ST.supabaseClient.from('public_display_names').select('id, display_name').in('id', ids));
  (data || []).forEach(n => { m[n.id] = n.display_name; });
  return m;
}

export async function cargar(branchId, providerId, containerId = 'branch-reviews-body', prefix = 'review') {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.innerHTML = '<p class="rs-cargando">Cargando reseñas…</p>';
  const COLS_NUEVAS = 'id, user_id, rating, comment, created_at, reply, replied_at, criterios, fotos, trabajo_id';
  let { data: reviews, error } = await ST.supabaseClient.from('provider_reviews').select(COLS_NUEVAS).eq('provider_id', providerId).order('created_at', { ascending: false }).limit(100);
  let sin072 = false;
  if (error && /criterios|fotos|trabajo_id|column/i.test(error.message || '')) {
    sin072 = true;
    ({ data: reviews, error } = await ST.supabaseClient.from('provider_reviews').select('id, user_id, rating, comment, created_at, reply, replied_at').eq('provider_id', providerId).order('created_at', { ascending: false }).limit(100));
  }
  if (error) { box.innerHTML = `<p class="rs-error">${ST.friendlyError(error, 'cargar las reseñas')}</p>`; return; }
  reviews = (reviews || []).map(r => ({ ...r, fotos: r.fotos || [], criterios: r.criterios || null }));
  const ids = [...new Set(reviews.map(r => r.user_id))];
  const [info, nombres, avatares, verificados, utiles] = await Promise.all([
    infoProveedor(providerId),
    nombresPublicos(ids),
    (async () => { const m = {}; if (ids.length) { try { const { data } = await ST.supabaseClient.rpc('avatares_publicos', { p_ids: ids }); (data || []).forEach(a => { m[a.id] = a; }); } catch (e) { /* sin la 052 */ } } return m; })(),
    idsVerificados(ids),
    (async () => { const m = {}; if (!sin072 && reviews.length) { try { const { data, error: e2 } = await ST.supabaseClient.rpc('resenas_utiles', { p_ids: reviews.map(r => r.id) }); if (!e2) (data || []).forEach(u => { m[u.review_id] = { n: Number(u.n), mio: !!u.mio }; }); } catch (e) { /* sin la 072 */ } } return m; })(),
  ]);
  const miId = ST.authState.user?.id;
  const mia = miId ? reviews.find(r => r.user_id === miId) : null;
  ESTADO[containerId] = {
    branchId, providerId, prefix, reviews, nombres, avatares, verificados, utiles, sin072,
    kind: info.kind, owner: info.owner, resumen: resumenLocal(reviews),
    filtro: 'todas', mostrar: 8, compacto: containerId !== 'provider-public-reviews-body',
    form: nuevoForm(info.kind, mia), formAbierto: false, // (17/12) cerrado hasta que la persona toque "Dejar mi opinión"
  };
  pintar(containerId);
}

function articulo(r, E) {
  const miId = ST.authState.user?.id;
  const nombre = E.nombres[r.user_id] || 'Usuario de NEXOBRA';
  const av = Perfil.avatarHtml({ ...(E.avatares[r.user_id] || {}), public_nickname: nombre }, 22, 'review-avatar');
  const crit = r.criterios ? Object.entries(r.criterios).filter(([k]) => CORTO[k]).map(([k, v]) => `<span>${CORTO[k]} <b>${v}</b></span>`).join('') : '';
  const fotos = (r.fotos || []).map((p, i) => `<a class="rs-foto" href="${esc(urlFoto(p))}" target="_blank" rel="noopener"><img src="${esc(urlFoto(p))}" alt="Foto ${i + 1} de la opinión de ${esc(nombre)}" loading="lazy"></a>`).join('');
  const u = E.utiles[r.id] || { n: 0, mio: false };
  const puedeUtil = !E.sin072 && r.user_id !== miId;
  const puedeDenunciarFoto = miId && r.user_id !== miId && E.avatares[r.user_id]?.avatar_tipo === 'foto';
  return `<article class="rs-item">
    <div class="rs-item-cab">${estrellas(r.rating, 15)}<span class="review-autor">${av}<b>${esc(nombre)}</b>${E.verificados.has(r.user_id) ? INSIGNIA : ''}</span><span class="rs-fecha">${haceCuanto(r.created_at)}</span>${r.trabajo_id ? '<span class="rs-sello">Trabajo concretado por NEXOBRA</span>' : ''}</div>
    ${crit ? `<div class="rs-item-crit">${crit}</div>` : ''}
    ${r.comment ? `<p class="rs-item-txt">${esc(r.comment)}</p>` : ''}
    ${fotos ? `<div class="rs-item-fotos">${fotos}</div>` : ''}
    ${r.reply ? `<div class="review-reply-box"><strong>Respuesta del proveedor:</strong><p>${esc(r.reply)}</p></div>` : ''}
    <div class="rs-item-acc">
      ${puedeUtil ? `<button type="button" class="rs-util${u.mio ? ' on' : ''}" data-rs-util="${esc(r.id)}" aria-pressed="${u.mio}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2.2 2.6L12.5 10H19a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.8 20H7"/></svg>Me sirvió${u.n ? ` (${u.n})` : ''}</button>` : (u.n ? `<span class="rs-util-n">${u.n} ${u.n === 1 ? 'persona dijo' : 'personas dijeron'} que les sirvió</span>` : '')}
      ${miId && r.user_id !== miId ? `<button type="button" class="review-report-link" onclick="window.nexoBraApp.reportReview(${ST.escAttr(r.id)})">Reportar</button>` : ''}
      ${puedeDenunciarFoto ? `<button type="button" class="review-report-link" onclick="window.nexoBraApp.denunciarFoto(${ST.escAttr(r.user_id)})">Denunciar foto de perfil</button>` : ''}
    </div>
  </article>`;
}

function pintar(containerId) {
  const box = document.getElementById(containerId), E = ESTADO[containerId];
  if (!box || !E) return;
  const R = E.resumen, miId = ST.authState.user?.id;
  // Resumen
  let resumen = '';
  if (R.n) {
    const dist = [5, 4, 3, 2, 1].map(k => `<div class="rs-dist-fila"><span>${k} ★</span><span class="rs-barra"><span style="width:${Math.round((R.dist[k] || 0) / R.n * 100)}%"></span></span><span>${R.dist[k] || 0}</span></div>`).join('');
    const crit = CRITERIOS[E.kind].filter(([k]) => R.criterios[k]).map(([k, t]) => `<div class="rs-crit-fila"><span>${esc(t)}</span><span class="rs-barra rs-barra-crit"><span style="width:${Math.round(R.criterios[k] / 5 * 100)}%"></span></span><b>${num(R.criterios[k])}</b></div>`).join('');
    resumen = `<div class="rs-resumen${E.compacto ? ' compacto' : ''}">
      <div class="rs-nota"><span class="rs-num">${num(R.promedio)}</span>${estrellas(R.promedio, 18)}<span class="rs-n">${R.n} ${R.n === 1 ? 'opinión' : 'opiniones'}${R.trabajos ? ` · ${R.trabajos} de trabajos concretados` : ''}</span></div>
      <div class="rs-dist">${dist}</div>
      ${crit ? `<div class="rs-crit"><span class="rs-crit-tit">Por criterio</span>${crit}</div>` : ''}
    </div>`;
  }
  // Fotos de los clientes (solo en la página pública)
  const todasFotos = E.reviews.flatMap(r => (r.fotos || []).map(p => ({ p, r })));
  const tiraFotos = !E.compacto && todasFotos.length ? `<div class="rs-tira"><span class="rs-fila-tit">Fotos de los clientes</span><div class="rs-tira-fotos">${todasFotos.slice(0, 8).map(({ p }, i) => `<a class="rs-foto" href="${esc(urlFoto(p))}" target="_blank" rel="noopener"><img src="${esc(urlFoto(p))}" alt="Foto de cliente ${i + 1}" loading="lazy"></a>`).join('')}${todasFotos.length > 8 ? `<span class="rs-tira-mas">+ ${todasFotos.length - 8} fotos</span>` : ''}</div></div>` : '';
  // Filtros
  const filtros = [['todas', `Todas (${R.n})`], ['fotos', `Con fotos (${R.con_fotos})`], ['trabajo', `Trabajo concretado (${R.trabajos})`], ['criticas', 'Las más críticas']]
    .filter(([k]) => k === 'todas' || (k === 'fotos' && R.con_fotos) || (k === 'trabajo' && R.trabajos) || (k === 'criticas' && R.n > 2));
  const chips = !E.compacto && filtros.length > 1 ? `<div class="rs-filtros" role="group" aria-label="Filtrar opiniones">${filtros.map(([k, t]) => `<button type="button" class="rs-chip${E.filtro === k ? ' on' : ''}" aria-pressed="${E.filtro === k}" data-rs-filtro="${k}">${t}</button>`).join('')}</div>` : '';
  let lista = E.reviews.slice();
  if (E.filtro === 'fotos') lista = lista.filter(r => r.fotos && r.fotos.length);
  if (E.filtro === 'trabajo') lista = lista.filter(r => r.trabajo_id);
  if (E.filtro === 'criticas') lista.sort((a, b) => a.rating - b.rating || new Date(b.created_at) - new Date(a.created_at));
  const items = lista.length
    ? lista.slice(0, E.mostrar).map(r => articulo(r, E)).join('') + (lista.length > E.mostrar ? `<button type="button" class="btn-action-drawer rs-mas" data-rs-mas>Ver más opiniones (${lista.length - E.mostrar})</button>` : '')
    : `<p class="rs-vacio">${R.n ? 'No hay opiniones con ese filtro.' : 'Todavía nadie dejó su opinión. ¡Sé el primero!'}</p>`;
  // Formulario
  let form;
  if (!miId) form = '<p class="rs-ayuda rs-login">Iniciá sesión para dejar tu opinión.</p>';
  else if (E.owner && E.owner === miId) form = '';
  else if (!E.formAbierto) form = E.reviews.some(r => r.user_id === miId)
    ? `<p class="rs-ayuda">Ya dejaste tu opinión. <button type="button" class="link-button" data-rs-editar>Editarla</button></p>`
    : '<div class="rs-abrir-fila"><button type="button" class="btn-computo rs-abrir" data-rs-editar>Dejar mi opinión</button></div>';
  else form = `<div class="rs-form-host" data-rs-form>${formHtml(E.form, { idBase: E.prefix, titulo: E.form.editando ? 'Editá tu opinión' : 'Dejá tu opinión' })}<button type="button" class="link-button rs-cancelar" data-rs-cerrar>Cancelar</button>${Ver.esVerificado() ? '' : '<p class="ver-nota-chica">Para publicar opiniones tenés que tener el <button type="button" class="casa-link" onclick="window.nexoBraApp.irAVerificar()">perfil verificado</button>.</p>'}${E.sin072 ? '<p class="rs-ayuda">Los criterios y las fotos se guardan cuando esté corrida la migración 072.</p>' : ''}</div>`;
  box.innerHTML = `${resumen}${tiraFotos}${chips}<div class="rs-lista">${items}</div>${form}`;
  if (!box.dataset.rsEnganchado) {
    box.dataset.rsEnganchado = '1';
    box.addEventListener('click', (e) => {
      const Es = ESTADO[containerId]; if (!Es) return;
      const f = e.target.closest('[data-rs-filtro]'); if (f) { Es.filtro = f.dataset.rsFiltro; Es.mostrar = 8; pintar(containerId); return; }
      if (e.target.closest('[data-rs-mas]')) { Es.mostrar += 8; pintar(containerId); return; }
      if (e.target.closest('[data-rs-editar]')) { Es.formAbierto = true; pintar(containerId); box.querySelector('[data-rs-form] [data-rs-star], [data-rs-form] button, [data-rs-form] textarea')?.focus(); return; }
      if (e.target.closest('[data-rs-cerrar]')) { Es.formAbierto = false; pintar(containerId); box.querySelector('[data-rs-editar]')?.focus(); return; }
      const u = e.target.closest('[data-rs-util]'); if (u) { toggleUtil(containerId, u.dataset.rsUtil); return; }
    });
  }
  const host = box.querySelector('[data-rs-form]');
  if (host) engancharForm(host, E.form, { onCambio: () => pintarForm(containerId), onEnviar: () => enviar(containerId) });
}
function pintarForm(containerId) {
  const box = document.getElementById(containerId), E = ESTADO[containerId];
  const host = box && box.querySelector('[data-rs-form]');
  if (!host || !E) return;
  const foco = document.activeElement?.dataset?.rsStar;
  const nuevo = document.createElement('div');
  nuevo.innerHTML = formHtml(E.form, { idBase: E.prefix, titulo: E.form.editando ? 'Editá tu opinión' : 'Dejá tu opinión' });
  host.querySelector('.rs-form').replaceWith(nuevo.firstElementChild);
  if (foco) host.querySelector(`[data-rs-star="${foco}"]`)?.focus();
}

async function toggleUtil(containerId, reviewId) {
  const E = ESTADO[containerId];
  if (!ST.authState.user) { ST.showToast('Iniciá sesión para marcar una opinión.'); return; }
  const { data, error } = await ST.supabaseClient.rpc('resena_util_toggle', { p_review: reviewId });
  if (error) { ST.showToast(ST.friendlyError(error, 'marcar la opinión')); return; }
  const u = E.utiles[reviewId] || { n: 0, mio: false };
  E.utiles[reviewId] = { n: Number(data) || 0, mio: !u.mio };
  pintar(containerId);
}

async function enviar(containerId) {
  const E = ESTADO[containerId];
  if (!E || E.form.enviando) return;
  if (!ST.authState.user) { ST.showToast('Iniciá sesión para dejar tu opinión.'); return; }
  if (!formCompleto(E.form)) { ST.showToast('Completá la nota general y los 4 criterios.'); return; }
  if (!(await Ver.exigirVerificado('publicar una opinión'))) return;
  E.form.enviando = true; pintarForm(containerId);
  const uid = ST.authState.user.id;
  const previa = E.reviews.find(r => r.user_id === uid);
  let subidas = { rutas: [], nuevas: [] };
  try {
    if (!E.sin072 && E.form.fotos.length) subidas = await subirFotos(E.form);
  } catch (err) {
    E.form.enviando = false; pintarForm(containerId);
    ST.showToast(/bucket|not found/i.test(err.message || '') ? 'Falta correr la migración 072 para subir fotos.' : 'No se pudieron subir las fotos. Probá de nuevo.');
    return;
  }
  const fila = { provider_id: E.providerId, user_id: uid, rating: E.form.general, comment: E.form.txt.trim() || null };
  if (!E.sin072) { fila.criterios = criteriosDe(E.form); fila.fotos = subidas.rutas; }
  const { error } = await ST.supabaseClient.from('provider_reviews').upsert(fila, { onConflict: 'provider_id,user_id' });
  E.form.enviando = false;
  if (error) {
    if (subidas.nuevas.length) ST.supabaseClient.storage.from(BUCKET).remove(subidas.nuevas).catch(() => {});
    pintarForm(containerId);
    if (Ver.manejarError(error)) return;
    ST.showToast('No se pudo publicar tu opinión: ' + ST.friendlyError(error, 'publicar la opinión'));
    return;
  }
  // Fotos que se sacaron al editar: se borran del bucket
  const quitadas = (previa?.fotos || []).filter(p => !subidas.rutas.includes(p));
  if (quitadas.length) ST.supabaseClient.storage.from(BUCKET).remove(quitadas).catch(() => {});
  E.form.fotos.forEach(f => { if (f.blob) URL.revokeObjectURL(f.url); });
  ST.showToast(previa ? 'Listo, actualizamos tu opinión.' : '¡Gracias por tu opinión!');
  cargar(E.branchId, E.providerId, containerId, E.prefix);
}

/** Admin: al borrar una reseña, borrar también sus fotos del bucket (Storage no deja hacerlo por SQL). */
export async function borrarFotos(paths) {
  if (paths && paths.length) await ST.supabaseClient.storage.from(BUCKET).remove(paths).catch(() => {});
}
