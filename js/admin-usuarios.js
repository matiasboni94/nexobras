// =========================================================
// admin-usuarios.js — (21/12) Admin › Usuarios y cuentas (migración 086)
// =========================================================
// Todas las cuentas (vecinos, oficios, profesionales, comercios) en un lugar:
// buscar y filtrar, editar datos, restringir acciones, bloquear o desbloquear,
// nota interna, historial y eliminar. Todo pasa por funciones SECURITY DEFINER
// que controlan is_admin() y dejan registro en auditoria_eventos.
// Se carga solo al abrir la página (import dinámico desde admin.js).
// =========================================================
import * as ST from './state.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const fecha = (iso) => iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const POR_PAGINA = 30;

const TIPOS = [['todos', 'Todos los tipos'], ['vecino', 'Vecinos'], ['oficio', 'Oficios'], ['profesional', 'Profesionales'], ['comercio', 'Comercios'], ['admin', 'Administradores']];
const ESTADOS = [['todas', 'Todas'], ['activas', 'Activas'], ['restringidas', 'Restringidas'], ['bloqueadas', 'Bloqueadas'], ['sin_verificar', 'Sin verificar'], ['con_ficha', 'Con ficha']];
const PERFILES = [['particular', 'Vecino / particular'], ['oficio', 'Oficio'], ['servicios', 'Servicios (viejo)'], ['profesional', 'Profesional'], ['tecnico', 'Técnico'], ['materiales', 'Comercio de materiales']];
const ACCIONES = [
  ['resenar', 'Dejar reseñas'],
  ['aportar', 'Informar precios (aportes)'],
  ['pedir', 'Publicar pedidos de presupuesto'],
  ['ofertar', 'Ofertar en pedidos'],
  ['precios', 'Cargar precios en su ficha'],
  ['publicar', 'Publicar sobrantes, anuncios y fotos']
];
const NOMBRE_ACCION = Object.fromEntries(ACCIONES);

const S = { texto: '', tipo: 'todos', estado: 'todas', filas: [], total: 0, abierta: null, confirmar: '', cargando: false };

function tipoDe(c) {
  if (c.rol === 'admin') return 'Admin';
  if (c.perfil === 'materiales' || (c.rol === 'provider' && !c.perfil)) return 'Comercio';
  if (c.perfil === 'oficio' || c.perfil === 'servicios') return 'Oficio';
  if (c.perfil === 'profesional' || c.perfil === 'tecnico') return 'Profesional';
  return 'Vecino';
}
function restriccionVigente(c) {
  return (c.restricciones || []).length > 0 && (!c.restringido_hasta || new Date(c.restringido_hasta) > new Date());
}
function falta086(error) {
  return /admin_cuentas|admin_cuenta_|function|schema cache|does not exist/i.test(error?.message || '');
}
function errTxt(error) {
  return falta086(error) ? 'Falta correr la migración 086 (gestión de cuentas) en Supabase.' : (error?.message || 'No se pudo completar.');
}

export async function cargarUsuarios() {
  const root = document.getElementById('admin-usuarios-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClick);
    root.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.matches('[data-us-buscar]')) buscar(); });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-us-tipo]')) { S.tipo = e.target.value; buscar(); }
    });
    root.innerHTML = `
      <p class="admin-dash-note">Todas las cuentas del sitio. Tocá <b>Gestionar</b> para editar los datos, restringir acciones puntuales, bloquear, dejar una nota interna o eliminar. Cada cambio queda en el historial de la cuenta.</p>
      <form class="adm-us-barra" data-us-buscar role="search">
        <input type="search" id="adm-us-q" placeholder="Nombre, apodo, email, teléfono, localidad o comercio" aria-label="Buscar cuentas" autocomplete="off">
        <select data-us-tipo aria-label="Tipo de cuenta">${TIPOS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
        <button type="submit" class="adm-cu-btn prim">Buscar</button>
      </form>
      <div class="adm-cu-filtros" role="group" aria-label="Estado de la cuenta">${ESTADOS.map(([k, t]) => `<button type="button" class="adm-cu-chip" data-us-estado="${k}" aria-pressed="${S.estado === k}">${t}</button>`).join('')}</div>
      <div id="adm-us-lista" aria-live="polite"></div>`;
  }
  await buscar();
}

async function buscar(mas = false) {
  const q = document.getElementById('adm-us-q');
  S.texto = q ? q.value.trim() : S.texto;
  const lista = document.getElementById('adm-us-lista');
  if (!lista || S.cargando) return;
  S.cargando = true;
  if (!mas) lista.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const { data, error } = await ST.supabaseClient.rpc('admin_cuentas', {
    p_texto: S.texto || null, p_tipo: S.tipo, p_estado: S.estado, p_limite: POR_PAGINA, p_desde: mas ? S.filas.length : 0
  });
  S.cargando = false;
  if (error) { lista.innerHTML = `<p class="qr-error">${esc(errTxt(error))}</p>`; return; }
  S.filas = mas ? S.filas.concat(data || []) : (data || []);
  S.total = Number((data && data[0] && data[0].total) || (mas ? S.total : 0));
  pintarLista();
}

function pintarLista() {
  const lista = document.getElementById('adm-us-lista');
  if (!lista) return;
  if (!S.filas.length) { lista.innerHTML = '<p class="qr-vacio">No hay cuentas con esos filtros.</p>'; return; }
  lista.innerHTML = `<p class="adm-us-cuenta">${S.total} ${S.total === 1 ? 'cuenta' : 'cuentas'}${S.total > S.filas.length ? ` · mostrando ${S.filas.length}` : ''}</p>`
    + S.filas.map(itemHtml).join('')
    + (S.total > S.filas.length ? '<button type="button" class="adm-cu-btn" data-us="mas">Ver más</button>' : '');
}

function itemHtml(c) {
  const bloq = !!c.bloqueado_at, restr = restriccionVigente(c);
  const fichas = Array.isArray(c.fichas) ? c.fichas : [];
  const act = c.actividad || {};
  const sellos = [
    bloq ? '<span class="adm-us-sello bloq">Bloqueada</span>' : '',
    !bloq && restr ? '<span class="adm-us-sello restr">Restringida</span>' : '',
    c.verificado ? '<span class="adm-us-sello ok">Verificada</span>' : ''
  ].join('');
  const abierta = S.abierta === c.user_id;
  return `<article class="adm-cu-item adm-us-item${bloq ? ' es-bloq' : ''}" data-uid="${esc(c.user_id)}">
    <h4>${esc(c.nombre || 'Sin nombre')}${c.apodo ? ` <small>(${esc(c.apodo)})</small>` : ''} <span class="adm-cu-tag">${tipoDe(c)}</span> ${sellos}</h4>
    <p>${[c.email, c.telefono, c.localidad].filter(Boolean).map(esc).join(' · ') || 'Sin datos de contacto'}</p>
    <p>Creada el ${fecha(c.creado_at)}${c.ultimo_ingreso ? ` · último ingreso ${fecha(c.ultimo_ingreso)}` : ' · nunca ingresó'} · plan ${esc(c.plan || 'free')}</p>
    ${fichas.length ? `<p>Fichas: ${fichas.map(f => `${esc(f.nombre)}${f.activa ? '' : ' <em>(oculta)</em>'}`).join(', ')}</p>` : ''}
    <p>Actividad: ${Number(act.resenas || 0)} reseñas · ${Number(act.pedidos || 0)} pedidos · ${Number(act.presupuestos || 0)} presupuestos</p>
    ${bloq ? `<p class="adm-us-motivo">Bloqueada el ${fecha(c.bloqueado_at)}${c.bloqueado_motivo ? `: ${esc(c.bloqueado_motivo)}` : ''}</p>` : ''}
    ${restr ? `<p class="adm-us-motivo">No puede: ${(c.restricciones || []).map(a => esc(NOMBRE_ACCION[a] || a).toLowerCase()).join(', ')}${c.restringido_hasta ? ` (hasta el ${fecha(c.restringido_hasta)})` : ''}${c.restriccion_motivo ? `. Motivo: ${esc(c.restriccion_motivo)}` : ''}</p>` : ''}
    ${c.nota_admin ? `<p class="adm-us-nota">Nota: ${esc(c.nota_admin)}</p>` : ''}
    <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn${abierta ? '' : ' prim'}" data-us="abrir" aria-expanded="${abierta}">${abierta ? 'Cerrar' : 'Gestionar'}</button></div>
    ${abierta ? gestionHtml(c) : ''}
  </article>`;
}

function opciones(lista, actual) {
  return lista.map(([k, t]) => `<option value="${k}"${k === actual ? ' selected' : ''}>${t}</option>`).join('');
}

function gestionHtml(c) {
  const esAdmin = c.rol === 'admin';
  const yo = ST.authState.user && ST.authState.user.id === c.user_id;
  const bloq = !!c.bloqueado_at;
  const restr = restriccionVigente(c) ? (c.restricciones || []) : [];
  const hasta = c.restringido_hasta ? String(c.restringido_hasta).slice(0, 10) : '';
  const conf = S.confirmar;
  const campo = (n, l, v, extra = '') => `<label>${l}<input name="${n}" value="${esc(v)}" ${extra}></label>`;
  return `<div class="adm-us-gestion">
    <form class="adm-us-bloque" data-us-form="datos">
      <h5>Datos de la cuenta</h5>
      <div class="adm-us-grid">
        ${campo('full_name', 'Nombre y apellido', c.nombre, 'maxlength="120"')}
        ${campo('public_nickname', 'Apodo público', c.apodo, 'maxlength="40"')}
        ${campo('phone', 'Teléfono', c.telefono, 'maxlength="40" inputmode="tel"')}
        ${campo('locality', 'Localidad', c.localidad, 'maxlength="120"')}
        <label>Tipo de cuenta<select name="perfil"><option value="">(sin elegir)</option>${opciones(PERFILES, c.perfil)}</select></label>
        ${esAdmin ? '<label>Rol<input value="Administrador" disabled></label>' : `<label>Rol<select name="role">${opciones([['user', 'Usuario'], ['provider', 'Comercio / prestador']], c.rol)}</select></label>`}
        ${campo('rubro_habitual', 'Rubro habitual', c.rubro_habitual, 'maxlength="80"')}
        ${campo('matricula', 'Matrícula', c.matricula, 'maxlength="60"')}
        <label>Estado de la matrícula<select name="matricula_estado">${opciones([['sin_validar', 'Sin validar'], ['validada', 'Validada'], ['rechazada', 'Rechazada']], c.matricula_estado || 'sin_validar')}</select></label>
        <label>Calculadora profesional<select name="acceso_pro">${opciones([['ninguno', 'No'], ['solicitado', 'Pedida'], ['aprobado', 'Aprobada'], ['revocado', 'Revocada']], c.acceso_pro || 'ninguno')}</select></label>
      </div>
      <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn prim" data-us="guardar">Guardar datos</button></div>
    </form>

    ${esAdmin || yo ? '<p class="adm-us-aviso">Las cuentas de administrador no se restringen, bloquean ni eliminan desde el panel.</p>' : `
    <form class="adm-us-bloque" data-us-form="restr">
      <h5>Restringir acciones</h5>
      <p class="adm-us-ayuda">Puede seguir entrando y mirando; solo no puede hacer lo que marques. Si ponés fecha, se levanta sola ese día.</p>
      <div class="adm-us-checks">${ACCIONES.map(([k, t]) => `<label><input type="checkbox" name="acc" value="${k}"${restr.includes(k) ? ' checked' : ''}> ${t}</label>`).join('')}</div>
      <div class="adm-us-grid">
        <label>Hasta (opcional)<input type="date" name="hasta" value="${esc(hasta)}"></label>
        <label>Motivo (lo ve la persona)<input name="motivo" maxlength="300" value="${esc(c.restriccion_motivo || '')}"></label>
      </div>
      <label class="adm-us-check"><input type="checkbox" name="avisar" checked> Avisarle en su cuenta</label>
      <div class="adm-cu-acciones">
        <button type="button" class="adm-cu-btn prim" data-us="restringir">Aplicar restricciones</button>
        ${restr.length ? '<button type="button" class="adm-cu-btn" data-us="quitar-restr">Quitar todas</button>' : ''}
      </div>
    </form>

    <form class="adm-us-bloque" data-us-form="bloq">
      <h5>${bloq ? 'Cuenta bloqueada' : 'Bloquear la cuenta'}</h5>
      ${bloq
        ? `<p class="adm-us-ayuda">No puede entrar${(c.fichas || []).length ? ' y sus fichas están ocultas' : ''}. Al desbloquear vuelve a entrar y se muestran de nuevo las fichas que se ocultaron con el bloqueo.</p>
           <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn prim" data-us="desbloquear">Desbloquear</button></div>`
        : `<p class="adm-us-ayuda">No va a poder entrar, se cierran sus sesiones abiertas y no puede publicar nada. Se puede revertir.</p>
           <label>Motivo (queda en el historial)<input name="motivo" maxlength="300"></label>
           ${(c.fichas || []).length ? '<label class="adm-us-check"><input type="checkbox" name="ocultar" checked> Ocultar también sus fichas mientras esté bloqueada</label>' : ''}
           <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn peligro" data-us="bloquear">${conf === 'bloquear:' + c.user_id ? 'Tocá de nuevo para confirmar el bloqueo' : 'Bloquear'}</button></div>`}
    </form>`}

    <form class="adm-us-bloque" data-us-form="nota">
      <h5>Nota interna</h5>
      <p class="adm-us-ayuda">Solo la ves vos (por ejemplo: "avisado por WhatsApp el 21/12").</p>
      <textarea name="nota" rows="2" maxlength="1000">${esc(c.nota_admin || '')}</textarea>
      <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn" data-us="nota">Guardar nota</button></div>
    </form>

    <div class="adm-us-bloque">
      <h5>Historial</h5>
      <div data-us-hist><button type="button" class="adm-cu-btn" data-us="historial">Ver qué se cambió en esta cuenta</button></div>
    </div>

    ${esAdmin || yo ? '' : `
    <form class="adm-us-bloque adm-us-borrar" data-us-form="borrar">
      <h5>Eliminar la cuenta</h5>
      <p class="adm-us-ayuda">Se borra el usuario, su perfil, sus presupuestos, pedidos, avisos y reseñas. <b>No se puede deshacer.</b> Si solo querés frenarla, mejor bloqueala.</p>
      ${(c.fichas || []).length ? `<div class="adm-us-checks">
        <label><input type="radio" name="fichas" value="dejar" checked> Dejar sus fichas sin dueño (otro las puede reclamar)</label>
        <label><input type="radio" name="fichas" value="borrar"> Borrar también sus fichas, sucursales y precios</label></div>` : ''}
      <label>Para confirmar escribí ${c.email ? `el email: <b>${esc(c.email)}</b>` : '<b>ELIMINAR</b>'}<input name="confirmacion" autocomplete="off"></label>
      <div class="adm-cu-acciones"><button type="button" class="adm-cu-btn peligro" data-us="eliminar">Eliminar definitivamente</button></div>
    </form>`}
  </div>`;
}

function filaDe(uid) { return S.filas.find(f => f.user_id === uid); }

async function onClick(e) {
  const chip = e.target.closest('[data-us-estado]');
  if (chip) { S.estado = chip.dataset.usEstado; document.querySelectorAll('#admin-usuarios-root [data-us-estado]').forEach(b => b.setAttribute('aria-pressed', String(b === chip))); buscar(); return; }
  const b = e.target.closest('[data-us]');
  if (!b) return;
  const acc = b.dataset.us;
  if (acc === 'mas') { buscar(true); return; }
  const item = b.closest('[data-uid]');
  const uid = item && item.dataset.uid;
  const c = uid && filaDe(uid);
  if (!c) return;
  if (acc === 'abrir') { S.abierta = S.abierta === uid ? null : uid; S.confirmar = ''; repintar(uid); return; }
  const form = (n) => item.querySelector(`[data-us-form="${n}"]`);
  if (acc === 'guardar') {
    const f = new FormData(form('datos'));
    const datos = {};
    ['full_name', 'public_nickname', 'phone', 'locality', 'perfil', 'role', 'rubro_habitual', 'matricula', 'matricula_estado', 'acceso_pro']
      .forEach(k => { if (f.has(k)) datos[k] = String(f.get(k) || '').trim(); });
    if (!datos.role) delete datos.role;
    await llamar(b, 'admin_cuenta_editar', { p_user: uid, p_datos: datos }, 'Datos guardados.');
  } else if (acc === 'restringir' || acc === 'quitar-restr') {
    const fe = form('restr');
    const acciones = acc === 'quitar-restr' ? [] : [...fe.querySelectorAll('input[name="acc"]:checked')].map(x => x.value);
    if (acc === 'restringir' && !acciones.length) { ST.showToast('Marcá al menos una acción, o usá "Quitar todas".'); return; }
    const hasta = fe.querySelector('[name="hasta"]').value;
    await llamar(b, 'admin_cuenta_restringir', {
      p_user: uid, p_acciones: acciones,
      p_hasta: hasta ? new Date(hasta + 'T23:59:00').toISOString() : null,
      p_motivo: fe.querySelector('[name="motivo"]').value.trim() || null,
      p_avisar: fe.querySelector('[name="avisar"]').checked
    }, acciones.length ? 'Restricciones aplicadas.' : 'Se quitaron las restricciones.');
  } else if (acc === 'bloquear') {
    if (S.confirmar !== 'bloquear:' + uid) { S.confirmar = 'bloquear:' + uid; b.textContent = 'Tocá de nuevo para confirmar el bloqueo'; return; }
    S.confirmar = '';
    const fb = form('bloq');
    const ocultar = fb.querySelector('[name="ocultar"]');
    const r = await llamar(b, 'admin_cuenta_bloquear', {
      p_user: uid, p_bloquear: true, p_motivo: fb.querySelector('[name="motivo"]').value.trim() || null,
      p_ocultar_fichas: ocultar ? ocultar.checked : true
    }, null);
    if (r) avisoBloqueo(r, true);
  } else if (acc === 'desbloquear') {
    const r = await llamar(b, 'admin_cuenta_bloquear', { p_user: uid, p_bloquear: false, p_motivo: null, p_ocultar_fichas: true }, null);
    if (r) avisoBloqueo(r, false);
  } else if (acc === 'nota') {
    await llamar(b, 'admin_cuenta_nota', { p_user: uid, p_nota: form('nota').querySelector('[name="nota"]').value }, 'Nota guardada.');
  } else if (acc === 'historial') {
    const box = item.querySelector('[data-us-hist]');
    box.innerHTML = '<p class="qr-cargando">Cargando…</p>';
    const { data, error } = await ST.supabaseClient.rpc('admin_cuenta_historial', { p_user: uid });
    if (error) { box.innerHTML = `<p class="qr-error">${esc(errTxt(error))}</p>`; return; }
    box.innerHTML = (data || []).length
      ? `<ul class="adm-us-hist">${data.map(h => `<li><b>${fecha(h.at)}</b> · ${esc(nombreAccion(h.accion))}${resumenCambios(h)}</li>`).join('')}</ul>`
      : '<p class="qr-vacio">Todavía no hay cambios registrados.</p>';
  } else if (acc === 'eliminar') {
    const fd = form('borrar');
    const conf = fd.querySelector('[name="confirmacion"]').value.trim();
    if (!conf) { ST.showToast('Escribí la confirmación para eliminar.'); return; }
    const borrarFichas = (fd.querySelector('input[name="fichas"]:checked') || {}).value === 'borrar';
    const r = await llamar(b, 'admin_cuenta_eliminar', { p_user: uid, p_confirmacion: conf, p_borrar_fichas: borrarFichas }, null, false);
    if (r) {
      ST.showToast(`Cuenta eliminada${r.fichas ? (r.fichas_borradas ? ` con ${r.fichas} ficha(s)` : `; ${r.fichas} ficha(s) quedaron sin dueño`) : ''}.`);
      S.filas = S.filas.filter(f => f.user_id !== uid); S.total = Math.max(0, S.total - 1); S.abierta = null; pintarLista();
    }
  }
}

function avisoBloqueo(r, bloqueo) {
  let msg = bloqueo ? 'Cuenta bloqueada.' : 'Cuenta desbloqueada.';
  if (bloqueo && r.fichas_ocultas) msg += ` Se ocultaron ${r.fichas_ocultas} ficha(s).`;
  if (r.login === 'sin_permiso' || r.login === 'sin_banned_until') msg += ' Ojo: no se pudo cortar el ingreso desde la base; igual no puede publicar nada.';
  ST.showToast(msg);
}

const NOMBRES_HIST = {
  ADMIN_EDITAR: 'Datos editados', ADMIN_RESTRINGIR: 'Restricciones', ADMIN_BLOQUEAR: 'Bloqueada', ADMIN_DESBLOQUEAR: 'Desbloqueada',
  ADMIN_ELIMINAR: 'Eliminada', PLAN: 'Plan', PRUEBA: 'Prueba', UPDATE: 'Cambio de datos', INSERT: 'Alta', VERIFICAR: 'Verificación'
};
function nombreAccion(a) { return NOMBRES_HIST[a] || a; }
function resumenCambios(h) {
  const c = h.cambios || {};
  if (h.accion === 'ADMIN_RESTRINGIR') return `: ${(c.acciones || []).length ? c.acciones.map(a => (NOMBRE_ACCION[a] || a).toLowerCase()).join(', ') : 'sin restricciones'}${c.motivo ? ` (${esc(c.motivo)})` : ''}`;
  if (h.accion === 'ADMIN_BLOQUEAR') return c.motivo ? `: ${esc(c.motivo)}` : '';
  if (h.accion === 'ADMIN_EDITAR' || h.accion === 'UPDATE') {
    const ks = Object.keys(c);
    return ks.length ? `: ${ks.slice(0, 6).map(esc).join(', ')}` : '';
  }
  if (h.accion === 'PLAN') return `: ${esc(c.plan || '')}`;
  return '';
}

/** Llama a la RPC, avisa y vuelve a traer la fila. Devuelve la data (o true) si salió bien. */
async function llamar(boton, fn, args, okMsg, recargar = true) {
  const txt = boton.textContent;
  boton.disabled = true; boton.textContent = 'Guardando…';
  const { data, error } = await ST.supabaseClient.rpc(fn, args);
  boton.disabled = false; boton.textContent = txt;
  if (error) { ST.showToast(errTxt(error)); return null; }
  if (okMsg) ST.showToast(okMsg);
  if (recargar) await refrescarFila(args.p_user);
  return data || true;
}

async function refrescarFila(uid) {
  const { data } = await ST.supabaseClient.rpc('admin_cuentas', { p_texto: null, p_tipo: 'todos', p_estado: 'todas', p_limite: 1, p_desde: 0, p_user: uid });
  const nueva = (data || []).find(f => f.user_id === uid);
  if (nueva) { const i = S.filas.findIndex(f => f.user_id === uid); if (i >= 0) S.filas[i] = nueva; }
  repintar(uid);
}

function repintar(uid) {
  const el = document.querySelector(`#adm-us-lista [data-uid="${CSS.escape(uid)}"]`);
  const c = filaDe(uid);
  if (el && c) el.outerHTML = itemHtml(c);
}
