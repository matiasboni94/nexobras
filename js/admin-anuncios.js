// =========================================================
// admin-anuncios.js — (14/12, Ronda 1) Admin: franja del inicio
// =========================================================
// Migración 073. Lista, alta y edición de los avisos que rotan debajo de las
// 3 tarjetas del inicio (máximo 5 a la vez, por "orden"). Logo opcional (se
// convierte a WebP 240 px). Vistas y clics de los últimos 30 días.
// Los avisos "pago" se pueden cargar, pero no se muestran hasta que se habilite
// la monetización (planes_config.anuncios_pagos = true, a mano en Supabase).
// Se carga solo al abrir la página (import dinámico desde admin.js).
// =========================================================
import * as ST from './state.js';
import * as Img from './imagenes.js';
import * as Franja from './franja.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const TIPOS = [['propio', 'NEXOBRA (propio)'], ['institucional', 'Institución (gratis)'], ['pago', 'Pago (marca o comercio)']];
const FORMATOS = [['tarjeta', 'Tarjeta (texto con ícono o logo)'], ['banner', 'Banner animado (video MP4)']];
const MEDIDA = { pc: { w: 1600, h: 300, nombre: 'Compu' }, cel: { w: 1080, h: 540, nombre: 'Celular' } };
const ICONOS = [['presupuesto', 'Presupuesto'], ['calculadora', 'Calculadora'], ['oficios', 'Oficios'], ['precios', 'Precios'], ['sobrantes', 'Sobrantes'], ['casa', 'Casa'], ['institucion', 'Institución'], ['megafono', 'Megáfono']];
const RE_DESTINO = /^(\/[A-Za-z0-9_./?=&%#-]*|https:\/\/\S{4,250})$/;
const fecha = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

let avisos = [];
let resultados = new Map();

function falta073(error) {
  return /anuncios|admin_anuncios_resultados|schema cache|does not exist/i.test(error?.message || '');
}
function falta088(error) {
  return /formato|banner_pc_v|banner_cel_v|mime type|video\/mp4/i.test(error?.message || '');
}
function falta089(error) {
  return /duracion_s|banner_una_vez/i.test(error?.message || '');
}
function errorTxt(error) {
  if (falta089(error)) return 'Falta correr la migración 089 (duración de los avisos) en Supabase.';
  if (falta088(error)) return 'Falta correr la migración 088 (banners de la franja) en Supabase.';
  return falta073(error) ? 'Falta correr la migración 073 (imágenes y franja) en Supabase.' : (error?.message || String(error));
}

function vigente(a) {
  const hoy = new Date().toISOString().slice(0, 10);
  return a.activo && (!a.desde || a.desde <= hoy) && (!a.hasta || a.hasta >= hoy);
}

export async function cargarAnuncios() {
  const root = document.getElementById('admin-anuncios-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClick);
  }
  root.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const [{ data, error }, res] = await Promise.all([
    ST.supabaseClient.from('anuncios').select('*').order('orden').order('created_at'),
    ST.supabaseClient.rpc('admin_anuncios_resultados', { p_dias: 30 }),
  ]);
  if (error) { root.innerHTML = `<p class="qr-error">${esc(errorTxt(error))}</p>`; return; }
  avisos = data || [];
  resultados = new Map(((res && res.data) || []).map(r => [r.anuncio_id, r]));
  pintarLista(root);
}

function pintarLista(root) {
  const vig = avisos.filter(a => vigente(a) && a.tipo !== 'pago');
  const enFranja = new Set(vig.slice(0, 5).map(a => a.id));
  root.innerHTML = `
    <p class="admin-dash-note">Se muestran como máximo <strong>5</strong> a la vez: los activos y vigentes de <strong>menor orden</strong>. Cambian cada 8 segundos y la gente puede pausarlos. Los <strong>pagos</strong> quedan cargados pero <strong>no se muestran</strong> hasta que se habilite la monetización.</p>
    <button type="button" class="btn-computo" data-anu="nuevo">+ Nuevo aviso</button>
    <div id="anu-form-box"></div>
    <div class="anu-lista">
      ${avisos.length ? avisos.map(a => filaHtml(a, enFranja.has(a.id))).join('') : '<p>Todavía no hay avisos.</p>'}
    </div>`;
}

function filaHtml(a, enFranja) {
  const r = resultados.get(a.id);
  const v = r ? Number(r.vistas) : 0, c = r ? Number(r.clics) : 0;
  const tipo = (TIPOS.find(t => t[0] === a.tipo) || [a.tipo, a.tipo])[1];
  const estado = !a.activo ? 'Apagado'
    : a.tipo === 'pago' ? 'Pago: oculto hasta habilitar la monetización'
    : !vigente(a) ? 'Fuera de fecha'
    : a.formato === 'banner' && !a.banner_pc_v && !a.banner_cel_v ? 'Banner sin video: no se muestra hasta que subas uno'
    : enFranja ? 'Se muestra' : 'Activo, pero quedó fuera de los 5';
  return `<article class="anu-fila${a.activo ? '' : ' anu-apagado'}">
    <div class="anu-prev">${Franja.avisoHtml(a)}</div>
    <div class="anu-datos">
      <p><strong>${esc(tipo)}</strong> · orden ${esc(a.orden)} · <span class="anu-estado">${esc(estado)}</span></p>
      <p>${a.desde || a.hasta ? `Del ${esc(fecha(a.desde) || 'principio')} al ${esc(fecha(a.hasta) || 'sin fecha de fin')}` : 'Sin fechas'} · Destino: <code>${esc(a.destino)}</code></p>
      <p>Últimos 30 días: <strong>${v}</strong> vistas · <strong>${c}</strong> clics${v ? ` (${(c / v * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %)` : ''}</p>
      <div class="anu-botones">
        <button type="button" class="btn-action-drawer" data-anu="editar" data-id="${a.id}">Editar</button>
        <button type="button" class="btn-action-drawer" data-anu="activo" data-id="${a.id}">${a.activo ? 'Apagar' : 'Encender'}</button>
        <button type="button" class="btn-action-drawer" data-anu="borrar" data-id="${a.id}">Borrar</button>
      </div>
    </div>
  </article>`;
}

function slotBanner(a, v) {
  const m = MEDIDA[v];
  const ver = v === 'pc' ? a.banner_pc_v : a.banner_cel_v;
  const src = ver && a.id ? `/img/a/${encodeURIComponent(a.id)}-${v}.mp4?v=${ver}` : '';
  const otra = v === 'pc' ? 'celular' : 'compu';
  if (src) {
    return `<div class="anu-banner-slot" data-v="${v}">
    <div class="anu-slot-cab"><strong>${m.nombre} · ${m.w} × ${m.h} px</strong><span class="anu-slot-ok">✓ Subido</span></div>
    <video src="${esc(src)}" muted playsinline loop autoplay preload="metadata" aria-hidden="true"></video>
    <div class="anu-botones">
      <label class="btn-action-drawer adm-img-elegir">Cambiar video<input type="file" accept="video/mp4" data-anu-banner="${v}" hidden></label>
      <button type="button" class="btn-action-drawer" data-anu-banner-quitar="${v}">Quitar</button>
    </div>
  </div>`;
  }
  return `<label class="anu-banner-slot anu-banner-vacio" data-v="${v}" data-anu-soltar="${v}">
    <strong>${m.nombre} · ${m.w} × ${m.h} px</strong>
    <span class="anu-slot-marco" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"></path><path d="M7 9l5-5 5 5"></path><path d="M4 20h16"></path></svg></span>
    <span class="anu-slot-accion">Elegí o arrastrá el MP4</span>
    <small>Si no subís este, se usa el de ${otra}.</small>
    <input type="file" accept="video/mp4" data-anu-banner="${v}" class="sr-only">
  </label>`;
}

/** Lee ancho, alto y duración de un MP4 elegido, sin subirlo. */
function medirVideo(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const vid = document.createElement('video');
    vid.preload = 'metadata'; vid.muted = true;
    vid.onloadedmetadata = () => { resolve({ w: vid.videoWidth, h: vid.videoHeight, s: vid.duration }); URL.revokeObjectURL(url); };
    vid.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
    vid.src = url;
  });
}

const campo = (id, etq, input, ayuda = '', clase = '') =>
  `<div class="config-field${clase ? ' ' + clase : ''}"><label for="${id}"${id === 'anu-titulo' ? ' id="anu-titulo-etq"' : ''}>${etq}</label>${input}${ayuda ? `<small${id === 'anu-titulo' ? ' id="anu-titulo-ayuda"' : ''}>${ayuda}</small>` : ''}</div>`;

function etqTitulo(banner) { return banner ? 'Qué dice el banner (hasta 70)' : 'Título (hasta 70)'; }
function ayudaTitulo(banner) { return banner ? 'No se ve: lo leen los lectores de pantalla en lugar del video.' : ''; }

function formHtml(a) {
  const opt = (lista, val) => lista.map(([k, t]) => `<option value="${k}"${k === val ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const fmt = a.formato || 'tarjeta';
  const banner = fmt === 'banner';
  const ocultoSi = (c) => (c ? ' hidden' : '');
  return `<form class="anu-form" id="anu-form" novalidate>
    <h4>${a.id ? 'Editar aviso' : 'Nuevo aviso'}</h4>
    <div class="excel-config-grid" id="anu-grilla">
      ${campo('anu-tipo', 'Tipo', `<select id="anu-tipo" class="form-select">${opt(TIPOS, a.tipo || 'propio')}</select>`)}
      <div class="config-field"><span class="anu-etq-campo" id="anu-formato-etq">Formato</span>
        <input type="hidden" id="anu-formato" value="${fmt}">
        <div class="anu-segmento" role="group" aria-labelledby="anu-formato-etq">
          ${FORMATOS.map(([k]) => `<button type="button" data-anu-fmt="${k}" aria-pressed="${k === fmt}">${k === 'banner' ? 'Banner animado' : 'Tarjeta'}</button>`).join('')}
        </div>
      </div>
      ${campo('anu-anunciante', 'Quién lo publica', `<input id="anu-anunciante" class="form-select" maxlength="80" value="${esc(a.anunciante || '')}" placeholder="Solo en institucionales y pagos">`)}
      ${campo('anu-titulo', etqTitulo(banner), `<input id="anu-titulo" class="form-select" maxlength="70" required value="${esc(a.titulo || '')}">`, ayudaTitulo(banner) || ' ')}
      <div class="config-field anu-solo-tarjeta"${ocultoSi(banner)}><label for="anu-texto">Texto (hasta 140)</label><input id="anu-texto" class="form-select" maxlength="140" value="${esc(a.texto || '')}"></div>
      <div class="config-field anu-solo-tarjeta"${ocultoSi(banner)}><label for="anu-boton">Botón (hasta 30)</label><input id="anu-boton" class="form-select" maxlength="30" value="${esc(a.boton || '')}" placeholder="Ver más"></div>
      ${campo('anu-destino', 'Adónde lleva', `<input id="anu-destino" class="form-select" required value="${esc(a.destino || '/')}" placeholder="/pedi-presupuesto o https://...">`, 'Una página del sitio (empieza con /) o una web (https://).')}
      <div class="config-field anu-solo-tarjeta"${ocultoSi(banner)}><label for="anu-icono">Ícono (si no tiene logo)</label><select id="anu-icono" class="form-select">${opt(ICONOS, a.icono || 'casa')}</select></div>
      ${campo('anu-orden', 'Orden (menor sale primero)', `<input id="anu-orden" type="number" class="form-select" step="1" value="${esc(a.orden ?? 10)}">`)}
      ${campo('anu-desde', 'Desde (opcional)', `<input id="anu-desde" type="date" class="form-select" value="${esc(a.desde || '')}">`)}
      ${campo('anu-hasta', 'Hasta (opcional)', `<input id="anu-hasta" type="date" class="form-select" value="${esc(a.hasta || '')}">`)}
    </div>
    <p class="anu-nota anu-solo-banner"${ocultoSi(!banner)}>Texto, Botón e Ícono no aparecen: solo se usan en las tarjetas.</p>
    <div class="anu-fila-dur" id="anu-fila-dur">
      <label class="anu-dur" for="anu-duracion">Segundos en pantalla
        <input id="anu-duracion" type="number" class="form-select" min="3" max="30" step="1" inputmode="numeric" value="${esc(a.duracion_s ?? '')}" placeholder="8">
        <small id="anu-dur-ayuda">${a.duracion_s ? '' : 'Vacío = 8 s.'}</small>
      </label>
      <label class="adm-img-check anu-solo-banner"${ocultoSi(!banner)}><input type="checkbox" id="anu-una-vez"${a.banner_una_vez ? ' checked' : ''}> Reproducir una vez y quedarse en el último cuadro</label>
    </div>
    <section class="anu-videos anu-solo-banner"${ocultoSi(!banner)} id="anu-videos">
      <div class="anu-videos-cab"><h5>Videos del banner</h5><small>MP4 sin sonido · 5 a 8 s · ideal menos de 1 MB (máx. 3 MB)${a.id ? '' : ' · al elegir uno, el aviso se guarda solo'}</small></div>
      <div class="anu-banners">${['pc', 'cel'].map(v => slotBanner(a, v)).join('')}</div>
    </section>
    <label class="adm-img-check" id="anu-activo-fila"><input type="checkbox" id="anu-activo"${a.activo === false ? '' : ' checked'}> Activo</label>
    <div class="config-field anu-solo-tarjeta"${ocultoSi(banner)}>
      <span class="anu-etq">Logo (opcional, cuadrado)</span>
      <div class="anu-botones"><label class="btn-action-drawer adm-img-elegir">${a.imagen_v ? 'Cambiar logo' : 'Subir logo'}<input type="file" id="anu-logo" accept="image/*" hidden></label>
        ${a.imagen_v && a.id ? '<button type="button" class="btn-action-drawer" id="anu-sin-logo">Quitar logo</button>' : ''}</div>
      ${a.id ? '' : '<small>Al elegir el logo, el aviso se guarda solo.</small>'}
    </div>
    <div class="anu-vista-cab"><span class="anu-etq">Así se ve en el inicio</span>
      <span class="anu-segmento anu-segmento-chico anu-solo-banner" role="group" aria-label="Pantalla de la vista previa"${ocultoSi(!banner)}>
        <button type="button" data-anu-vista="pc" aria-pressed="true">Compu</button><button type="button" data-anu-vista="cel" aria-pressed="false">Celular</button>
      </span>
    </div>
    <div class="anu-vista" id="anu-vista"></div>
    <p class="adm-img-msg" id="anu-msg" role="status" aria-live="polite"></p>
    <div class="anu-botones">
      <button type="submit" class="btn-computo">Guardar</button>
      <button type="button" class="btn-action-drawer" data-anu="cerrar">Cancelar</button>
    </div>
  </form>`;
}

function leerForm(base) {
  const v = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  return {
    tipo: v('anu-tipo'),
    anunciante: v('anu-anunciante') || null,
    titulo: v('anu-titulo'),
    texto: v('anu-texto') || null,
    boton: v('anu-boton') || null,
    destino: v('anu-destino'),
    icono: v('anu-icono') || null,
    orden: parseInt(v('anu-orden'), 10) || 10,
    desde: v('anu-desde') || null,
    hasta: v('anu-hasta') || null,
    activo: !!(document.getElementById('anu-activo') || {}).checked,
    imagen_v: base.imagen_v || null,
    formato: v('anu-formato') || 'tarjeta',
    duracion_s: v('anu-duracion') === '' ? null : parseInt(v('anu-duracion'), 10),
    banner_una_vez: !!(document.getElementById('anu-una-vez') || {}).checked,
    banner_pc_v: base.banner_pc_v || null,
    banner_cel_v: base.banner_cel_v || null,
    id: base.id || null,
  };
}

/** Problemas que impiden guardar (null si está todo bien). */
function problema(d) {
  if (d.titulo.length < 3) return d.formato === 'banner' ? 'Escribí qué dice el banner (al menos 3 letras): es lo que leen los lectores de pantalla.' : 'El título tiene que tener al menos 3 letras.';
  if (!RE_DESTINO.test(d.destino)) return 'El destino tiene que empezar con / (página del sitio) o con https://';
  if (d.duracion_s !== null && !(d.duracion_s >= 3 && d.duracion_s <= 30)) return 'Los segundos en pantalla van de 3 a 30 (o dejalo vacío para 8 s).';
  if (d.desde && d.hasta && d.hasta < d.desde) return 'La fecha "hasta" es anterior a "desde".';
  if (d.tipo !== 'propio' && !d.anunciante) return 'Poné quién lo publica: en los avisos de instituciones y pagos tiene que figurar.';
  return null;
}

/** Guarda la fila (alta o cambio) y devuelve la fila guardada. Tira error con el texto para mostrar. */
async function guardarFila(base, d) {
  const p = problema(d);
  if (p) throw Object.assign(new Error(p), { propio: true });
  const fila = { ...d }; delete fila.id; delete fila.imagen_v; delete fila.banner_pc_v; delete fila.banner_cel_v;
  fila.updated_at = new Date().toISOString();
  const q = base.id
    ? ST.supabaseClient.from('anuncios').update(fila).eq('id', base.id).select().single()
    : ST.supabaseClient.from('anuncios').insert(fila).select().single();
  const { data, error } = await q;
  if (error) throw Object.assign(new Error('No se pudo guardar: ' + errorTxt(error)), { propio: true });
  return data;
}

/** (23/12) Antes de subir un archivo a un aviso nuevo, lo guarda solo. Devuelve el aviso con id. */
async function asegurarGuardado(a) {
  if (a.id) return a;
  const msg = document.getElementById('anu-msg');
  msg.textContent = 'Guardando el aviso…';
  const data = await guardarFila(a, leerForm(a));
  Object.assign(a, data);
  return a;
}

/** Vuelve a pintar la lista y el form después de subir o quitar un archivo, sin perder lo que se estaba editando. */
async function reabrir(a, pisar = {}, texto = '') {
  const pend = document.getElementById('anu-form') ? leerForm(a) : {};
  const vista = (document.querySelector('[data-anu-vista][aria-pressed="true"]') || {}).dataset?.anuVista;
  await cargarAnuncios();
  const fresco = avisos.find(x => x.id === a.id) || a;
  abrirForm({ ...fresco, ...pend, id: a.id, imagen_v: a.imagen_v, banner_pc_v: a.banner_pc_v, banner_cel_v: a.banner_cel_v, ...pisar }, vista);
  if (texto) document.getElementById('anu-msg').textContent = texto;
}

function abrirForm(a, vistaInicial = 'pc') {
  const box = document.getElementById('anu-form-box');
  box.innerHTML = formHtml(a);
  const form = document.getElementById('anu-form');
  const $ = (id) => document.getElementById(id);
  let vistaV = vistaInicial === 'cel' ? 'cel' : 'pc';
  const vista = () => {
    const d = { ...leerForm(a), titulo: leerForm(a).titulo || 'Título del aviso' };
    const caja = $('anu-vista');
    caja.classList.toggle('anu-vista-cel', d.formato === 'banner' && vistaV === 'cel');
    if (d.formato === 'banner' && !d.banner_pc_v && !d.banner_cel_v) {
      caja.innerHTML = `<div class="anu-vista-vacia anu-vista-vacia-${vistaV}">Subí un video para ver el banner</div>`;
    } else caja.innerHTML = Franja.avisoHtml(d, { version: vistaV });
  };
  form.addEventListener('input', vista);
  form.addEventListener('change', vista);
  $('anu-vista').addEventListener('click', (e) => e.preventDefault());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('anu-msg');
    msg.textContent = 'Guardando…';
    try {
      const nuevo = !a.id;
      const data = await guardarFila(a, leerForm(a));
      ST.showToast(nuevo ? (data.formato === 'banner' ? 'Aviso creado. Ahora subile los videos.' : 'Aviso creado.') : 'Aviso actualizado');
      await cargarAnuncios();
      if (nuevo && data) abrirForm(data);
    } catch (err) { msg.textContent = err && err.propio ? err.message : 'No se pudo guardar: ' + errorTxt(err); }
  });

  // Formato: Tarjeta o Banner (botones de dos opciones)
  const ponerFormato = (fmt) => {
    $('anu-formato').value = fmt;
    const banner = fmt === 'banner';
    form.querySelectorAll('[data-anu-fmt]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.anuFmt === fmt)));
    form.querySelectorAll('.anu-solo-banner').forEach(el => { el.hidden = !banner; });
    form.querySelectorAll('.anu-solo-tarjeta').forEach(el => { el.hidden = banner; });
    $('anu-titulo-etq').textContent = etqTitulo(banner);
    const ay = $('anu-titulo-ayuda'); if (ay) ay.textContent = ayudaTitulo(banner) || ' ';
    // la duración va junto a los videos en el banner, y debajo de los datos en la tarjeta
    const filaDur = $('anu-fila-dur');
    if (banner) $('anu-videos').appendChild(filaDur); else form.insertBefore(filaDur, $('anu-activo-fila'));
    vista();
  };
  form.querySelectorAll('[data-anu-fmt]').forEach(b => b.addEventListener('click', () => ponerFormato(b.dataset.anuFmt)));
  form.querySelectorAll('[data-anu-vista]').forEach(b => b.addEventListener('click', () => {
    vistaV = b.dataset.anuVista;
    form.querySelectorAll('[data-anu-vista]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    vista();
  }));
  form.querySelectorAll('[data-anu-vista]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.anuVista === vistaV)));
  ponerFormato($('anu-formato').value);

  // Videos del banner: elegir o arrastrar
  const subirBanner = async (v, f) => {
    const m = MEDIDA[v];
    const msg = $('anu-msg');
    if (!f) return;
    if (!/^video\/mp4$/i.test(f.type) && !/\.mp4$/i.test(f.name || '')) { msg.textContent = 'Tiene que ser un video MP4.'; return; }
    const med = await medirVideo(f);
    let aviso = '';
    if (med && med.w && med.h) {
      const desvio = Math.abs((med.w / med.h) / (m.w / m.h) - 1);
      if (desvio > 0.03) aviso = ` Ojo: mide ${med.w} × ${med.h} px y lo ideal es ${m.w} × ${m.h}; se va a recortar para llenar el espacio.`;
      else if (med.w < m.w * 0.75) aviso = ` Ojo: mide ${med.w} × ${med.h} px, puede verse borroso (ideal ${m.w} × ${m.h}).`;
      if (med.s > 15) aviso += ` Dura ${Math.round(med.s)} s: lo ideal son 5 a 8 s.`;
    }
    // (089) La duración en pantalla sale del video (redondeada para arriba, entre 3 y 30 s)
    const durVideo = med && isFinite(med.s) && med.s > 0 ? Math.min(30, Math.max(3, Math.ceil(med.s - 0.1))) : null;
    try {
      await asegurarGuardado(a);
      msg.textContent = `Subiendo el video (${m.nombre.toLowerCase()})…`;
      await Img.subirBannerAnuncio(a.id, v, f);
      const col = v === 'pc' ? 'banner_pc_v' : 'banner_cel_v';
      const nv = (a[col] || 0) + 1;
      const cambios = { [col]: nv, formato: 'banner', updated_at: new Date().toISOString() };
      if (durVideo) cambios.duracion_s = durVideo;
      let { error } = await ST.supabaseClient.from('anuncios').update(cambios).eq('id', a.id);
      if (error && falta089(error)) {   // sin la 089: se guarda el video igual, sin la duración
        delete cambios.duracion_s;
        ({ error } = await ST.supabaseClient.from('anuncios').update(cambios).eq('id', a.id));
        if (!error) aviso += ' (La duración no se guardó: falta correr la migración 089.)';
      }
      if (error) throw error;
      a[col] = nv; a.formato = 'banner';
      if (cambios.duracion_s) a.duracion_s = cambios.duracion_s;
      await reabrir(a, { formato: 'banner', ...(cambios.duracion_s ? { duracion_s: cambios.duracion_s } : {}) },
        'Video guardado.' + (cambios.duracion_s ? ` Queda ${cambios.duracion_s} s en pantalla (lo que dura el video; si querés otro tiempo, cambialo y guardá).` : '') + aviso);
    } catch (err) { msg.textContent = (err && err.propio ? err.message : 'No se pudo: ' + errorTxt(err)); }
  };
  form.querySelectorAll('[data-anu-banner]').forEach(inp => inp.addEventListener('change', () => {
    const f = inp.files && inp.files[0];
    inp.value = '';   // para poder volver a elegir el mismo archivo si algo falló
    subirBanner(inp.dataset.anuBanner, f);
  }));
  form.querySelectorAll('[data-anu-soltar]').forEach(zona => {
    zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('anu-soltando'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('anu-soltando'));
    zona.addEventListener('drop', (e) => {
      e.preventDefault(); zona.classList.remove('anu-soltando');
      subirBanner(zona.dataset.anuSoltar, e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
    });
  });
  form.querySelectorAll('[data-anu-banner-quitar]').forEach(b => b.addEventListener('click', async () => {
    const v = b.dataset.anuBannerQuitar;
    const col = v === 'pc' ? 'banner_pc_v' : 'banner_cel_v';
    const msg = $('anu-msg');
    const { error } = await ST.supabaseClient.from('anuncios').update({ [col]: null, updated_at: new Date().toISOString() }).eq('id', a.id);
    if (error) { msg.textContent = 'No se pudo: ' + errorTxt(error); return; }
    ST.supabaseClient.storage.from('anuncios').remove([`${a.id}-${v}.mp4`]).then(() => {}, () => {});
    a[col] = null;
    await reabrir(a, {}, 'Video quitado.');
  }));

  const logo = $('anu-logo');
  if (logo) logo.addEventListener('change', async () => {
    const f = logo.files && logo.files[0]; if (!f) return;
    const msg = $('anu-msg');
    try {
      await asegurarGuardado(a);
      msg.textContent = 'Subiendo logo…';
      await Img.subirLogoAnuncio(a.id, f);
      const nv = (a.imagen_v || 0) + 1;
      const { error } = await ST.supabaseClient.from('anuncios').update({ imagen_v: nv, updated_at: new Date().toISOString() }).eq('id', a.id);
      if (error) throw error;
      a.imagen_v = nv;
      await reabrir(a, {}, 'Logo guardado.');
    } catch (err) { msg.textContent = (err && err.propio ? err.message : 'No se pudo: ' + errorTxt(err)); }
  });
  const sinLogo = $('anu-sin-logo');
  if (sinLogo) sinLogo.addEventListener('click', async () => {
    const msg = $('anu-msg');
    const { error } = await ST.supabaseClient.from('anuncios').update({ imagen_v: null, updated_at: new Date().toISOString() }).eq('id', a.id);
    if (error) { msg.textContent = 'No se pudo: ' + errorTxt(error); return; }
    ST.supabaseClient.storage.from('anuncios').remove([`${a.id}-240.webp`]).then(() => {}, () => {});
    a.imagen_v = null;
    await reabrir(a, {}, 'Logo quitado.');
  });
  $('anu-titulo').focus({ preventScroll: true });
}

async function onClick(e) {
  if (e.target.closest('.anu-prev a')) { e.preventDefault(); return; }
  const b = e.target.closest('[data-anu]');
  if (!b) return;
  const accion = b.dataset.anu;
  const a = avisos.find(x => x.id === b.dataset.id);
  if (accion === 'nuevo') { abrirForm({ tipo: 'propio', activo: true, orden: 50, destino: '/' }); return; }
  if (accion === 'cerrar') { document.getElementById('anu-form-box').innerHTML = ''; cargarAnuncios(); return; }
  if (accion === 'editar' && a) { abrirForm({ ...a }); document.getElementById('anu-form-box').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (accion === 'activo' && a) {
    const { error } = await ST.supabaseClient.from('anuncios').update({ activo: !a.activo, updated_at: new Date().toISOString() }).eq('id', a.id);
    if (error) { ST.showToast('No se pudo: ' + errorTxt(error)); return; }
    cargarAnuncios();
    return;
  }
  if (accion === 'borrar' && a) {
    if (!confirm(`¿Borrar el aviso "${a.titulo}"? Se pierden también sus vistas y clics. Si solo querés que no se vea, usá "Apagar".`)) return;
    const { error } = await ST.supabaseClient.from('anuncios').delete().eq('id', a.id);
    if (error) { ST.showToast('No se pudo: ' + errorTxt(error)); return; }
    if (a.imagen_v) ST.supabaseClient.storage.from('anuncios').remove([`${a.id}-240.webp`]).then(() => {}, () => {});
    if (a.banner_pc_v || a.banner_cel_v) ST.supabaseClient.storage.from('anuncios').remove([`${a.id}-pc.mp4`, `${a.id}-cel.mp4`]).then(() => {}, () => {});
    cargarAnuncios();
    return;
  }
}
