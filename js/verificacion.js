// =========================================================
// verificacion.js — (01/12) Verificación de perfiles y plan de la cuenta
// =========================================================
// Migración 054 (cuenta_estado, verificaciones, planes_*).
//  · Sin verificar se usa todo lo personal. Lo que llega a otra persona
//    (reseñas, publicar o responder pedidos de presupuesto, foto en público)
//    pide el perfil verificado. La base lo controla igual (triggers); acá
//    solo se avisa antes y se explica qué hacer.
//  · Verificar: mandar un código por WhatsApp al número de NEXOBRA, o dejar
//    un teléfono para que el admin llame. El admin aprueba desde el panel.
//  · Plan: gratis / prueba / pro / comercio plus / fundador. Todavía no se
//    cobra; mientras "limites_activos" esté apagado nada se bloquea y solo se
//    cuenta el uso. En la app de Android no se muestra ningún precio ni compra.
// Sin la 054 corrida, todo queda habilitado como antes.
// =========================================================
import * as ST from './state.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const NOMBRE_PLAN = { free: 'Gratis', prueba: 'Prueba completa', pro: 'Pro', comercio_plus: 'Comercio Plus', fundador: 'Fundador' };
const fecha = (iso) => iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const diasHasta = (iso) => Math.max(0, Math.ceil((new Date(iso) - Date.now()) / 86400000));

let estado = null;        // respuesta de mi_cuenta_estado()
let cargadoPara = null;   // id del usuario de ese estado
let cargando = null;
let ui = { metodo: null, telefono: null, enviando: false, archivos: null, foto: null, constancia: null };

/** Trae el estado de la cuenta (verificación y plan). Devuelve null sin sesión. */
export async function cargarEstado(forzar = false) {
  const uid = ST.authState.user?.id || null;
  if (!uid || !ST.supabaseClient) { estado = null; cargadoPara = null; return null; }
  if (!forzar && estado && cargadoPara === uid) return estado;
  if (cargando && !forzar) return cargando;
  cargando = (async () => {
    const { data, error } = await ST.supabaseClient.rpc('mi_cuenta_estado');
    estado = error ? { sinMigracion: true } : (data || { sinMigracion: true });
    cargadoPara = uid;
    cargando = null;
    ST.authState.cuenta = estado;
    return estado;
  })();
  return cargando;
}
export function olvidarEstado() { estado = null; cargadoPara = null; ST.authState.cuenta = null; }

/** true si puede hacer lo que llega a otros (o si la verificación no se exige / falta la migración). */
export function esVerificado() {
  if (!estado || estado.sinMigracion) return true;
  return !!estado.verificado || estado.verificacion_exigida === false;
}

// ---------------------------------------------------------------------------
// Avisos (diálogo nativo: foco y Escape los maneja el navegador)
// ---------------------------------------------------------------------------
function dialogo(titulo, cuerpoHtml, botones) {
  let d = document.getElementById('ver-dialog');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'ver-dialog';
    d.className = 'ver-dialog';
    d.setAttribute('aria-labelledby', 'ver-dialog-titulo');
    document.body.appendChild(d);
    d.addEventListener('click', (e) => {
      if (e.target === d) { d.close(); return; }
      const b = e.target.closest('[data-verdlg]');
      if (!b) return;
      d.close();
      if (b.dataset.verdlg === 'ir') irAVerificar();
      if (b.dataset.verdlg === 'plan') irAPlan();
    });
  }
  d.innerHTML = `<h2 id="ver-dialog-titulo">${esc(titulo)}</h2>${cuerpoHtml}
    <div class="ver-dialog-botones">${botones.map(([k, t, prim]) => `<button type="button" class="${prim ? 'btn-computo' : 'casa-link'}" data-verdlg="${k}">${esc(t)}</button>`).join('')}</div>`;
  if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  d.querySelector('[data-verdlg]')?.focus();
}

export function avisarVerificar(que = 'esto') {
  dialogo('Verificá tu perfil', `<p>Para ${esc(que)} necesitamos saber que sos una persona real. Así los comercios, los prestadores y los vecinos saben que del otro lado hay alguien en serio.</p>
    <p>Es gratis y lleva un minuto: mandás un código por WhatsApp o dejás tu teléfono y te llamamos.</p>`,
    [['ir', 'Verificar mi perfil', true], ['cerrar', 'Ahora no', false]]);
}

function avisarLimite(r, funcionNombre) {
  const plan = NOMBRE_PLAN[r.plan] || 'tu plan';
  const yaProbo = r.motivo === 'prueba_usada';
  dialogo('Llegaste al límite de este mes', `<p>Con el plan ${esc(plan)} tenés ${esc(r.cupo)} ${r.cupo === 1 ? 'uso' : 'usos'} de <b>${esc(funcionNombre || 'esta función')}</b> ${r.tipo === 'total' ? 'en total' : 'por mes'}, y ya los usaste.</p>
    <p>${yaProbo ? 'Tu prueba completa ya terminó. El cupo gratis se renueva el mes que viene.' : 'El cupo gratis se renueva el mes que viene.'}</p>`,
    [['plan', 'Ver mi plan', true], ['cerrar', 'Entendido', false]]);
}

export function irAVerificar() {
  window.nexoBraApp?.switchView?.('cuenta');
  setTimeout(() => {
    const el = document.getElementById('ver-root');
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.querySelector('button')?.focus({ preventScroll: true }); }
  }, 450);
}
function irAPlan() {
  window.nexoBraApp?.switchView?.('cuenta');
  setTimeout(() => document.getElementById('plan-root')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 450);
}

/** Antes de algo que llega a otros. Devuelve true si puede seguir. */
export async function exigirVerificado(que) {
  if (!ST.authState.user) return true; // el login lo pide cada pantalla
  await cargarEstado();
  if (esVerificado()) return true;
  avisarVerificar(que);
  return false;
}

/** Si el error vino de la base por verificación o por cupo, avisa y devuelve true. */
export function manejarError(error) {
  if (!error) return false;
  const hint = error.hint || '';
  const msg = String(error.message || '');
  if (hint === 'nexobra_verificar' || /verificar tu perfil/i.test(msg)) {
    if (estado && !estado.sinMigracion) estado.verificado = false;
    avisarVerificar('esto');
    return true;
  }
  if (hint === 'nexobra_plan' || /límite de tu plan/i.test(msg)) {
    dialogo('Llegaste al límite de tu plan', `<p>${esc(msg)}</p>`, [['plan', 'Ver mi plan', true], ['cerrar', 'Entendido', false]]);
    return true;
  }
  return false;
}

/** Registra un uso de una función con cupo. Devuelve true si puede seguir. */
export async function usar(funcion) {
  if (!ST.authState.user || !ST.supabaseClient) return true;
  const { data: r, error } = await ST.supabaseClient.rpc('usar_funcion', { p_funcion: funcion, p_registrar: true });
  if (error || !r) return true; // sin la 054: como siempre
  if (r.prueba_iniciada) {
    ST.showToast(`Arrancó tu prueba completa: todo habilitado hasta el ${fecha(r.prueba_hasta)}.`);
    cargarEstado(true);
  }
  if (r.ok) return true;
  await cargarEstado(true);
  const f = (estado?.funciones || []).find(x => x.funcion === funcion);
  if (r.motivo === 'verificar') {
    dialogo('Llegaste al límite gratis', `<p>${f?.cupo_free === 0 ? `<b>${esc(f?.nombre || 'Esta función')}</b> no está incluida en el plan gratis.` : `Ya usaste el cupo gratis de <b>${esc(f?.nombre || 'esta función')}</b>.`}</p>
      <p>Verificá tu perfil y se activa tu <b>prueba completa de ${esc(estado?.prueba_dias || 30)} días</b>, con todo habilitado.</p>`,
      [['ir', 'Verificar mi perfil', true], ['cerrar', 'Ahora no', false]]);
  } else avisarLimite({ ...r, tipo: f?.tipo }, f?.nombre);
  return false;
}

// ---------------------------------------------------------------------------
// Mi perfil: tarjetas "Verificación" y "Tu plan"
// ---------------------------------------------------------------------------
/** Dibuja las dos tarjetas dentro de #ver-root y #plan-root (si existen). */
export async function pintarEnPerfil() {
  const root = document.getElementById('ver-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClick);
    root.addEventListener('input', (e) => { if (e.target.id === 'ver-telefono') ui.telefono = e.target.value; });
  }
  if (!estado || cargadoPara !== ST.authState.user?.id) {
    root.innerHTML = '<p class="trb-muted">Cargando…</p>';
    await cargarEstado();
  }
  if (!estado || estado.sinMigracion) { root.innerHTML = ''; const pr = document.getElementById('plan-root'); if (pr) pr.innerHTML = ''; return; }
  if (estado.pendiente?.metodo === 'documento' && ui.archivos == null) {
    try { const { data, error } = await ST.supabaseClient.rpc('mi_verificacion_archivos'); ui.archivos = error ? 0 : (Number(data) || 0); } catch (err) { ui.archivos = 0; }
  }
  root.innerHTML = htmlVerificacion();
  const pr = document.getElementById('plan-root');
  if (pr) pr.innerHTML = htmlPlan();
}

// (02/12) S02: verificación con documentos (constancia de CUIT y foto con el código escrito a mano)
const TXT_PRIVADO = 'Estos archivos los usamos solo para confirmar tu identidad: no se publican, no se comparten y los borramos apenas revisamos tu pedido.';
const esComercio = () => ST.authState.profile?.perfil === 'materiales' || ST.authState.profile?.role === 'provider' || !!ST.providerState?.provider;
function htmlDocumentos(p) {
  if (ui.archivos > 0) {
    return `<p><b>Recibimos tus archivos.</b> Los revisamos a mano y te queda verificado acá.</p>
      <p class="trb-muted trb-chico">Código de referencia: ${esc(p.codigo)} · vence el ${esc(fecha(p.vence_at))}. ${TXT_PRIVADO}</p>`;
  }
  const req = esComercio();
  return `<p>Escribí a mano en un papel <b>tu código y la fecha de hoy</b>, y sacale una foto donde se vea el papel junto al frente de tu local (o con vos en tu lugar de trabajo).</p>
    <p class="ver-codigo" aria-label="Tu código">${esc(p.codigo)}</p>
    <label class="trb-campo" for="ver-foto"><span>Foto con el código</span><input id="ver-foto" type="file" accept="image/jpeg,image/png,image/webp" capture="environment"></label>
    <label class="trb-campo" for="ver-constancia"><span>Constancia de inscripción de CUIT (ARCA)${req ? '' : ' <small>(si tenés)</small>'}</span><input id="ver-constancia" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></label>
    <div class="ver-botones"><button type="button" class="btn-computo" data-ver="doc-enviar"${ui.enviando ? ' disabled' : ''}>${ui.enviando ? 'Enviando…' : 'Enviar para revisar'}</button>
    <button type="button" class="casa-link" data-ver="volver-otro">Usar otro método</button></div>
    <p class="trb-muted trb-chico">${TXT_PRIVADO} La constancia la sacás gratis en la web de ARCA con tu clave fiscal (a validar el nombre exacto del trámite).</p>`;
}
async function enviarDocumentos() {
  const foto = document.getElementById('ver-foto')?.files?.[0];
  const cons = document.getElementById('ver-constancia')?.files?.[0];
  if (!foto) { ST.showToast('Falta la foto con el código.'); return; }
  if (!cons && esComercio()) { ST.showToast('Falta la constancia de CUIT.'); return; }
  if (cons && cons.size > 5 * 1024 * 1024) { ST.showToast('La constancia pesa más de 5 MB.'); return; }
  ui.enviando = true; pintarEnPerfil();
  const uid = ST.authState.user.id, base = `${uid}/${Date.now()}`;
  const rutas = [];
  try {
    const blob = await achicar(foto);
    const r1 = `${base}-foto.jpg`;
    const { error: e1 } = await ST.supabaseClient.storage.from('verificaciones').upload(r1, blob, { contentType: 'image/jpeg', upsert: false });
    if (e1) throw e1;
    rutas.push(r1);
    if (cons) {
      const pdf = cons.type === 'application/pdf';
      const b2 = pdf ? cons : await achicar(cons);
      const r2 = `${base}-constancia.${pdf ? 'pdf' : 'jpg'}`;
      const { error: e2 } = await ST.supabaseClient.storage.from('verificaciones').upload(r2, b2, { contentType: pdf ? 'application/pdf' : 'image/jpeg', upsert: false });
      if (e2) throw e2;
      rutas.push(r2);
    }
    const { error } = await ST.supabaseClient.rpc('verificacion_adjuntar', { p_archivos: rutas });
    if (error) throw error;
    ui.archivos = rutas.length;
    ST.logEvent('verificacion_pedida', 'documento');
    ST.showToast('Listo: lo revisamos y te avisamos acá.');
  } catch (err) {
    if (rutas.length) ST.supabaseClient.storage.from('verificaciones').remove(rutas).catch(() => {});
    ST.showToast('No se pudo enviar: ' + (err?.message || 'probá de nuevo'));
  }
  ui.enviando = false; pintarEnPerfil();
}
// Achica una imagen a JPEG (lado mayor 1600 px): pesa menos y se le borran los datos de ubicación (EXIF)
async function achicar(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const b = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
  if (!b) throw new Error('No se pudo leer la imagen.');
  return b;
}

function waLink(num, codigo) {
  const txt = `Hola NEXOBRA, quiero verificar mi perfil. Mi código es ${codigo}`;
  return `https://wa.me/${encodeURIComponent(num)}?text=${encodeURIComponent(txt)}`;
}

function htmlVerificacion() {
  const e = estado;
  const tel = ui.telefono ?? (ST.authState.profile?.phone || '');
  let cuerpo;
  if (e.verificado) {
    cuerpo = `<p class="ver-ok"><span class="ver-sello" aria-hidden="true">✔</span> <b>Tu perfil está verificado.</b>${e.verificado_at ? ` Desde el ${esc(fecha(e.verificado_at))}.` : ''}</p>
      <p class="trb-muted">Podés escribir reseñas, publicar y responder pedidos de presupuesto, y tu foto se ve en público.</p>`;
  } else if (e.pendiente) {
    const p = e.pendiente;
    if (p.metodo === 'documento') {
      cuerpo = htmlDocumentos(p);
    } else if (p.metodo === 'whatsapp' && e.whatsapp) {
      cuerpo = `<p>Mandá este código por WhatsApp al número de NEXOBRA:</p>
        <p class="ver-codigo" aria-label="Tu código">${esc(p.codigo)}</p>
        <div class="ver-botones"><a class="btn-computo ver-wa" href="${esc(waLink(e.whatsapp, p.codigo))}" target="_blank" rel="noopener">Abrir WhatsApp con el código</a>
        <button type="button" class="casa-link" data-ver="cambiar">Prefiero que me llamen</button></div>
        <p class="trb-muted trb-chico">Mandalo desde el celular que vas a usar en NEXOBRA. Lo revisamos a mano y te queda verificado acá (no hace falta esperar respuesta por WhatsApp). El código vence el ${esc(fecha(p.vence_at))}.</p>`;
    } else {
      cuerpo = `<p><b>Pedido de verificación enviado.</b> Te vamos a contactar al ${esc(p.telefono || 'teléfono que dejaste')} para confirmar que sos vos.</p>
        <p class="trb-muted trb-chico">Código de referencia: ${esc(p.codigo)} · vence el ${esc(fecha(p.vence_at))}.</p>
        ${e.whatsapp ? '<button type="button" class="casa-link" data-ver="wa">Mejor lo hago por WhatsApp</button>' : ''}`;
    }
  } else if (ui.metodo === 'manual' || (!e.whatsapp && ui.metodo !== null)) {
    cuerpo = `<label class="trb-campo" for="ver-telefono"><span>Tu teléfono</span><input id="ver-telefono" type="tel" maxlength="30" autocomplete="tel" placeholder="Ej: 3755 412345" value="${esc(tel)}"></label>
      <div class="ver-botones"><button type="button" class="btn-computo" data-ver="manual-enviar"${ui.enviando ? ' disabled' : ''}>Pedir que me llamen</button>
      <button type="button" class="casa-link" data-ver="volver">Volver</button></div>
      <p class="trb-muted trb-chico">Lo usamos solo para verificarte. No se muestra en público.</p>`;
  } else {
    cuerpo = `<p>Para escribir reseñas, publicar o responder pedidos de presupuesto y que tu foto se vea en público, verificamos que seas una persona real. Así nadie trata con bots ni con cuentas truchas.</p>
      <p class="trb-muted">Todo lo demás (precios, Calculadora, guardar presupuestos) lo usás igual sin verificar.</p>
      ${e.ultima_rechazada ? `<p class="trb-aviso">No pudimos verificar tu pedido anterior${e.ultima_rechazada.nota ? ': ' + esc(e.ultima_rechazada.nota) : ''}. Podés pedirlo de nuevo.</p>` : ''}
      <div class="ver-botones">
        ${e.whatsapp ? `<button type="button" class="btn-computo" data-ver="wa"${ui.enviando ? ' disabled' : ''}>Verificar por WhatsApp</button>` : ''}
        <button type="button" class="${e.whatsapp ? 'casa-link' : 'btn-computo'}" data-ver="manual">${e.whatsapp ? 'Prefiero que me llamen' : 'Pedir verificación'}</button>
        <button type="button" class="casa-link" data-ver="doc">${esComercio() ? 'Con la constancia de CUIT y una foto del local' : 'Con una foto y documentos'}</button>
      </div>`;
  }
  return `<section class="cta-card ver-card" aria-labelledby="ver-titulo">
    <h3 id="ver-titulo">${e.verificado ? 'Perfil verificado' : 'Verificá tu perfil'}</h3>${cuerpo}</section>`;
}

function enApp() {
  try { return sessionStorage.getItem('nexobra_twa') === '1' || document.referrer.startsWith('android-app://'); } catch (err) { return false; }
}

function htmlPlan() {
  const e = estado;
  const plan = e.plan || 'free';
  const funciones = (e.funciones || []).filter(f => f.disponible);
  let cab;
  if (plan === 'prueba') cab = `<p><b>Prueba completa</b>: todo habilitado hasta el ${esc(fecha(e.prueba_hasta))} (${diasHasta(e.prueba_hasta)} días).</p>`;
  else if (plan === 'free') cab = '<p>Plan <b>Gratis</b>.</p>';
  else cab = `<p>Plan <b>${esc(NOMBRE_PLAN[plan] || plan)}</b>${e.plan_hasta ? ` hasta el ${esc(fecha(e.plan_hasta))}` : ''}.</p>`;
  let nota;
  if (!e.limites_activos) {
    nota = `<p class="trb-muted">Durante el lanzamiento está todo habilitado, sin límites. Más adelante algunas funciones van a tener un cupo gratis por mes y vas a poder hacer una <b>prueba completa de ${esc(e.prueba_dias)} días</b> (arranca sola la primera vez que la necesites).</p>`;
  } else if (plan === 'free' && !e.prueba_desde) {
    nota = `<p class="trb-muted">Cuando llegues al límite gratis de algo, arranca sola tu <b>prueba completa de ${esc(e.prueba_dias)} días</b>. Es una por persona y pide el perfil verificado.</p>`;
  } else if (plan === 'free') {
    nota = '<p class="trb-muted">Tu prueba completa ya terminó. Los cupos gratis se renuevan cada mes.</p>';
  } else nota = '';
  const filas = funciones.map(f => {
    const cupo = f.cupo;
    const usado = Number(f.usado) || 0;
    const quedan = cupo == null ? null : Math.max(cupo - usado, 0);
    const txt = !e.limites_activos
      ? `${usado} ${f.tipo === 'total' ? 'en total' : 'este mes'}`
      : cupo == null ? 'Sin límite' : cupo === 0 ? 'No incluido' : `${quedan} de ${cupo} ${f.tipo === 'total' ? 'disponibles' : 'este mes'}`;
    return `<li><span>${esc(f.nombre)}</span><b>${esc(txt)}</b></li>`;
  }).join('');
  // Sin cobro todavía y, en la app de Android, nunca un precio ni un botón de compra
  const pie = enApp() ? '' : '<p class="trb-muted trb-chico">Los planes pagos todavía no están a la venta.</p>';
  return `<section class="cta-card ver-card" aria-labelledby="plan-titulo">
    <h3 id="plan-titulo">Tu plan</h3>${cab}${nota}
    ${filas ? `<ul class="plan-uso" aria-label="${e.limites_activos ? 'Lo que te queda' : 'Lo que usaste'}">${filas}</ul>` : ''}${pie}</section>`;
}

async function onClick(e) {
  const b = e.target.closest('[data-ver]');
  if (!b) return;
  const a = b.dataset.ver;
  if (a === 'manual' || a === 'cambiar') { ui.metodo = 'manual'; if (a === 'cambiar') await iniciar('manual-form'); else pintarEnPerfil(); return; }
  if (a === 'volver') { ui.metodo = null; pintarEnPerfil(); return; }
  if (a === 'wa') { await iniciar('whatsapp'); return; }
  if (a === 'manual-enviar') { await iniciar('manual'); return; }
  if (a === 'doc') { await iniciar('documento'); return; }
  if (a === 'doc-enviar') { await enviarDocumentos(); return; }
  if (a === 'volver-otro') { estado.pendiente = null; ui.metodo = null; pintarEnPerfil(); }
}

async function iniciar(metodo) {
  if (metodo === 'manual-form') { // pasar de WhatsApp a "que me llamen": se muestra el formulario
    estado.pendiente = null; ui.metodo = 'manual'; pintarEnPerfil(); return;
  }
  const tel = (document.getElementById('ver-telefono')?.value || ui.telefono || ST.authState.profile?.phone || '').trim();
  if (metodo === 'manual' && tel.replace(/\D/g, '').length < 8) { ST.showToast('Dejá un teléfono con característica, por ejemplo 3755 412345.'); return; }
  ui.enviando = true; ui.archivos = null; pintarEnPerfil();
  const { data, error } = await ST.supabaseClient.rpc('verificacion_iniciar', { p_metodo: metodo, p_telefono: metodo === 'manual' ? tel : null });
  ui.enviando = false;
  if (error) { ST.showToast(error.message || 'No se pudo pedir la verificación.'); pintarEnPerfil(); return; }
  ST.logEvent('verificacion_pedida', metodo);
  ui.metodo = null;
  await cargarEstado(true);
  await pintarEnPerfil();
  if (metodo === 'whatsapp' && data?.whatsapp && data?.codigo) {
    window.open(waLink(data.whatsapp, data.codigo), '_blank', 'noopener');
  } else if (metodo === 'manual') ST.showToast('Listo: te vamos a llamar para confirmar.');
}

/** Para la app de Android: si entró por la TWA (start_url con ?src=twa) se recuerda en la sesión. */
export function marcarSiEsApp() {
  try {
    if (new URLSearchParams(location.search).get('src') === 'twa' || document.referrer.startsWith('android-app://')) sessionStorage.setItem('nexobra_twa', '1');
  } catch (err) { /* sin storage: no pasa nada */ }
}
