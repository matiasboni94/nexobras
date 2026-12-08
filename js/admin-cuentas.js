// =========================================================
// admin-cuentas.js — (01/12) Admin: verificación de perfiles y planes
// =========================================================
// Migración 054. Dos páginas del panel:
//  · "Verificaciones": pedidos con código (WhatsApp) o "que me llamen".
//    Verificar o rechazar, con el teléfono que quedó confirmado.
//  · "Cuentas y planes": resumen, interruptores (exigir verificación, límites
//    activos, días de prueba, número de WhatsApp), cupos por plan y buscador
//    de cuentas para verificar a mano, dar un plan o una prueba.
// Se carga solo al abrir esas páginas (import dinámico desde admin.js).
// =========================================================
import * as ST from './state.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const fecha = (iso) => iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const PLANES = [['free', 'Gratis'], ['prueba', 'Prueba'], ['pro', 'Pro'], ['comercio_plus', 'Comercio Plus'], ['fundador', 'Fundador']];
const NOMBRE_PLAN = Object.fromEntries(PLANES);
const PERFIL = { particular: 'Particular', profesional: 'Profesional', oficio: 'Oficio', comercio: 'Comercio' };

function falta054(error) {
  return /admin_verificaciones|admin_planes|admin_buscar_cuentas|function|schema cache|does not exist/i.test(error?.message || '');
}
function errorHtml(error) {
  return `<p class="qr-error">${falta054(error) ? 'Falta correr la migración 054 (verificación y planes) en Supabase.' : esc(error.message)}</p>`;
}

// ---------------------------------------------------------------------------
// Verificaciones
// ---------------------------------------------------------------------------
let filtroVer = 'pendiente';

export async function cargarVerificaciones() {
  const root = document.getElementById('admin-verif-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClickVer);
  }
  root.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const [{ data, error }, cfg] = await Promise.all([
    ST.supabaseClient.rpc('admin_verificaciones', { p_estado: filtroVer }),
    ST.supabaseClient.rpc('admin_planes')
  ]);
  if (error) { root.innerHTML = errorHtml(error); return; }
  const wa = cfg.data?.config?.verificacion_whatsapp || '';
  const filas = data || [];
  const filtros = [['pendiente', 'Pendientes'], ['aprobada', 'Aprobadas'], ['rechazada', 'Rechazadas'], ['vencida', 'Vencidas']]
    .map(([k, t]) => `<button type="button" class="adm-cu-chip" data-vf="${k}" aria-pressed="${filtroVer === k}">${t}</button>`).join('');
  root.innerHTML = `
    <p class="admin-dash-note">Cuando alguien toca "Verificar por WhatsApp", le aparece un código (ej. NX-7K3PA) para mandar al número de NEXOBRA${wa ? ` (<b>+${esc(wa)}</b>)` : ''}. Si el mensaje con ese código te llegó, tocá <b>Verificar</b> y dejá anotado el número desde el que llegó: ese celular ya no puede verificar otra cuenta ni repetir la prueba. Los que eligieron "que me llamen" dejaron un teléfono: llamalos antes de verificar.</p>
    ${wa ? '' : '<p class="trb-aviso">Todavía no cargaste el número de WhatsApp de NEXOBRA (en "Cuentas y planes"). Mientras tanto, la gente solo puede pedir que la llamen.</p>'}
    <div class="adm-cu-filtros" role="group" aria-label="Filtrar pedidos">${filtros}</div>
    ${filas.length ? filas.map(itemVer).join('') : `<p class="qr-vacio">No hay pedidos ${filtroVer === 'pendiente' ? 'pendientes' : 'en esta lista'}.</p>`}`;
}

function itemVer(v) {
  const tel = v.telefono || v.telefono_perfil || '';
  const pend = v.estado === 'pendiente';
  return `<div class="adm-cu-item" data-vid="${esc(v.id)}" data-uid="${esc(v.user_id)}" data-metodo="${esc(v.metodo)}">
    <h4>${esc(v.nombre || 'Sin nombre')} <span class="adm-cu-tag">${esc(PERFIL[v.perfil] || v.rol || '')}</span></h4>
    <p>${esc(v.email || '')}${v.localidad ? ' · ' + esc(v.localidad) : ''}${v.telefono_perfil ? ' · Tel. del perfil: ' + esc(v.telefono_perfil) : ''}</p>
    <p>${v.metodo === 'whatsapp' ? 'Por WhatsApp, código' : v.metodo === 'documento' ? 'Con documentos (foto con el código escrito y constancia de CUIT), código' : 'Pidió que lo llamen' + (v.telefono ? ' al <b>' + esc(v.telefono) + '</b>' : '') + ' · referencia'} <span class="ver-codigo">${esc(v.codigo)}</span>
    ${v.metodo === 'documento' && pend ? ' <button type="button" class="adm-cu-btn" data-va="archivos">Ver archivos</button>' : ''}</p>
    ${v.metodo === 'documento' && pend ? '<p class="admin-dash-note">Mirá que el código y la fecha de la foto coincidan y que el CUIT y la razón social de la constancia sean los de la ficha. Los archivos se borran al verificar o rechazar.</p><div class="adm-ver-archivos"></div>' : ''}
    <p>Pedido el ${esc(fecha(v.creado_at))}${pend ? ' · vence el ' + esc(fecha(v.vence_at)) : ''}${v.nota ? ' · Nota: ' + esc(v.nota) : ''}</p>
    ${pend ? `<div class="adm-cu-acciones">
      <label>Teléfono confirmado<input type="tel" data-campo="tel" maxlength="30" value="${esc(tel)}" placeholder="Desde el que llegó el mensaje"></label>
      <label>Nota (opcional)<input type="text" data-campo="nota" maxlength="300" placeholder="Ej: llamé y confirmó"></label>
      <button type="button" class="adm-cu-btn prim" data-va="verificar">Verificar</button>
      <button type="button" class="adm-cu-btn peligro" data-va="rechazar">Rechazar</button>
    </div>` : ''}
  </div>`;
}

async function onClickVer(e) {
  const f = e.target.closest('[data-vf]');
  if (f) { filtroVer = f.dataset.vf; cargarVerificaciones(); return; }
  const b = e.target.closest('[data-va]');
  if (!b) return;
  const item = b.closest('.adm-cu-item');
  if (b.dataset.va === 'archivos') { await verArchivos(item); return; }
  const tel = item.querySelector('[data-campo="tel"]')?.value.trim() || null;
  const nota = item.querySelector('[data-campo="nota"]')?.value.trim() || null;
  b.disabled = true;
  let error;
  if (b.dataset.va === 'verificar') {
    ({ error } = await ST.supabaseClient.rpc('admin_verificar', {
      p_user: item.dataset.uid, p_metodo: item.dataset.metodo === 'whatsapp' ? 'whatsapp' : 'admin', p_telefono: tel, p_nota: nota
    }));
  } else {
    if (!nota && !confirm('¿Rechazar sin nota? La persona ve la nota en su perfil, sirve para que sepa qué pasó.')) { b.disabled = false; return; }
    ({ error } = await ST.supabaseClient.rpc('admin_rechazar_verificacion', { p_id: Number(item.dataset.vid), p_nota: nota }));
  }
  if (error) { b.disabled = false; ST.showToast('No se pudo: ' + error.message); return; }
  if (item.dataset.metodo === 'documento') await borrarArchivos(Number(item.dataset.vid)); // (02/12) no se guardan
  ST.showToast(b.dataset.va === 'verificar' ? 'Perfil verificado.' : 'Pedido rechazado.');
  item.remove();
}

// ---------------------------------------------------------------------------
// (08/12) Cambios de tipo de cuenta (migración 071): la persona lo pide desde Mi perfil
// y acá se aprueba o se rechaza. Al aprobar "Comercio", la cuenta pasa a proveedor.
// ---------------------------------------------------------------------------
const TIPO = { particular: 'Usuario', oficio: 'Oficio', profesional: 'Profesional o técnico', materiales: 'Comercio', tecnico: 'Técnico (viejo)', servicios: 'Servicios (viejo)' };
let filtroTipos = 'pendiente';

export async function cargarCambiosTipo() {
  const root = document.getElementById('admin-tipos-root');
  if (!root) return;
  if (!root.dataset.listo) { root.dataset.listo = '1'; root.addEventListener('click', onClickTipos); }
  root.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const { data, error } = await ST.supabaseClient.rpc('admin_perfil_cambios', { p_estado: filtroTipos });
  if (error) {
    root.innerHTML = /admin_perfil_cambios|function|schema cache/i.test(error.message || '') ? '<p class="qr-error">Falta correr la migración 071 (cambio de tipo de cuenta) en Supabase.</p>' : `<p class="qr-error">${esc(error.message)}</p>`;
    return;
  }
  const filas = data || [];
  const filtros = [['pendiente', 'Pendientes'], ['aprobado', 'Aprobados'], ['rechazado', 'Rechazados']]
    .map(([k, t]) => `<button type="button" class="adm-cu-chip" data-tf="${k}" aria-pressed="${filtroTipos === k}">${t}</button>`).join('');
  root.innerHTML = `
    <p class="admin-dash-note">Cada cuenta ve NEXOBRA según su tipo y no lo puede cambiar sola: lo pide desde Mi perfil. Revisá que tenga sentido (por ejemplo, que quien pasa a Profesional cargue su matrícula, o que quien pasa a Comercio tenga un negocio) antes de aprobar. Al aprobar "Comercio", la cuenta pasa a proveedor para que cargue su ficha.</p>
    <div class="adm-cu-filtros" role="group" aria-label="Filtrar pedidos de cambio">${filtros}</div>
    ${filas.length ? filas.map(itemTipo).join('') : `<p class="qr-vacio">No hay pedidos ${filtroTipos === 'pendiente' ? 'pendientes' : 'en esta lista'}.</p>`}`;
}

function itemTipo(c) {
  const pend = c.estado === 'pendiente';
  return `<div class="adm-cu-item" data-tid="${esc(c.id)}">
    <h4>${esc(c.nombre || 'Sin nombre')} <span class="adm-cu-tag">${esc(TIPO[c.de] || c.de || 'sin tipo')} → ${esc(TIPO[c.a] || c.a)}</span></h4>
    <p>${esc(c.email || '')}${c.localidad ? ' · ' + esc(c.localidad) : ''}${c.rubro ? ' · ' + esc(c.rubro) : ''}${c.matricula ? ' · Matrícula: ' + esc(c.matricula) : ''}</p>
    <p>${c.motivo ? 'Motivo: ' + esc(c.motivo) : 'Sin motivo'} · Pedido el ${esc(fecha(c.created_at))}${c.revisado_at ? ' · Resuelto el ' + esc(fecha(c.revisado_at)) : ''}${c.nota_admin ? ' · Nota: ' + esc(c.nota_admin) : ''}</p>
    ${pend ? `<div class="adm-cu-acciones">
      <label>Nota (la ve la persona)<input type="text" data-campo="nota" maxlength="300" placeholder="Ej: cargá tu matrícula y volvé a pedirlo"></label>
      <button type="button" class="adm-cu-btn prim" data-ta="aprobar">Aprobar</button>
      <button type="button" class="adm-cu-btn peligro" data-ta="rechazar">Rechazar</button>
    </div>` : ''}
  </div>`;
}

async function onClickTipos(e) {
  const f = e.target.closest('[data-tf]');
  if (f) { filtroTipos = f.dataset.tf; cargarCambiosTipo(); return; }
  const b = e.target.closest('[data-ta]');
  if (!b) return;
  const item = b.closest('.adm-cu-item');
  const nota = item.querySelector('[data-campo="nota"]')?.value.trim() || null;
  const aprobar = b.dataset.ta === 'aprobar';
  if (!aprobar && !nota && !confirm('¿Rechazar sin nota? La persona ve la nota en su perfil.')) return;
  b.disabled = true;
  const { error } = await ST.supabaseClient.rpc('admin_resolver_cambio', { p_id: Number(item.dataset.tid), p_aprobar: aprobar, p_nota: nota });
  if (error) { b.disabled = false; ST.showToast('No se pudo: ' + error.message); return; }
  ST.showToast(aprobar ? 'Cambio aprobado.' : 'Pedido rechazado.');
  item.remove();
}

// (02/12) S02: archivos de la verificación con documentos (bucket privado; links que vencen en 10 minutos)
async function verArchivos(item) {
  const caja = item.querySelector('.adm-ver-archivos');
  const { data: rutas, error } = await ST.supabaseClient.rpc('admin_verificacion_archivos', { p_id: Number(item.dataset.vid) });
  if (error) { ST.showToast('No se pudo: ' + error.message); return; }
  if (!rutas || !rutas.length) { if (caja) caja.innerHTML = '<p class="admin-dash-note">Todavía no subió los archivos.</p>'; return; }
  const { data: firmadas, error: e2 } = await ST.supabaseClient.storage.from('verificaciones').createSignedUrls(rutas, 600);
  if (e2) { ST.showToast('No se pudo abrir: ' + e2.message); return; }
  if (caja) caja.innerHTML = (firmadas || []).map(f => {
    const pdf = /\.pdf$/i.test(f.path || '');
    const nombre = /constancia/.test(f.path || '') ? 'Constancia de CUIT' : 'Foto con el código';
    return pdf || !f.signedUrl ? `<a class="adm-cu-btn" href="${esc(f.signedUrl || '#')}" target="_blank" rel="noopener">${nombre} (PDF)</a>`
      : `<a href="${esc(f.signedUrl)}" target="_blank" rel="noopener" title="${nombre}"><img src="${esc(f.signedUrl)}" alt="${nombre}" loading="lazy"></a>`;
  }).join('');
}
async function borrarArchivos(id) {
  try {
    const { data: rutas } = await ST.supabaseClient.rpc('admin_verificacion_archivos', { p_id: id });
    if (rutas && rutas.length) await ST.supabaseClient.storage.from('verificaciones').remove(rutas);
    await ST.supabaseClient.rpc('admin_verificacion_archivos_borrados', { p_id: id });
  } catch (err) { console.warn('[NEXOBRA] borrar archivos de verificación', err); }
}

// ---------------------------------------------------------------------------
// Cuentas y planes
// ---------------------------------------------------------------------------
let ultimaBusqueda = '';

export async function cargarCuentasYPlanes() {
  const root = document.getElementById('admin-planes-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClickPlanes);
    root.addEventListener('change', onChangePlanes);
    root.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'adm-cu-buscar') buscarCuentas(); });
  }
  root.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const { data, error } = await ST.supabaseClient.rpc('admin_planes');
  if (error) { root.innerHTML = errorHtml(error); return; }
  const c = data.config || {};
  const r = data.resumen || {};
  const porPlan = Object.entries(r.por_plan || {}).map(([k, n]) => `${esc(NOMBRE_PLAN[k] || k)}: ${esc(n)}`).join(' · ') || 'ninguno';
  root.innerHTML = `
    <div class="adm-cu-kpis">
      <div><b>${esc(r.cuentas ?? 0)}</b><span>Cuentas</span></div>
      <div><b>${esc(r.verificadas ?? 0)}</b><span>Verificadas</span></div>
      <div><b>${esc(r.pendientes ?? 0)}</b><span>Por verificar</span></div>
      <div><b>${esc(r.en_prueba ?? 0)}</b><span>En prueba</span></div>
      <div><b>${porPlan}</b><span>Con plan</span></div>
    </div>
    <h3>Reglas</h3>
    <div class="adm-cu-config">
      <label class="fila"><input type="checkbox" data-cfg="verificacion_exigida" ${c.verificacion_exigida !== false ? 'checked' : ''}>
        <span><b>Exigir perfil verificado</b> para reseñas, publicar y ofertar en Pedí presupuesto, y para que la foto propia se vea en público. Los proveedores aprobados, los matriculados validados y el admin cuentan como verificados.</span></label>
      <label class="fila"><input type="checkbox" data-cfg="limites_activos" ${c.limites_activos === true ? 'checked' : ''}>
        <span><b>Límites activos.</b> Apagado (como arranca): nada se bloquea y solo se cuenta el uso. Prendido: rigen los cupos de abajo y, al pasarse del cupo gratis, arranca la prueba (una por celular verificado).</span></label>
      <div class="adm-cu-acciones">
        <label>Días de la prueba completa<input type="number" min="1" max="365" data-cfg="prueba_dias" value="${esc(c.prueba_dias ?? 30)}"></label>
        <label>WhatsApp de NEXOBRA (con código de país, solo números)<input type="text" inputmode="numeric" maxlength="15" data-cfg="verificacion_whatsapp" value="${esc(c.verificacion_whatsapp || '')}" placeholder="Ej: 5493755123456"></label>
      </div>
      <p class="admin-dash-note"><b>Pedí presupuesto:</b> la oferta de cada prestador tiene que estar entre el piso y el techo, en % de la referencia de NEXOBRA (que solo ve el prestador). Sirve para frenar ofertas de $ 1 o un cero de más.</p>
      <div class="adm-cu-acciones">
        <label>Piso (% de la referencia)<input type="number" min="1" max="100" data-cfg="trabajos_piso_pct" value="${esc(c.trabajos_piso_pct ?? 40)}"></label>
        <label>Techo (% de la referencia)<input type="number" min="100" max="2000" data-cfg="trabajos_techo_pct" value="${esc(c.trabajos_techo_pct ?? 400)}"></label>
        <label>Mínimo para "otro trabajo" ($, sin referencia)<input type="number" min="100" max="10000000" step="100" data-cfg="trabajos_piso_sin_ref" value="${esc(c.trabajos_piso_sin_ref ?? 5000)}"></label>
      </div>
    </div>
    <h3>Pedí presupuesto: cuánto se oferta</h3>
    <p class="admin-dash-note">Por tipo de trabajo, cuánto ofertan los prestadores respecto de la referencia de las APU (mediana, mínimo y máximo) y cuánto la oferta que eligió el vecino. Si la mediana se aleja mucho de 0 %, la receta o las APU de ese trabajo están para revisar.</p>
    <div id="adm-trb-est"><p class="qr-cargando">Cargando…</p></div>
    <h3>Cupos por plan</h3>
    <p class="admin-dash-note">Vacío = sin límite. "Por mes" se renueva el 1° de cada mes (hora de Argentina). Las funciones marcadas "todavía no existe" quedan preparadas para cuando estén en el sitio.</p>
    <div class="table-view-container admin-table-wrap"><table class="materials-table adm-cu-cupos">
      <thead><tr><th>Función</th>${PLANES.map(([, t]) => `<th>${t}</th>`).join('')}<th>Uso este mes</th></tr></thead>
      <tbody>${(data.funciones || []).map(f => `<tr>
        <td>${esc(f.nombre)}<br><small>${f.tipo === 'total' ? 'en total' : 'por mes'}${f.disponible ? '' : ' · todavía no existe'}</small></td>
        ${PLANES.map(([k, t]) => `<td><input type="number" min="0" inputmode="numeric" aria-label="${esc(f.nombre)}, ${t}" data-cupo="${esc(f.funcion)}" data-plan="${k}" placeholder="∞" value="${f.cupos?.[k] ?? ''}"></td>`).join('')}
        <td>${f.tipo === 'total' ? '–' : `${esc(f.uso_mes)} (${esc(f.usuarios_mes)} pers.)`}</td></tr>`).join('')}</tbody>
    </table></div>
    <h3 style="margin-top:1.5rem;">Cuentas</h3>
    <form id="adm-cu-buscar" class="adm-cu-acciones" role="search">
      <label>Nombre, mail, teléfono o apodo<input type="search" id="adm-cu-texto" value="${esc(ultimaBusqueda)}" placeholder="Vacío = las últimas registradas"></label>
      <button type="submit" class="adm-cu-btn prim">Buscar</button>
    </form>
    <div id="adm-cu-lista" style="margin-top:12px;"></div>`;
  buscarCuentas();
  cargarEstadisticaTrabajos();
}

// (07/12) Estadística de Pedí presupuesto (migración 064)
async function cargarEstadisticaTrabajos() {
  const box = document.getElementById('adm-trb-est');
  if (!box) return;
  const { data, error } = await ST.supabaseClient.rpc('admin_trabajos_estadistica');
  if (error) { box.innerHTML = /admin_trabajos_estadistica|function/i.test(error.message || '') ? '<p class="admin-dash-note">Falta correr la migración 064.</p>' : errorHtml(error); return; }
  const pc = (v) => v == null ? '–' : `${Number(v) > 0 ? '+' : ''}${String(v).replace('.', ',')} %`;
  box.innerHTML = (data || []).length ? `<div class="table-view-container admin-table-wrap"><table class="materials-table">
    <thead><tr><th>Trabajo</th><th>Pedidos</th><th>Ofertas</th><th>Mediana</th><th>Mín.</th><th>Máx.</th><th>Elegidas (mediana)</th><th>Concretados</th><th>Monto concretado</th><th>Días (promedio)</th><th>★ prestadores</th><th>★ vecinos</th></tr></thead>
    <tbody>${data.map(r => `<tr><td>${esc(r.tipo)}</td><td>${esc(r.pedidos)}</td><td>${esc(r.ofertas)}</td><td>${pc(r.pct_mediana)}</td><td>${pc(r.pct_min)}</td><td>${pc(r.pct_max)}</td><td>${pc(r.elegidas_pct_mediana)}</td>
      <td>${esc(r.concretados ?? 0)}</td><td>${r.monto_concretado != null ? '$ ' + Math.round(r.monto_concretado).toLocaleString('es-AR') : '–'}</td><td>${r.dias_promedio != null ? String(r.dias_promedio).replace('.', ',') : '–'}</td>
      <td>${r.rating_prestadores != null ? String(r.rating_prestadores).replace('.', ',') : '–'}</td><td>${r.rating_vecinos != null ? String(r.rating_vecinos).replace('.', ',') : '–'}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="admin-dash-note">Concretados: pedidos que terminaron con el prestador elegido por NEXOBRA. Días: de elegir a terminado. ★ prestadores: lo que pusieron los vecinos; ★ vecinos: lo que pusieron los prestadores.</p>` : '<p class="admin-dash-note">Todavía no hay pedidos.</p>';
}

async function guardarConfig(clave, valor, el) {
  const { error } = await ST.supabaseClient.rpc('admin_planes_config', { p_clave: clave, p_valor: valor });
  if (error) { ST.showToast('No se pudo guardar: ' + error.message); cargarCuentasYPlanes(); return; }
  ST.showToast('Guardado.');
  if (el) el.blur?.();
}

async function onChangePlanes(e) {
  const el = e.target;
  if (el.dataset.cfg) {
    const k = el.dataset.cfg;
    if (k === 'verificacion_exigida' || k === 'limites_activos') {
      if (k === 'limites_activos' && el.checked && !confirm('Con los límites activos, los que superen el cupo gratis van a ver el aviso de límite (o arranca su prueba). ¿Activar?')) { el.checked = false; return; }
      if (k === 'verificacion_exigida' && !el.checked && !confirm('Sin exigir verificación, cualquier cuenta puede dejar reseñas y ofertar. ¿Apagar?')) { el.checked = true; return; }
      guardarConfig(k, el.checked, el);
    } else if (k === 'prueba_dias' || k === 'trabajos_piso_pct' || k === 'trabajos_techo_pct' || k === 'trabajos_piso_sin_ref') guardarConfig(k, Number(el.value), el);
    else guardarConfig(k, el.value.replace(/\D/g, ''), el);
    return;
  }
  if (el.dataset.cupo) {
    const v = el.value.trim();
    const cupo = v === '' ? null : Math.max(0, parseInt(v, 10) || 0);
    const { error } = await ST.supabaseClient.rpc('admin_planes_cupo', { p_funcion: el.dataset.cupo, p_plan: el.dataset.plan, p_cupo: cupo });
    if (error) { ST.showToast('No se pudo guardar el cupo: ' + error.message); return; }
    ST.showToast('Cupo guardado.');
  }
}

async function buscarCuentas() {
  const lista = document.getElementById('adm-cu-lista');
  if (!lista) return;
  ultimaBusqueda = document.getElementById('adm-cu-texto')?.value.trim() || '';
  lista.innerHTML = '<p class="qr-cargando">Buscando…</p>';
  const { data, error } = await ST.supabaseClient.rpc('admin_buscar_cuentas', { p_texto: ultimaBusqueda || null });
  if (error) { lista.innerHTML = errorHtml(error); return; }
  lista.innerHTML = (data || []).length ? data.map(itemCuenta).join('') : '<p class="qr-vacio">No encontré cuentas con eso.</p>';
}

function itemCuenta(u) {
  const plan = u.plan || 'free';
  const hoy = new Date();
  const prueba = u.prueba_hasta ? (new Date(u.prueba_hasta) > hoy ? `en prueba hasta el ${fecha(u.prueba_hasta)}` : `prueba usada (terminó el ${fecha(u.prueba_hasta)})`) : 'sin prueba';
  return `<details class="adm-cu-item" data-uid="${esc(u.user_id)}">
    <summary><h4>${esc(u.nombre || 'Sin nombre')}
      <span class="adm-cu-tag">${esc(PERFIL[u.perfil] || u.rol || '')}</span>
      ${u.verificado ? `<span class="adm-cu-tag ok">✔ Verificado${u.verificado_metodo ? ' (' + esc(u.verificado_metodo === 'whatsapp' ? 'WhatsApp' : 'admin') + ')' : ''}</span>` : '<span class="adm-cu-tag">Sin verificar</span>'}
      <span class="adm-cu-tag">${esc(NOMBRE_PLAN[plan] || plan)}</span></h4>
    <p>${esc(u.email || '')}${u.localidad ? ' · ' + esc(u.localidad) : ''}${u.telefono ? ' · ' + esc(u.telefono) : ''} · registrada el ${esc(fecha(u.creado_at))}</p>
    <p>Plan guardado: ${esc(NOMBRE_PLAN[u.plan_guardado] || u.plan_guardado)}${u.plan_hasta ? ' hasta el ' + esc(fecha(u.plan_hasta)) : ''} · ${esc(prueba)} · <span class="adm-cu-abrir">Gestionar</span></p></summary>
    <div class="adm-cu-acciones">
      ${u.verificado
        ? '<button type="button" class="adm-cu-btn peligro" data-ca="quitar-ver">Quitar verificación</button>'
        : `<label>Teléfono confirmado<input type="tel" data-campo="tel" maxlength="30" value="${esc(u.telefono || '')}"></label>
           <button type="button" class="adm-cu-btn prim" data-ca="verificar">Verificar a mano</button>`}
    </div>
    <div class="adm-cu-acciones">
      <label>Plan<select data-campo="plan">${PLANES.filter(([k]) => k !== 'prueba').map(([k, t]) => `<option value="${k}"${u.plan_guardado === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Hasta (vacío = sin fecha)<input type="date" data-campo="hasta" value="${u.plan_hasta ? esc(u.plan_hasta.slice(0, 10)) : ''}"></label>
      <label>Nota<input type="text" data-campo="nota" maxlength="300" placeholder="Ej: fundador, corralón X"></label>
      <button type="button" class="adm-cu-btn" data-ca="plan">Guardar plan</button>
    </div>
    <div class="adm-cu-acciones">
      <label>Prueba (días)<input type="number" min="1" max="365" data-campo="dias" value="30"></label>
      <button type="button" class="adm-cu-btn" data-ca="prueba">Dar prueba</button>
      ${u.prueba_hasta && new Date(u.prueba_hasta) > hoy ? '<button type="button" class="adm-cu-btn" data-ca="prueba-fin">Terminar prueba</button>' : ''}
      ${u.prueba_hasta ? '<button type="button" class="adm-cu-btn" data-ca="prueba-borrar" title="La puede volver a arrancar sola">Borrar prueba</button>' : ''}
    </div>
  </details>`;
}

async function onClickPlanes(e) {
  const b = e.target.closest('[data-ca]');
  if (!b) return;
  const item = b.closest('.adm-cu-item');
  const uid = item.dataset.uid;
  const val = (c) => item.querySelector(`[data-campo="${c}"]`)?.value.trim() || null;
  let rpc, args;
  switch (b.dataset.ca) {
    case 'verificar': rpc = 'admin_verificar'; args = { p_user: uid, p_metodo: 'admin', p_telefono: val('tel'), p_nota: 'Verificado a mano desde Cuentas y planes' }; break;
    case 'quitar-ver':
      if (!confirm('¿Quitarle la verificación? Va a tener que verificarse de nuevo para reseñas y pedidos.')) return;
      rpc = 'admin_quitar_verificacion'; args = { p_user: uid, p_nota: null }; break;
    case 'plan': {
      const hasta = val('hasta');
      rpc = 'admin_dar_plan'; args = { p_user: uid, p_plan: val('plan') || 'free', p_hasta: hasta ? new Date(hasta + 'T23:59:59-03:00').toISOString() : null, p_nota: val('nota') };
      break;
    }
    case 'prueba': rpc = 'admin_dar_prueba'; args = { p_user: uid, p_dias: Math.min(365, Math.max(1, parseInt(val('dias'), 10) || 30)) }; break;
    case 'prueba-fin': rpc = 'admin_dar_prueba'; args = { p_user: uid, p_dias: 0 }; break;
    case 'prueba-borrar': rpc = 'admin_dar_prueba'; args = { p_user: uid, p_dias: -1 }; break;
    default: return;
  }
  b.disabled = true;
  const { error } = await ST.supabaseClient.rpc(rpc, args);
  b.disabled = false;
  if (error) { ST.showToast('No se pudo: ' + error.message); return; }
  ST.showToast('Listo.');
  buscarCuentas();
}

// ---------------------------------------------------------------------------
// (01/12) Aportes de precios de la comunidad (migración 055)
// ---------------------------------------------------------------------------
let filtroAp = 'pendiente';
const PAGO_AP = { contado: 'contado', transferencia: 'transferencia', tarjeta: 'tarjeta', otro: 'otro' };
const pct = (a, b) => (a > 0 && b > 0) ? Math.round(a / b * 100) + ' %' : '–';

export async function cargarAportesAdmin() {
  const root = document.getElementById('admin-aportes-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClickAp);
    root.addEventListener('change', onChangeAp);
  }
  root.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const [res, lista] = await Promise.all([
    ST.supabaseClient.rpc('admin_aportes_resumen'),
    ST.supabaseClient.rpc('admin_aportes', { p_estado: filtroAp })
  ]);
  if (res.error || lista.error) {
    const e = res.error || lista.error;
    root.innerHTML = `<p class="qr-error">${/admin_aportes|function|schema cache|does not exist/i.test(e.message || '') ? 'Falta correr la migración 055 (aportes de precios) en Supabase.' : esc(e.message)}</p>`;
    return;
  }
  const r = res.data || {};
  const c = r.config || {};
  const filas = lista.data || [];
  const urls = {};
  const conFoto = filas.filter(f => f.foto_path).map(f => f.foto_path);
  if (conFoto.length) {
    try {
      const { data: firmadas } = await ST.supabaseClient.storage.from('aportes').createSignedUrls(conFoto, 600);
      if (Array.isArray(firmadas)) firmadas.forEach(x => { if (x && x.signedUrl) urls[x.path] = x.signedUrl; });
    } catch (err) { /* sin fotos: se revisa igual */ }
  }
  const filtros = [['pendiente', 'En revisión'], ['objetado', 'Objetados por el comercio'], ['publicado', 'Publicados'], ['rechazado', 'Rechazados']]
    .map(([k, t]) => `<button type="button" class="adm-cu-chip" data-af="${k}" aria-pressed="${filtroAp === k}">${t}</button>`).join('');
  root.innerHTML = `
    <div class="adm-cu-kpis">
      <div><b>${esc(r.pendientes ?? 0)}</b><span>Para revisar</span></div>
      <div><b>${esc(r.publicados_30 ?? 0)}</b><span>Publicados (30 días)</span></div>
      <div><b>${esc(r.personas_30 ?? 0)}</b><span>Personas que aportaron</span></div>
      <div><b>${esc(r.lecturas_hoy ?? 0)}</b><span>Fotos leídas con IA hoy</span></div>
      <div><b>${esc(r.con_foto ?? 0)}</b><span>Fotos guardadas</span></div>
    </div>
    <details class="adm-cu-reglas"><summary>Reglas de publicación</summary>
      <p class="admin-dash-note">Se publica solo si está entre el mínimo y el máximo de la referencia (mediana de precios de comercios de 120 días y aportes vigentes; si no hay, el precio del catálogo). Lo demás, lo de quien tuvo 2 rechazos en 60 días y lo reportado por 2 personas viene acá.</p>
      <div class="adm-cu-acciones">
        <label>Mínimo (× referencia)<input type="number" step="0.05" min="0.1" max="10" data-apcfg="aportes_rango_min" value="${esc(c.aportes_rango_min ?? 0.6)}"></label>
        <label>Máximo (× referencia)<input type="number" step="0.05" min="0.1" max="10" data-apcfg="aportes_rango_max" value="${esc(c.aportes_rango_max ?? 1.6)}"></label>
        <label>Precios por persona por día<input type="number" min="0" max="365" data-apcfg="aportes_tope_dia" value="${esc(c.aportes_tope_dia ?? 20)}"></label>
        <label>Días que se muestra un precio<input type="number" min="1" max="365" data-apcfg="aportes_vigencia_dias" value="${esc(c.aportes_vigencia_dias ?? 45)}"></label>
        <label>Premio: 30 días de Pro cada (0 = no)<input type="number" min="0" max="365" data-apcfg="aportes_premio_cada" value="${esc(c.aportes_premio_cada ?? 10)}"></label>
        <label>Fotos con IA por persona por día<input type="number" min="0" max="365" data-apcfg="aportes_lecturas_dia" value="${esc(c.aportes_lecturas_dia ?? 15)}"></label>
      </div>
      <p class="admin-dash-note">Las fotos se borran al aprobar o rechazar. Las de aportes que se publicaron solos quedan hasta que las limpies: <button type="button" class="adm-cu-btn" data-ap-limpiar="1">Borrar fotos de más de 30 días</button></p>
    </details>
    <div class="adm-cu-filtros" role="group" aria-label="Filtrar aportes">${filtros}</div>
    ${filas.length ? filas.map(f => itemAporte(f, urls)).join('') : '<p class="qr-vacio">No hay aportes en esta lista.</p>'}`;
}

function itemAporte(a, urls) {
  const m = (window.NEXOBRA_DATA || []).find(x => x.id === a.material_id);
  const unidad = (m?.unidadVenta || '').toLowerCase();
  const revisar = a.estado === 'pendiente' || a.estado === 'objetado';
  return `<div class="adm-cu-item adm-ap-item" data-apid="${esc(a.id)}">
    ${a.foto_path && urls[a.foto_path] ? `<a href="${esc(urls[a.foto_path])}" target="_blank" rel="noopener" class="adm-ap-foto"><img src="${esc(urls[a.foto_path])}" alt="Foto del aporte" loading="lazy"></a>` : ''}
    <div>
      <h4>${esc(m?.denominacion || a.material_id)} <small>${esc(a.material_id)}</small></h4>
      <p><b>${ST.formatMoney(Number(a.precio))}</b>${unidad ? ' / ' + esc(unidad) : ''} · ${esc(a.comercio || '')}${a.localidad ? ' · ' + esc(a.localidad) : ''} · ${esc(fecha(a.fecha))} · ${esc(PAGO_AP[a.forma_pago] || a.forma_pago)}</p>
      <p>Referencia al cargar: ${a.referencia ? ST.formatMoney(Number(a.referencia)) + ` (${esc(a.referencia_fuente === 'catalogo' ? 'catálogo' : 'mercado')}) → ${pct(Number(a.precio), Number(a.referencia))}` : 'sin referencia'} · Mercado hoy: ${a.mercado_hoy ? ST.formatMoney(Number(a.mercado_hoy)) + ' → ' + pct(Number(a.precio), Number(a.mercado_hoy)) : '–'}</p>
      ${a.renglon_texto ? `<p>Leído en la foto: <b>${esc(a.renglon_texto)}</b></p>` : ''}
      <p>${a.motivo ? '<b>' + esc(a.motivo) + '</b> · ' : ''}${a.nota_comercio ? 'Comercio: ' + esc(a.nota_comercio) + ' · ' : ''}${a.reportes ? esc(a.reportes) + ' reportes · ' : ''}Aportó ${esc(a.persona || 'alguien')} (${esc(a.aportes_publicados)} publicados, ${esc(a.aportes_rechazados)} rechazados)${a.confirmado ? ' · <span class="adm-cu-tag ok">confirmado</span>' : ''}</p>
      ${a.nota_admin ? `<p>Nota: ${esc(a.nota_admin)}</p>` : ''}
      <div class="adm-cu-acciones">
        <label>Nota (la ve quien aportó si se rechaza)<input type="text" data-campo="nota" maxlength="300" placeholder="Ej: era precio por m², no por bolsa"></label>
        ${a.estado !== 'publicado' ? '<button type="button" class="adm-cu-btn prim" data-apa="1">Publicar</button>' : ''}
        ${a.estado !== 'rechazado' ? '<button type="button" class="adm-cu-btn peligro" data-apa="0">Rechazar</button>' : ''}
      </div>
    </div>
  </div>`;
}

async function onClickAp(e) {
  const f = e.target.closest('[data-af]');
  if (f) { filtroAp = f.dataset.af; cargarAportesAdmin(); return; }
  if (e.target.closest('[data-ap-limpiar]')) {
    if (!confirm('¿Borrar las fotos de aportes de más de 30 días? No se puede deshacer.')) return;
    const { data, error } = await ST.supabaseClient.rpc('admin_aportes_fotos_viejas', { p_dias: 30 });
    if (error) { ST.showToast('No se pudo: ' + error.message); return; }
    const rutas = (data || []).filter(Boolean);
    if (rutas.length) await ST.supabaseClient.storage.from('aportes').remove(rutas);
    ST.showToast(rutas.length ? `Se borraron ${rutas.length} fotos.` : 'No había fotos viejas.');
    cargarAportesAdmin();
    return;
  }
  const b = e.target.closest('[data-apa]');
  if (!b) return;
  const item = b.closest('[data-apid]');
  const nota = item.querySelector('[data-campo="nota"]')?.value.trim() || null;
  b.disabled = true;
  const { data, error } = await ST.supabaseClient.rpc('admin_aporte_resolver', { p_id: Number(item.dataset.apid), p_aprobar: b.dataset.apa === '1', p_nota: nota });
  if (error) { b.disabled = false; ST.showToast('No se pudo: ' + error.message); return; }
  if (data?.foto_path) ST.supabaseClient.storage.from('aportes').remove([data.foto_path]).catch(() => {});
  ST.showToast(b.dataset.apa === '1' ? 'Publicado.' : 'Rechazado.');
  item.remove();
}

async function onChangeAp(e) {
  const el = e.target;
  if (!el.dataset.apcfg) return;
  const { error } = await ST.supabaseClient.rpc('admin_aportes_config', { p_clave: el.dataset.apcfg, p_valor: Number(el.value) });
  if (error) { ST.showToast('No se pudo guardar: ' + error.message); return; }
  ST.showToast('Guardado.');
}
