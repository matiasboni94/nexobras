// =========================================================
// admin-fichas.js — (21/12) Admin › Fichas de proveedores (migración 087)
// =========================================================
// Todas las fichas (comercios, oficios, profesionales), tengan dueño o no:
// buscar y filtrar, ver la página pública, editar (abre el editor de
// Proveedores), ocultar o mostrar, asignar o quitar el dueño y eliminar.
// Se carga solo al abrir la página (import dinámico desde admin.js).
// =========================================================
import * as ST from './state.js';
import * as Admin from './admin.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const fecha = (iso) => iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const POR_PAGINA = 30;
const n = (x, uno, varios) => `${x} ${Number(x) === 1 ? uno : varios}`;
const GRUPOS = [['todos', 'Todos los rubros'], ['materiales', 'Comercios'], ['oficios', 'Oficios'], ['profesionales', 'Profesionales']];
const ESTADOS = [['todas', 'Todas'], ['aprobadas', 'Aprobadas'], ['pendientes', 'Pendientes'], ['rechazadas', 'Rechazadas'], ['ocultas', 'Ocultas'], ['sin_dueno', 'Sin dueño']];
const ESTADO_TXT = { approved: 'Aprobada', pending: 'Pendiente', rejected: 'Rechazada' };
const GRUPO_TXT = { materiales: 'Comercio', oficios: 'Oficio', profesionales: 'Profesional' };

const S = { texto: '', grupo: 'todos', estado: 'todas', filas: [], total: 0, abierta: null, cargando: false, confirmar: '' };

function falta087(error) { return /admin_ficha|function|schema cache|does not exist/i.test(error?.message || ''); }
function errTxt(error) { return falta087(error) ? 'Falta correr la migración 087 (gestión de fichas) en Supabase.' : (error?.message || 'No se pudo completar.'); }

export async function cargarFichas() {
  const root = document.getElementById('admin-fichas-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClick);
    root.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('[data-fi-buscar]')) buscar(); });
    root.addEventListener('change', (e) => { if (e.target.matches('[data-fi-grupo]')) { S.grupo = e.target.value; buscar(); } });
    root.innerHTML = `
      <p class="admin-dash-note">Todas las fichas del sitio, tengan dueño o no (por ejemplo, las que armaste vos para probar). Tocá <b>Gestionar</b> para ocultarla, cambiarle el dueño o eliminarla. Para editar datos, precios o fotos, <b>Editar</b> abre el editor de Proveedores.</p>
      <form class="adm-us-barra" data-fi-buscar role="search">
        <input type="search" id="adm-fi-q" placeholder="Nombre de la ficha, dueño, email o localidad" aria-label="Buscar fichas" autocomplete="off">
        <select data-fi-grupo aria-label="Rubro">${GRUPOS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
        <button type="submit" class="adm-cu-btn prim">Buscar</button>
      </form>
      <div class="adm-cu-filtros" role="group" aria-label="Estado de la ficha">${ESTADOS.map(([k, t]) => `<button type="button" class="adm-cu-chip" data-fi-estado="${k}" aria-pressed="${S.estado === k}">${t}</button>`).join('')}</div>
      <div id="adm-fi-lista" aria-live="polite"></div>`;
  }
  await buscar();
}

async function buscar(mas = false) {
  const q = document.getElementById('adm-fi-q');
  S.texto = q ? q.value.trim() : S.texto;
  const lista = document.getElementById('adm-fi-lista');
  if (!lista || S.cargando) return;
  S.cargando = true;
  if (!mas) lista.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const { data, error } = await ST.supabaseClient.rpc('admin_fichas', {
    p_texto: S.texto || null, p_grupo: S.grupo, p_estado: S.estado, p_limite: POR_PAGINA, p_desde: mas ? S.filas.length : 0
  });
  S.cargando = false;
  if (error) { lista.innerHTML = `<p class="qr-error">${esc(errTxt(error))}</p>`; return; }
  S.filas = mas ? S.filas.concat(data || []) : (data || []);
  S.total = Number((data && data[0] && data[0].total) || (mas ? S.total : 0));
  pintar();
}

function pintar() {
  const lista = document.getElementById('adm-fi-lista');
  if (!lista) return;
  if (!S.filas.length) { lista.innerHTML = '<p class="qr-vacio">No hay fichas con esos filtros.</p>'; return; }
  lista.innerHTML = `<p class="adm-us-cuenta">${S.total} ${S.total === 1 ? 'ficha' : 'fichas'}${S.total > S.filas.length ? ` · mostrando ${S.filas.length}` : ''}</p>`
    + S.filas.map(itemHtml).join('')
    + (S.total > S.filas.length ? '<button type="button" class="adm-cu-btn" data-fi="mas">Ver más</button>' : '');
}

function itemHtml(f) {
  const abierta = S.abierta === f.id;
  const sellos = [
    !f.visible ? '<span class="adm-us-sello bloq">Oculta</span>' : '',
    f.estado === 'pending' ? '<span class="adm-us-sello restr">Pendiente</span>' : '',
    f.estado === 'rejected' ? '<span class="adm-us-sello bloq">Rechazada</span>' : '',
    !f.dueno_id ? '<span class="adm-us-sello restr">Sin dueño</span>' : ''
  ].join('');
  return `<article class="adm-cu-item adm-us-item${f.visible ? '' : ' es-bloq'}" data-fid="${esc(f.id)}">
    <h4>${esc(f.nombre)} <span class="adm-cu-tag">${GRUPO_TXT[f.grupo] || 'Comercio'}</span> ${sellos}</h4>
    <p>${esc(f.categoria || 'Sin rubro')} · ${ESTADO_TXT[f.estado] || esc(f.estado)} · ${f.sucursales} ${f.sucursales === 1 ? 'sucursal' : 'sucursales'}${f.localidades ? ` (${esc(f.localidades)})` : ''}</p>
    <p>Dueño: ${f.dueno_id ? `${esc(f.dueno_nombre || 'sin nombre')}${f.dueno_email ? ` · ${esc(f.dueno_email)}` : ''}` : 'ninguno (armada por NEXOBRA)'}</p>
    <p>${n(f.precios, 'precio', 'precios')} · ${n(f.resenas, 'reseña', 'reseñas')} · ${n(f.consultas_30d, 'consulta', 'consultas')} en 30 días · creada el ${fecha(f.creada_at)}</p>
    <div class="adm-cu-acciones">
      <button type="button" class="adm-cu-btn${abierta ? '' : ' prim'}" data-fi="abrir" aria-expanded="${abierta}">${abierta ? 'Cerrar' : 'Gestionar'}</button>
      <button type="button" class="adm-cu-btn" data-fi="editar">Editar datos y precios</button>
      ${f.slug ? `<a class="adm-cu-btn" href="/proveedor/${encodeURIComponent(f.slug)}" target="_blank" rel="noopener">Ver página pública</a>` : ''}
    </div>
    ${abierta ? gestionHtml(f) : ''}
  </article>`;
}

function gestionHtml(f) {
  return `<div class="adm-us-gestion">
    <div class="adm-us-bloque">
      <h5>${f.visible ? 'Ocultar la ficha' : 'La ficha está oculta'}</h5>
      <p class="adm-us-ayuda">${f.visible ? 'Deja de aparecer en el mapa, el directorio, las búsquedas y su página pública. No se borra nada.' : 'No aparece en ningún lado. Al mostrarla vuelve tal como estaba.'}</p>
      <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn${f.visible ? '' : ' prim'}" data-fi="${f.visible ? 'ocultar' : 'mostrar'}">${f.visible ? 'Ocultar' : 'Mostrar de nuevo'}</button></div>
    </div>
    <form class="adm-us-bloque" data-fi-form="dueno">
      <h5>Dueño de la ficha</h5>
      <p class="adm-us-ayuda">${f.dueno_id ? `Hoy la administra ${esc(f.dueno_nombre || f.dueno_email || 'una cuenta')}. ` : ''}Para dársela a alguien, escribí el email con el que se registró en NEXOBRA: pasa a verla en "Mi proveedor".</p>
      <label>Email de la cuenta<input type="email" name="email" autocomplete="off" placeholder="nombre@ejemplo.com"></label>
      <div class="adm-cu-acciones">
        <button type="button" class="adm-cu-btn prim" data-fi="asignar">${f.dueno_id ? 'Pasar a esta cuenta' : 'Asignar dueño'}</button>
        ${f.dueno_id ? '<button type="button" class="adm-cu-btn" data-fi="quitar">Quitar el dueño</button>' : ''}
      </div>
    </form>
    <form class="adm-us-bloque adm-us-borrar" data-fi-form="borrar">
      <h5>Eliminar la ficha</h5>
      <p class="adm-us-ayuda">Se borran la ficha, sus sucursales, precios, fotos, anuncios, reseñas, consultas y ofertas en pedidos. <b>No se puede deshacer.</b> La cuenta del dueño (si tiene) no se toca. Los precios que informó la comunidad para este comercio quedan, con el nombre escrito.</p>
      <label>Para confirmar escribí el nombre: <b>${esc(f.nombre)}</b><input name="confirmacion" autocomplete="off"></label>
      <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn peligro" data-fi="eliminar">Eliminar definitivamente</button></div>
    </form>
  </div>`;
}

const filaDe = (id) => S.filas.find(f => f.id === id);

async function onClick(e) {
  const chip = e.target.closest('[data-fi-estado]');
  if (chip) { S.estado = chip.dataset.fiEstado; document.querySelectorAll('#admin-fichas-root [data-fi-estado]').forEach(b => b.setAttribute('aria-pressed', String(b === chip))); buscar(); return; }
  const b = e.target.closest('[data-fi]');
  if (!b) return;
  const acc = b.dataset.fi;
  if (acc === 'mas') { buscar(true); return; }
  const item = b.closest('[data-fid]');
  const id = item && item.dataset.fid;
  const f = id && filaDe(id);
  if (!f) return;
  if (acc === 'abrir') { S.abierta = S.abierta === id ? null : id; repintar(id); return; }
  if (acc === 'editar') { Admin.goToAdminPage('proveedores'); setTimeout(() => Admin.openAdminProviderEditor(id), 400); return; }
  if (acc === 'ocultar' || acc === 'mostrar') {
    await llamar(b, 'admin_ficha_visible', { p_id: id, p_visible: acc === 'mostrar' }, acc === 'mostrar' ? 'La ficha se ve de nuevo.' : 'Ficha oculta.', id);
  } else if (acc === 'asignar') {
    const email = item.querySelector('[data-fi-form="dueno"] [name="email"]').value.trim();
    if (!email) { ST.showToast('Escribí el email de la cuenta.'); return; }
    await llamar(b, 'admin_transfer_provider_ownership', { p_provider_id: id, p_email: email }, `Listo: ahora la administra ${email}.`, id);
  } else if (acc === 'quitar') {
    await llamar(b, 'admin_ficha_quitar_dueno', { p_id: id }, 'La ficha quedó sin dueño.', id);
  } else if (acc === 'eliminar') {
    const conf = item.querySelector('[data-fi-form="borrar"] [name="confirmacion"]').value.trim();
    if (!conf) { ST.showToast('Escribí el nombre de la ficha para confirmar.'); return; }
    const r = await llamar(b, 'admin_ficha_eliminar', { p_id: id, p_confirmacion: conf }, null, null);
    if (r) {
      ST.showToast(`Ficha "${r.nombre || f.nombre}" eliminada${r.precios ? ` (con ${r.precios} precios)` : ''}.`);
      S.filas = S.filas.filter(x => x.id !== id); S.total = Math.max(0, S.total - 1); S.abierta = null; pintar();
    }
  }
}

async function llamar(boton, fn, args, okMsg, refrescarId) {
  const txt = boton.textContent;
  boton.disabled = true; boton.textContent = 'Guardando…';
  const { data, error } = await ST.supabaseClient.rpc(fn, args);
  boton.disabled = false; boton.textContent = txt;
  if (error) { ST.showToast(errTxt(error)); return null; }
  if (okMsg) ST.showToast(okMsg);
  if (refrescarId) {
    const { data: d } = await ST.supabaseClient.rpc('admin_fichas', { p_texto: null, p_grupo: 'todos', p_estado: 'todas', p_limite: 1, p_desde: 0, p_id: refrescarId });
    const nueva = (d || [])[0];
    if (nueva) { const i = S.filas.findIndex(x => x.id === refrescarId); if (i >= 0) S.filas[i] = nueva; }
    repintar(refrescarId);
  }
  return data || true;
}

function repintar(id) {
  const el = document.querySelector(`#adm-fi-lista [data-fid="${CSS.escape(id)}"]`);
  const f = filaDe(id);
  if (el && f) el.outerHTML = itemHtml(f);
}
