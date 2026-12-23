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
  const src = ver ? `/img/a/${encodeURIComponent(a.id)}-${v}.mp4?v=${ver}` : '';
  return `<div class="anu-banner-slot" data-v="${v}">
    <strong>${m.nombre}: ${m.w} × ${m.h} px</strong>
    ${src ? `<video src="${esc(src)}" muted playsinline loop autoplay preload="metadata"></video>` : '<small>Sin video todavía.</small>'}
    <div class="anu-botones">
      <label class="btn-action-drawer adm-img-elegir">${src ? 'Cambiar video' : 'Subir video'}<input type="file" accept="video/mp4" data-anu-banner="${v}" hidden></label>
      ${src ? `<button type="button" class="btn-action-drawer" data-anu-banner-quitar="${v}">Quitar</button>` : ''}
    </div>
  </div>`;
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

function formHtml(a) {
  const opt = (lista, val) => lista.map(([k, t]) => `<option value="${k}"${k === val ? ' selected' : ''}>${esc(t)}</option>`).join('');
  return `<form class="anu-form" id="anu-form" novalidate>
    <h4>${a.id ? 'Editar aviso' : 'Nuevo aviso'}</h4>
    <div class="excel-config-grid">
      <div class="config-field"><label for="anu-tipo">Tipo</label><select id="anu-tipo" class="form-select">${opt(TIPOS, a.tipo || 'propio')}</select></div>
      <div class="config-field"><label for="anu-formato">Formato</label><select id="anu-formato" class="form-select">${opt(FORMATOS, a.formato || 'tarjeta')}</select><small>Banner: un video MP4 en loop, en dos medidas (compu y celular).</small></div>
      <div class="config-field"><label for="anu-anunciante">Quién lo publica (institución o marca)</label><input id="anu-anunciante" class="form-select" maxlength="80" value="${esc(a.anunciante || '')}" placeholder="Ej: Colegio de Arquitectos de Misiones"></div>
      <div class="config-field"><label for="anu-titulo">Título (hasta 70)</label><input id="anu-titulo" class="form-select" maxlength="70" required value="${esc(a.titulo || '')}"></div>
      <div class="config-field"><label for="anu-texto">Texto (hasta 140)</label><input id="anu-texto" class="form-select" maxlength="140" value="${esc(a.texto || '')}"></div>
      <div class="config-field"><label for="anu-boton">Botón (hasta 30)</label><input id="anu-boton" class="form-select" maxlength="30" value="${esc(a.boton || '')}" placeholder="Ver más"></div>
      <div class="config-field"><label for="anu-destino">Adónde lleva</label><input id="anu-destino" class="form-select" required value="${esc(a.destino || '/')}" placeholder="/pedi-presupuesto o https://..."><small>Una página del sitio (empieza con /) o una web (https://).</small></div>
      <div class="config-field"><label for="anu-icono">Ícono (si no tiene logo)</label><select id="anu-icono" class="form-select">${opt(ICONOS, a.icono || 'casa')}</select></div>
      <div class="config-field"><label for="anu-duracion">Segundos en pantalla</label><input id="anu-duracion" type="number" class="form-select" min="3" max="30" step="1" inputmode="numeric" value="${esc(a.duracion_s ?? '')}" placeholder="8"><small>De 3 a 30. Vacío = 8 s. En los banners se completa solo con lo que dura el video.</small></div>
      <div class="config-field"><label for="anu-orden">Orden (menor sale primero)</label><input id="anu-orden" type="number" class="form-select" step="1" value="${esc(a.orden ?? 10)}"></div>
      <div class="config-field"><label for="anu-desde">Desde (opcional)</label><input id="anu-desde" type="date" class="form-select" value="${esc(a.desde || '')}"></div>
      <div class="config-field"><label for="anu-hasta">Hasta (opcional)</label><input id="anu-hasta" type="date" class="form-select" value="${esc(a.hasta || '')}"></div>
    </div>
    <label class="adm-img-check"><input type="checkbox" id="anu-activo"${a.activo === false ? '' : ' checked'}> Activo</label>
    <div class="config-field anu-solo-banner"${(a.formato || 'tarjeta') === 'banner' ? '' : ' hidden'}>
      <span class="anu-etq">Videos del banner (MP4, sin sonido, 5 a 8 s en loop, ideal menos de 1 MB, máximo 3 MB)</span>
      <label class="adm-img-check"><input type="checkbox" id="anu-una-vez"${a.banner_una_vez ? ' checked' : ''}> Reproducir una vez y quedarse en el último cuadro (si no, el video vuelve a empezar)</label>
      <small>En el banner no se muestran el texto, el botón ni el ícono: el título se usa como descripción para lectores de pantalla, así que escribilo igual. Si subís una sola versión, se usa para las dos pantallas.</small>
      ${a.id ? `<div class="anu-banners">${['pc', 'cel'].map(v => slotBanner(a, v)).join('')}</div>` : '<small><b>Guardá el aviso primero y después le subís los videos.</b></small>'}
    </div>
    <div class="config-field anu-solo-tarjeta"${(a.formato || 'tarjeta') === 'banner' ? ' hidden' : ''}>
      <span class="anu-etq">Logo (opcional, cuadrado)</span>
      ${a.id ? `<div class="anu-botones"><label class="btn-action-drawer adm-img-elegir">${a.imagen_v ? 'Cambiar logo' : 'Subir logo'}<input type="file" id="anu-logo" accept="image/*" hidden></label>
        ${a.imagen_v ? '<button type="button" class="btn-action-drawer" id="anu-sin-logo">Quitar logo</button>' : ''}</div>` : '<small>Guardá el aviso primero y después le subís el logo.</small>'}
    </div>
    <p class="anu-etq">Así se ve:</p>
    <div class="anu-vista" id="anu-vista"></div>
    <p class="adm-img-msg" id="anu-msg" role="status" aria-live="polite"></p>
    <div class="anu-botones">
      <button type="submit" class="btn-computo">Guardar</button>
      <button type="button" class="btn-action-drawer" data-anu="cerrar">Cancelar</button>
    </div>
  </form>`;
}

function leerForm(base) {
  const v = (id) => document.getElementById(id).value.trim();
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
    activo: document.getElementById('anu-activo').checked,
    imagen_v: base.imagen_v || null,
    formato: (document.getElementById('anu-formato') || {}).value || 'tarjeta',
    duracion_s: v('anu-duracion') === '' ? null : parseInt(v('anu-duracion'), 10),
    banner_una_vez: !!(document.getElementById('anu-una-vez') || {}).checked,
    banner_pc_v: base.banner_pc_v || null,
    banner_cel_v: base.banner_cel_v || null,
    id: base.id || null,
  };
}

/** Vuelve a pintar el form después de subir o quitar un archivo, sin perder lo que se estaba editando. */
function reabrir(a, pisar = {}) {
  const pend = document.getElementById('anu-form') ? leerForm(a) : {};
  abrirForm({ ...a, ...pend, id: a.id, imagen_v: a.imagen_v, banner_pc_v: a.banner_pc_v, banner_cel_v: a.banner_cel_v, ...pisar });
}

function abrirForm(a) {
  const box = document.getElementById('anu-form-box');
  box.innerHTML = formHtml(a);
  const form = document.getElementById('anu-form');
  const vista = () => { document.getElementById('anu-vista').innerHTML = Franja.avisoHtml({ ...leerForm(a), titulo: leerForm(a).titulo || 'Título del aviso' }); };
  form.addEventListener('input', vista);
  form.addEventListener('change', vista);
  document.getElementById('anu-vista').addEventListener('click', (e) => e.preventDefault());
  vista();
  form.addEventListener('submit', (e) => { e.preventDefault(); guardar(a); });
  // (23/12, migración 088) Formato: tarjeta o banner
  const selFormato = document.getElementById('anu-formato');
  selFormato.addEventListener('change', () => {
    const banner = selFormato.value === 'banner';
    form.querySelectorAll('.anu-solo-banner').forEach(el => { el.hidden = !banner; });
    form.querySelectorAll('.anu-solo-tarjeta').forEach(el => { el.hidden = banner; });
  });
  form.querySelectorAll('[data-anu-banner]').forEach(inp => inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    const v = inp.dataset.anuBanner, m = MEDIDA[v];
    const msg = document.getElementById('anu-msg');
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
    msg.textContent = `Subiendo el video (${m.nombre.toLowerCase()})…`;
    try {
      await Img.subirBannerAnuncio(a.id, v, f);
      const campo = v === 'pc' ? 'banner_pc_v' : 'banner_cel_v';
      const nv = (a[campo] || 0) + 1;
      const cambios = { [campo]: nv, updated_at: new Date().toISOString() };
      if (selFormato.value === 'banner') cambios.formato = 'banner';
      if (durVideo) cambios.duracion_s = durVideo;
      let { error } = await ST.supabaseClient.from('anuncios').update(cambios).eq('id', a.id);
      if (error && falta089(error)) {   // sin la 089: se guarda el video igual, sin la duración
        delete cambios.duracion_s;
        ({ error } = await ST.supabaseClient.from('anuncios').update(cambios).eq('id', a.id));
        if (!error) aviso += ' (La duración no se guardó: falta correr la migración 089.)';
      }
      if (error) throw error;
      a[campo] = nv; if (cambios.formato) a.formato = 'banner';
      if (cambios.duracion_s) a.duracion_s = cambios.duracion_s;
      refrescarFila(a);
      reabrir(a, cambios.duracion_s ? { duracion_s: cambios.duracion_s } : {});
      document.getElementById('anu-msg').textContent = 'Video guardado.'
        + (cambios.duracion_s ? ` Queda ${cambios.duracion_s} s en pantalla (lo que dura el video; si querés otro tiempo, cambialo y guardá).` : '') + aviso;
    } catch (err) { msg.textContent = 'No se pudo: ' + errorTxt(err); }
  }));
  form.querySelectorAll('[data-anu-banner-quitar]').forEach(b => b.addEventListener('click', async () => {
    const v = b.dataset.anuBannerQuitar;
    const campo = v === 'pc' ? 'banner_pc_v' : 'banner_cel_v';
    const msg = document.getElementById('anu-msg');
    const { error } = await ST.supabaseClient.from('anuncios').update({ [campo]: null, updated_at: new Date().toISOString() }).eq('id', a.id);
    if (error) { msg.textContent = 'No se pudo: ' + errorTxt(error); return; }
    ST.supabaseClient.storage.from('anuncios').remove([`${a.id}-${v}.mp4`]).then(() => {}, () => {});
    a[campo] = null;
    refrescarFila(a);
    reabrir(a);
    document.getElementById('anu-msg').textContent = 'Video quitado.';
  }));
  const logo = document.getElementById('anu-logo');
  if (logo) logo.addEventListener('change', async () => {
    const f = logo.files && logo.files[0]; if (!f) return;
    const msg = document.getElementById('anu-msg');
    msg.textContent = 'Subiendo logo…';
    try {
      await Img.subirLogoAnuncio(a.id, f);
      const nv = (a.imagen_v || 0) + 1;
      const { error } = await ST.supabaseClient.from('anuncios').update({ imagen_v: nv, updated_at: new Date().toISOString() }).eq('id', a.id);
      if (error) throw error;
      a.imagen_v = nv;
      reabrir(a);
      document.getElementById('anu-msg').textContent = 'Logo guardado.';
      refrescarFila(a);
    } catch (err) { msg.textContent = 'No se pudo: ' + errorTxt(err); }
  });
  const sinLogo = document.getElementById('anu-sin-logo');
  if (sinLogo) sinLogo.addEventListener('click', async () => {
    const msg = document.getElementById('anu-msg');
    const { error } = await ST.supabaseClient.from('anuncios').update({ imagen_v: null, updated_at: new Date().toISOString() }).eq('id', a.id);
    if (error) { msg.textContent = 'No se pudo: ' + errorTxt(error); return; }
    ST.supabaseClient.storage.from('anuncios').remove([`${a.id}-240.webp`]).then(() => {}, () => {});
    a.imagen_v = null;
    refrescarFila(a);
    reabrir(a);
    document.getElementById('anu-msg').textContent = 'Logo quitado.';
  });
  form.querySelector('#anu-titulo').focus();
}

function refrescarFila(a) {
  const i = avisos.findIndex(x => x.id === a.id);
  if (i >= 0) avisos[i] = { ...avisos[i], ...a };
}

async function guardar(base) {
  const d = leerForm(base);
  const msg = document.getElementById('anu-msg');
  if (d.titulo.length < 3) { msg.textContent = 'El título tiene que tener al menos 3 letras.'; return; }
  if (!RE_DESTINO.test(d.destino)) { msg.textContent = 'El destino tiene que empezar con / (página del sitio) o con https://'; return; }
  if (d.duracion_s !== null && !(d.duracion_s >= 3 && d.duracion_s <= 30)) { msg.textContent = 'Los segundos en pantalla van de 3 a 30 (o dejalo vacío para 8 s).'; return; }
  if (d.desde && d.hasta && d.hasta < d.desde) { msg.textContent = 'La fecha "hasta" es anterior a "desde".'; return; }
  if (d.tipo !== 'propio' && !d.anunciante) { msg.textContent = 'Poné quién lo publica: en los avisos de instituciones y pagos tiene que figurar.'; return; }
  const fila = { ...d }; delete fila.id; delete fila.imagen_v; delete fila.banner_pc_v; delete fila.banner_cel_v;
  fila.updated_at = new Date().toISOString();
  msg.textContent = 'Guardando…';
  const q = base.id
    ? ST.supabaseClient.from('anuncios').update(fila).eq('id', base.id).select().single()
    : ST.supabaseClient.from('anuncios').insert(fila).select().single();
  const { data, error } = await q;
  if (error) { msg.textContent = 'No se pudo guardar: ' + errorTxt(error); return; }
  ST.showToast(base.id ? 'Aviso actualizado' : (d.formato === 'banner' ? 'Aviso creado. Ahora subile los videos.' : 'Aviso creado. Si querés, subile el logo.'));
  await cargarAnuncios();
  if (!base.id && data) abrirForm(data);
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
