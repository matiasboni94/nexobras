// NEXOBRA - cuenta.js
// ============================================================================
// (24/11) MI CUENTA: configuración inicial y avisos por mail. La primera vez
// que alguien entra con su cuenta se le abre esta pantalla (/mi-cuenta) para
// cualquier tipo de usuario: cómo va a usar NEXOBRA (usuario, técnico u
// oficio, proveedor de materiales, prestador de servicios), sus datos y los
// avisos por mail, que acepta tildándolos (vienen destildados). Después queda
// en el menú de la cuenta para cambiarla cuando quiera.
// Base de datos: migración 046 (profiles.perfil / onboarding_at, avisos_prefs y
// la función perfil_elegir_rol). Si la 046 todavía no se corrió, nada de esto
// se activa y sigue el cartel de rol de siempre.
// ============================================================================
import * as Auth from './auth.js';
import * as ST from './state.js';
import { esRubroOficio } from './modo.js';
import * as Perfil from './perfil.js'; // (01/12) foto o avatar y Factor K propio
import * as Ver from './verificacion.js'; // (01/12) verificación del perfil y plan (migración 054)

const esc = (t) => ST.escapeHtml(String(t ?? ''));
// (26/11, paquete 2) Perfiles: usuario, oficio, profesional y comercio. Tener una ficha
// para recibir pedidos es un agregado que pueden sumar oficio y profesional.
const PERFILES = [
 ['particular', 'Usuario', 'Quiero buscar materiales, comparar precios y contactar proveedores o prestadores.'],
 ['oficio', 'Oficio', 'Trabajo en obra: albañil, electricista, plomero, pintor… (oficial o ayudante).'],
 ['profesional', 'Profesional o técnico', 'Ingeniero/a, arquitecto/a, maestro mayor de obras o técnico constructor.'],
 ['materiales', 'Comercio', 'Tengo un corralón, ferretería, pinturería, alquiler de equipos u otro comercio.']
];
const RUBROS_PROF = ['Ingeniero/a civil', 'Ingeniero/a (otra especialidad)', 'Arquitecto/a', 'Maestro mayor de obras', 'Técnico/a constructor', 'Estudiante'];
const RUBROS_OFICIO = ['Albañil', 'Electricista', 'Plomero / gasista', 'Pintor', 'Herrero', 'Carpintero', 'Construcción en seco', 'Techista', 'Otro oficio'];
const CATEGORIAS = [['oficial_especializado', 'Oficial especializado'], ['oficial', 'Oficial'], ['medio_oficial', 'Medio oficial'], ['ayudante', 'Ayudante']];
// Nombres orientativos para autocompletar (a validar con cada colegio)
const COLEGIOS = ['Consejo Profesional de Ingeniería de Misiones (CPIM)', 'Colegio de Arquitectos de Misiones', 'Consejo Profesional de Técnicos de Misiones'];
const ESTADO_MAT = { sin_validar: 'Sin verificar todavía', validada: 'Verificada', rechazada: 'No la pudimos verificar' };
const ACCESO = { solicitado: 'Pediste acceso a la versión profesional: lo estamos revisando.', aprobado: 'Tenés acceso a la versión profesional.', revocado: 'Tu acceso a la versión profesional fue dado de baja. Escribinos si querés revisarlo.' };
const ORIGENES = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['whatsapp', 'Un grupo o mensaje de WhatsApp'], ['recomendacion', 'Me lo recomendó alguien'], ['proveedor', 'Un corralón / proveedor me lo mencionó'], ['buscador', 'Buscando en Google / internet'], ['prensa', 'Diario, radio o TV'], ['colegio', 'Colegio profesional o una charla'], ['otro', 'Otro']];

const NOMBRE_TIPO = Object.fromEntries(PERFILES.map(([k, n]) => [k, n]));
NOMBRE_TIPO.tecnico = 'Profesional o técnico'; NOMBRE_TIPO.servicios = 'Oficio o profesional';
const S = { disponible: null, pendiente: false, perfil: '', perfilDB: '', pedidoTipo: null, pidiendoTipo: false, ficha: false, prefs: { email_pedidos: false, email_mis_trabajos: false }, cargado: false, guardando: false, volverA: 'home', error: '' };

/** ¿Hay que mostrarle la configuración inicial? null si la 046 no está corrida. */
export async function cuentaPendiente() {
 if (!ST.supabaseClient || !ST.authState.user) return null;
 const { data, error } = await ST.supabaseClient.from('profiles').select('perfil, onboarding_at').eq('id', ST.authState.user.id).maybeSingle();
 if (error || !data) { S.disponible = false; return null; }
 S.disponible = true;
 S.perfil = data.perfil || '';
 S.perfilDB = data.perfil || ''; // (08/12) ya elegido: cambiarlo pasa por revisión (071)
 if (ST.authState.profile) ST.authState.profile.perfil = data.perfil || null; // (24/11) lo usa la guía
 S.pendiente = !data.onboarding_at;
 return S.pendiente;
}

/** La abre la primera vez, recordando a qué vista volver. */
export function abrirConfiguracionInicial() {
 const actual = ST.state.currentView;
 if (actual === 'cuenta') return;
 S.volverA = actual && actual !== 'home' ? actual : 'home';
 window.nexoBraApp?.switchView?.('cuenta');
}

export async function loadCuentaView() {
 const root = document.getElementById('cuenta-root');
 if (!root) return;
 if (!root.dataset.listo) {
 root.dataset.listo = '1';
 root.addEventListener('click', onClick);
 root.addEventListener('change', onChange);
 // (01/12) el Factor K se recalcula mientras se escribe
 root.addEventListener('input', (e) => {
 if (!/^cta-k-/.test(e.target.id || '')) return;
 const k = leerK(); const out = document.getElementById('cta-k-valor');
 if (!out) return;
 const kf = k && typeof k === 'object' ? Perfil.calcularK(k) : null;
 out.textContent = kf != null ? ST.formatPct(kf, 3) : (k === 'fuera' ? 'cada coeficiente va de 0 a 100 %' : '— (completá los 4)');
 });
 }
 if (!ST.authState.user) {
 root.innerHTML = '<div class="trb-vacio"><p>Para ver tu cuenta tenés que iniciar sesión.</p><button type="button" class="btn-computo" data-cta="login">Ingresar</button></div>';
 return;
 }
 root.innerHTML = '<p class="trb-muted">Cargando tu cuenta…</p>';
 await cuentaPendiente();
 if (!S.disponible) { root.innerHTML = '<p class="trb-muted">Esta sección todavía no está disponible.</p>'; return; }
 const { data: pr } = await ST.supabaseClient.from('avisos_prefs').select('email_pedidos, email_mis_trabajos').eq('user_id', ST.authState.user.id).maybeSingle();
 S.prefs = { email_pedidos: !!(pr && pr.email_pedidos), email_mis_trabajos: !!(pr && pr.email_mis_trabajos) };
 const pf = ST.authState.profile || {};
 S.ficha = pf.role === 'provider' || S.perfil === 'servicios';
 if (S.perfil === 'tecnico' || S.perfil === 'servicios') S.perfil = esRubroOficio(pf.rubro_habitual) && !pf.matricula ? 'oficio' : 'profesional';
 if (!S.perfil) {
 // (08/12) Lo que eligió al registrarse (perfil_inicial en los datos de la cuenta)
 const ini = ST.authState.user?.user_metadata?.perfil_inicial;
 S.perfil = NOMBRE_TIPO[ini] && ini !== 'tecnico' && ini !== 'servicios' ? ini
 : pf.role === 'provider' ? 'materiales' : pf.matricula ? 'profesional' : pf.rubro_habitual ? (esRubroOficio(pf.rubro_habitual) ? 'oficio' : 'profesional') : '';
 }
 await cargarPedidoTipo();
 if (S.perfil === 'materiales') S.ficha = true;
 S.cargado = true; S.error = '';
 render();
}

// ---------------------------------------------------------------------------
// (08/12) Tipo de cuenta: se elige una vez (al registrarse o en la configuración
// inicial). Después se PIDE el cambio y el admin lo aprueba (migración 071).
// El admin sí lo cambia directo. Sin la 071, queda como antes.
// ---------------------------------------------------------------------------
function tipoBloqueado() {
 if (S.pendiente || !S.perfilDB || S.pedidoTipo === 'sin071') return false;
 return (ST.authState.profile || {}).role !== 'admin';
}
async function cargarPedidoTipo() {
 S.pedidoTipo = null;
 if (!S.perfilDB || S.pendiente) return;
 const { data, error } = await ST.supabaseClient.rpc('mi_pedido_cambio');
 if (error) { S.pedidoTipo = /mi_pedido_cambio|function|schema cache/i.test(error.message || '') ? 'sin071' : null; return; }
 S.pedidoTipo = (data && data[0]) || null;
}
function renderTipo() {
 const actual = S.perfilDB === 'tecnico' || S.perfilDB === 'servicios' ? S.perfil : S.perfilDB;
 const desc = (PERFILES.find(([k]) => k === actual) || [])[2] || '';
 const ped = S.pedidoTipo && typeof S.pedidoTipo === 'object' ? S.pedidoTipo : null;
 const fechaCorta = (iso) => iso ? new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : '';
 let estado = '';
 if (ped?.estado === 'pendiente') estado = `<p class="cta-nota">Pediste pasar a <b>${esc(NOMBRE_TIPO[ped.a] || ped.a)}</b> el ${esc(fechaCorta(ped.created_at))}. Lo estamos revisando: mientras tanto seguís con tu tipo actual.</p>
 <button type="button" class="casa-link" data-cta="tipo-cancelar">Cancelar el pedido</button>`;
 else if (ped?.estado === 'aprobado') estado = `<p class="cta-nota">Aprobamos tu cambio a <b>${esc(NOMBRE_TIPO[ped.a] || ped.a)}</b>.</p>`;
 else if (ped?.estado === 'rechazado') estado = `<p class="trb-aviso">No aprobamos el cambio a ${esc(NOMBRE_TIPO[ped.a] || ped.a)}${ped.nota_admin ? `: ${esc(ped.nota_admin)}` : '.'} Si querés, podés volver a pedirlo con más datos.</p>`;
 const form = S.pidiendoTipo ? `<div class="cta-tipo-pedir">
 <p class="trb-chico"><b>¿A qué tipo querés pasar?</b></p>
 <div class="cta-perfiles" role="radiogroup" aria-label="Nuevo tipo de cuenta">
 ${PERFILES.filter(([k]) => k !== actual).map(([k, n, d]) => `<label class="cta-perfil"><input type="radio" name="cta-tipo-nuevo" value="${k}"><span><b>${esc(n)}</b><small>${esc(d)}</small></span></label>`).join('')}
 </div>
 <label class="trb-campo" for="cta-tipo-motivo"><span>Contanos por qué (opcional)</span><textarea id="cta-tipo-motivo" maxlength="300" rows="2" placeholder="Ej: me recibí de maestro mayor de obras; abrí un corralón en Campo Viera"></textarea></label>
 <div class="cta-botones"><button type="button" class="btn-computo" data-cta="tipo-enviar">Enviar el pedido</button><button type="button" class="casa-link" data-cta="tipo-cerrar">Cancelar</button></div>
 <p class="trb-chico trb-muted">Lo revisamos y, cuando lo aprobamos, NEXOBRA se acomoda a tu nuevo tipo. Tus presupuestos y datos se conservan.</p>
 </div>` : (ped?.estado === 'pendiente' ? '' : '<button type="button" class="btn-action-drawer" data-cta="tipo-pedir">Pedir cambio de tipo de cuenta</button>');
 return `<section class="cta-card cta-tipo">
 <h3><span>1</span> Tu tipo de cuenta</h3>
 <div class="cta-tipo-actual"><b>${esc(NOMBRE_TIPO[actual] || 'Sin elegir')}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</div>
 ${estado}
 ${form}
 </section>`;
}
async function pedirCambioTipo() {
 const a = document.querySelector('input[name="cta-tipo-nuevo"]:checked')?.value;
 if (!a) { ST.showToast('Elegí a qué tipo de cuenta querés pasar.'); return; }
 const motivo = val('cta-tipo-motivo') || null;
 const { error } = await ST.supabaseClient.rpc('perfil_pedir_cambio', { p_a: a, p_motivo: motivo });
 if (error) { ST.showToast(error.message || 'No se pudo enviar el pedido.'); return; }
 S.pidiendoTipo = false;
 await cargarPedidoTipo();
 ST.showToast('Listo: te avisamos cuando lo revisemos.');
 keepAndRender();
}
async function cancelarCambioTipo() {
 const { error } = await ST.supabaseClient.rpc('perfil_cancelar_cambio');
 if (error) { ST.showToast('No se pudo cancelar. Probá de nuevo.'); return; }
 await cargarPedidoTipo();
 keepAndRender();
}

function render() {
 const root = document.getElementById('cuenta-root');
 if (!root || !S.cargado) return;
 const p = ST.authState.profile || {}, mail = ST.authState.user?.email || '';
 const trabaja = S.perfil === 'oficio' || S.perfil === 'profesional';
 const proveedor = S.perfil === 'materiales' || (trabaja && S.ficha);
 const ofreceServicios = trabaja && S.ficha;
 const nv = ST.authState.nivel || {};
 const rubros = S.perfil === 'oficio' ? RUBROS_OFICIO : RUBROS_PROF;
 const verK = !S.pendiente && (nv.nivel === 'completo' || p.role === 'admin');
 root.innerHTML = `
 <div class="cta-head">
 <h2 class="catalog-title">${S.pendiente ? '¡Bienvenido! Completá tu cuenta' : 'Mi perfil'}</h2>
 <p class="catalog-subtitle">${S.pendiente ? 'Son tres pasos y te lleva un minuto. Así te mostramos lo que te sirve.' : 'Tu foto, tu tipo de cuenta, tus datos y qué avisos te mandamos por mail.'}</p>
 </div>
 ${S.pendiente ? '' : renderAvatar(p, mail)}
 ${S.pendiente ? '' : '<div id="ver-root"></div>'}
 <form class="cta-form" id="cuenta-form" novalidate>
 ${tipoBloqueado() ? renderTipo() : `<section class="cta-card">
 <h3><span>1</span> Tipo de cuenta</h3>
 <div class="cta-perfiles" role="radiogroup" aria-label="Tipo de cuenta">
 ${PERFILES.map(([k, n, d]) => `<label class="cta-perfil${S.perfil === k ? ' on' : ''}"><input type="radio" name="cta-perfil" value="${k}"${S.perfil === k ? ' checked' : ''}><span><b>${esc(n)}</b><small>${esc(d)}</small></span></label>`).join('')}
 </div>
 <p class="cta-nota">NEXOBRA se acomoda a tu tipo de cuenta. Después, si cambia tu situación, lo podés pedir desde acá y lo revisamos.</p>
 </section>`}
 <section class="cta-card">
 <h3><span>2</span> Tus datos</h3>
 <div class="cta-campos">
 <label class="trb-campo" for="cta-nombre"><span>Nombre y apellido</span><input id="cta-nombre" type="text" maxlength="120" autocomplete="name" value="${esc(p.full_name || '')}" required></label>
 <label class="trb-campo" for="cta-apodo"><span>Apodo público</span><input id="cta-apodo" type="text" maxlength="40" placeholder="Ej: Mati de Oberá" value="${esc(p.public_nickname || '')}"><small>Es lo que se ve en tus reseñas y en el saludo. Si lo dejás vacío, se usa tu nombre.</small></label>
 <label class="trb-campo" for="cta-localidad"><span>Localidad</span><input id="cta-localidad" type="text" maxlength="120" value="${esc(p.locality || 'Oberá')}"></label>
 <label class="trb-campo" for="cta-telefono"><span>WhatsApp</span><input id="cta-telefono" type="tel" maxlength="40" autocomplete="tel" placeholder="Ej: 3755 412345" value="${esc(p.phone || '')}"><small>Solo se lo pasamos a quien elijas (o a quien te elija) en Pedí presupuesto.</small></label>
 ${!p.referral_source ? `<label class="trb-campo" for="cta-origen"><span>¿Cómo nos conociste?</span><select id="cta-origen"><option value="">Elegí una opción</option>${ORIGENES.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select></label>` : ''}
 ${trabaja ? `
 <label class="trb-campo" for="cta-rubro"><span>Tu rubro</span><select id="cta-rubro"><option value="">Elegí tu rubro</option>${rubros.map(r => `<option${(p.rubro_habitual || '') === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></label>` : ''}
 ${S.perfil === 'oficio' ? `
 <label class="trb-campo" for="cta-categoria"><span>Categoría (UOCRA)</span><select id="cta-categoria"><option value="">Elegí tu categoría</option>${CATEGORIAS.map(([k, n]) => `<option value="${k}"${(nv.categoria_uocra || p.categoria_uocra || '') === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
 ${S.perfil === 'profesional' ? `
 <label class="trb-campo" for="cta-matricula"><span>Matrícula</span><input id="cta-matricula" type="text" maxlength="60" placeholder="Ej: MP 1234" value="${esc(p.matricula || '')}"><small>La verificamos con el padrón de tu colegio o consejo.</small></label>
 <label class="trb-campo" for="cta-colegio"><span>Colegio o consejo</span><input id="cta-colegio" type="text" maxlength="120" list="cta-colegios" value="${esc(nv.colegio || p.colegio || '')}"><datalist id="cta-colegios">${COLEGIOS.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>` : ''}
 </div>
 ${trabaja ? `<label class="cta-aviso cta-ficha" for="cta-ficha"><input id="cta-ficha" type="checkbox"${S.ficha ? ' checked' : ''}><span><b>Quiero recibir pedidos de trabajo</b><small>Armás tu ficha de prestador (aparece en el mapa y en el directorio cuando la revisamos) y te pueden pedir presupuesto.</small></span></label>` : ''}
 ${trabaja && !S.pendiente && !nv.sinMigracion ? renderNivel(nv) : ''}
 ${proveedor ? `<p class="cta-nota">Después de guardar te llevamos a <b>Mi proveedor</b> para que cargues la ficha de tu ${S.perfil === 'materiales' ? 'comercio' : 'servicio'}: rubro, CUIT, dirección y horarios. Aparece en el mapa cuando la revisamos.</p>` : ''}
 </section>
 ${verK ? renderK(p) : ''}
 <section class="cta-card">
 <h3><span>3</span> Avisos por mail</h3>
 <p class="trb-muted">Te escribimos a <b>${esc(mail)}</b> solo por lo que tildes. Vienen apagados.</p>
 <div class="cta-avisos">
 <label class="cta-aviso" for="cta-av-mis"><input id="cta-av-mis" type="checkbox"${S.prefs.email_mis_trabajos ? ' checked' : ''}><span><b>Mis pedidos de presupuesto</b><small>Cuando te llega una oferta o te eligen para un trabajo.</small></span></label>
 ${ofreceServicios ? `<label class="cta-aviso" for="cta-av-pedidos"><input id="cta-av-pedidos" type="checkbox"${S.prefs.email_pedidos ? ' checked' : ''}><span><b>Pedidos nuevos de mi rubro</b><small>Cuando un vecino de la zona publica un trabajo para tu oficio.</small></span></label>` : ''}
 </div>
 <p class="trb-chico trb-muted">Al tildar un aviso aceptás recibir esos mails. Los apagás cuando quieras desde esta misma pantalla, y cada mail trae el link para hacerlo.</p>
 </section>
 ${S.error ? `<p class="trb-aviso" role="alert">${esc(S.error)}</p>` : ''}
 <div class="cta-botones">
 <button type="submit" class="btn-computo" id="cta-guardar"${S.guardando ? ' disabled' : ''}>${S.guardando ? 'Guardando…' : S.pendiente ? 'Guardar y empezar' : 'Guardar cambios'}</button>
 ${S.pendiente ? '<button type="button" class="casa-link" data-cta="despues">Completar después</button>' : ''}
 </div>
 </form>
 ${S.pendiente ? '' : '<div id="plan-root"></div><div id="aportes-root"></div>'}`;
 const form = document.getElementById('cuenta-form');
 if (form) form.addEventListener('submit', (e) => { e.preventDefault(); guardar(); });
 if (!S.pendiente) { Ver.pintarEnPerfil(); import('./aportes.js').then(m => m.pintarEnPerfil()).catch(() => {}); } // (01/12) verificación, plan y aportes
 pintarListaK();
}

// (02/12) Varios Factor K guardados (perfiles_k, 059): lista con "usar como predeterminado" y borrar,
// y "guardar estos coeficientes como…". Los 4 campos de arriba son siempre los del predeterminado.
const pc = (v) => ST.formatPct(v, Number(v) % 1 ? 2 : 0);
async function pintarListaK() {
 const box = document.getElementById('cta-k-lista');
 if (!box) return;
 const lista = await Perfil.listarK(true);
 if (!Perfil.hayVariosK()) { box.innerHTML = ''; return; }
 box.innerHTML = `
 <h4>Mis Factor K guardados</h4>
 ${lista.length ? `<ul class="cta-k-items">${lista.map(r => {
 const kf = Perfil.calcularK(Perfil.kDeFila(r));
 return `<li><span><b>${esc(r.nombre)}</b>${r.predeterminado ? ' <em class="cta-k-pred">predeterminado</em>' : ''}<small>K ${ST.formatPct(kf, 3)} · GG ${pc(r.k_gastos_generales)} % · Benef. ${pc(r.k_beneficio)} % · IIBB ${pc(r.k_iibb)} % · IVA ${pc(r.k_iva)} %</small></span>
 <span class="cta-k-acc">${r.predeterminado ? '' : `<button type="button" class="casa-link" data-cta="k-usar:${esc(r.id)}">Usar como predeterminado</button>`}<button type="button" class="casa-link" data-cta="k-borrar:${esc(r.id)}" aria-label="Borrar ${esc(r.nombre)}">Borrar</button></span></li>`;
 }).join('')}</ul>` : '<p class="trb-chico trb-muted">Todavía no guardaste ninguno con nombre.</p>'}
 <div class="cta-k-nuevo">
 <label class="trb-campo" for="cta-k-nombre"><span>Guardar los coeficientes de arriba como…</span><input id="cta-k-nombre" maxlength="40" placeholder="Ej.: Vivienda, Comercial, Obra pública"></label>
 <button type="button" class="btn-action-drawer" data-cta="k-guardar">Guardar con este nombre</button>
 </div>
 <p class="trb-chico trb-muted">Hasta 10. En la Calculadora elegís cuál usar en cada presupuesto; el predeterminado se usa solo en cada presupuesto nuevo.</p>`;
}
async function accionK(accion, id) {
 try {
 if (accion === 'k-usar') { await Perfil.marcarKPredeterminado(id); ST.showToast('Listo: es tu Factor K predeterminado.'); keepAndRenderK(); }
 if (accion === 'k-borrar') { if (!confirm('¿Borrar este Factor K?')) return; await Perfil.borrarK(id); ST.showToast('Borrado.'); keepAndRenderK(); }
 if (accion === 'k-guardar') {
 const k = leerK();
 if (!k || typeof k !== 'object') { ST.showToast('Completá los 4 coeficientes de arriba primero.'); return; }
 await Perfil.guardarKConNombre(val('cta-k-nombre'), k);
 ST.showToast('Guardado.'); pintarListaK();
 }
 } catch (err) { ST.showToast(err.message); }
}
// Después de cambiar el predeterminado, los 4 campos muestran sus valores (el resto del formulario se conserva)
function keepAndRenderK() {
 const p = ST.authState.profile || {};
 const guard = {};
 ['k_gastos_generales', 'k_beneficio', 'k_iibb', 'k_iva'].forEach(k => { guard[k] = p[k]; });
 keepAndRender();
 Object.assign(p, guard);
 const ids = { k_gastos_generales: 'cta-k-gg', k_beneficio: 'cta-k-ben', k_iibb: 'cta-k-iibb', k_iva: 'cta-k-iva' };
 Object.entries(ids).forEach(([k, id]) => { const el = document.getElementById(id); if (el) el.value = guard[k] ?? ''; });
 const out = document.getElementById('cta-k-valor'); const kf = Perfil.calcularK({ gastosGenerales: guard.k_gastos_generales, beneficio: guard.k_beneficio, iibb: guard.k_iibb, iva: guard.k_iva });
 if (out) out.textContent = kf != null ? ST.formatPct(kf, 3) : '— (completá los 4)';
}

/** (01/12) Foto o avatar: subir una foto (se recorta y achica en el navegador) o elegir un ícono / las iniciales. */
function renderAvatar(p, mail) {
 const tipo = p.avatar_tipo || 'iniciales';
 const nombreVisible = (p.public_nickname || p.full_name || mail || '').trim();
 return `
 <section class="cta-card perfil-cabecera" aria-label="Tu foto o avatar">
 <div class="perfil-avatar-grande">${Perfil.avatarHtml(p, 88)}</div>
 <div class="perfil-cabecera-info">
 <strong>${esc(nombreVisible)}</strong>
 <span class="trb-muted">${esc(mail)}</span>
 <div class="perfil-avatar-acciones">
 <label class="btn-action-drawer perfil-subir" for="perfil-foto-input">${tipo === 'foto' ? 'Cambiar foto' : 'Subir una foto'}</label>
 <input type="file" id="perfil-foto-input" accept="image/jpeg,image/png,image/webp" hidden>
 ${tipo === 'foto' ? '<button type="button" class="casa-link" data-cta="quitar-foto">Quitar foto</button>' : ''}
 </div>
 <details class="perfil-iconos"${tipo === 'icono' ? ' open' : ''}>
 <summary>O elegí un avatar</summary>
 <div class="perfil-iconos-grid" role="radiogroup" aria-label="Avatar">
 <button type="button" class="perfil-icono${tipo === 'iniciales' ? ' on' : ''}" data-avatar="iniciales" aria-pressed="${tipo === 'iniciales'}" title="Tus iniciales">${Perfil.avatarHtml({ ...p, avatar_tipo: 'iniciales' }, 40)}</button>
 ${Object.entries(Perfil.ICONOS).map(([k, ic]) => `<button type="button" class="perfil-icono${tipo === 'icono' && p.avatar_valor === k ? ' on' : ''}" data-avatar="${k}" aria-pressed="${tipo === 'icono' && p.avatar_valor === k}" title="${esc(ic.nombre)}">${Perfil.avatarHtml({ avatar_tipo: 'icono', avatar_valor: k }, 40)}</button>`).join('')}
 </div>
 </details>
 <p class="trb-chico trb-muted">La foto o el avatar se ven en tus reseñas, junto a tu apodo. Podés quitarla cuando quieras.</p>
 <p class="trb-chico trb-muted">Subí una foto tuya o de tu negocio. No se permiten logos o marcas de terceros, fotos de otras personas (en especial de menores) ni contenido ofensivo: NEXOBRA puede quitarla. <a class="casa-link" href="/terminos#foto-perfil" target="_blank" rel="noopener">Ver términos</a></p>
 </div>
 </section>`;
}

/** (01/12) Factor K propio: se carga una vez y la Calculadora lo usa en cada presupuesto nuevo. */
function renderK(p) {
 const v = (k) => (p[k] === null || p[k] === undefined ? '' : esc(p[k]));
 const k = Perfil.calcularK({ gastosGenerales: p.k_gastos_generales, beneficio: p.k_beneficio, iibb: p.k_iibb, iva: p.k_iva });
 return `
 <section class="cta-card" id="cta-k">
 <h3><span>K</span> Mi Factor K</h3>
 <p class="trb-muted">Cargá tus coeficientes una vez y la Calculadora los usa en cada presupuesto nuevo. En cada presupuesto los podés cambiar sin tocar los tuyos.</p>
 <div class="cta-campos cta-k-campos">
 <label class="trb-campo" for="cta-k-gg"><span>Gastos generales (%)</span><input id="cta-k-gg" type="number" min="0" max="100" step="0.01" inputmode="decimal" placeholder="ej. 10" value="${v('k_gastos_generales')}"></label>
 <label class="trb-campo" for="cta-k-ben"><span>Beneficio (%)</span><input id="cta-k-ben" type="number" min="0" max="100" step="0.01" inputmode="decimal" placeholder="ej. 15" value="${v('k_beneficio')}"></label>
 <label class="trb-campo" for="cta-k-iibb"><span>Ingresos brutos (%)</span><input id="cta-k-iibb" type="number" min="0" max="100" step="0.01" inputmode="decimal" placeholder="ej. 5" value="${v('k_iibb')}"></label>
 <label class="trb-campo" for="cta-k-iva"><span>IVA (%)</span><input id="cta-k-iva" type="number" min="0" max="100" step="0.01" inputmode="decimal" placeholder="ej. 21" value="${v('k_iva')}"></label>
 </div>
 <p class="cta-k-resultado">Factor K: <strong id="cta-k-valor">${k != null ? ST.formatPct(k, 3) : '— (completá los 4)'}</strong></p>
 <p class="trb-chico trb-muted">Se calcula igual que en la Calculadora: (1 + GG) × (1 + Beneficio) × (1 + IVA) + IIBB. Dejá los 4 vacíos para trabajar a costo directo.</p>
 <div id="cta-k-lista" class="cta-k-lista" aria-live="polite"></div>
 </section>`;
}

/** Lee los 4 campos del Factor K. undefined = la sección no está; null = vacíos; { … } = los 4 cargados. */
function leerK() {
 const ids = ['cta-k-gg', 'cta-k-ben', 'cta-k-iibb', 'cta-k-iva'];
 if (!document.getElementById(ids[0])) return undefined;
 const vals = ids.map(id => val(id));
 if (vals.every(x => x === '')) return null;
 if (vals.some(x => x === '')) return 'incompleto';
 const n = vals.map(Number);
 if (n.some(x => !Number.isFinite(x) || x < 0 || x > 100)) return 'fuera';
 return { gastosGenerales: n[0], beneficio: n[1], iibb: n[2], iva: n[3] };
}

/** Estado de la matrícula y de la versión profesional de la Calculadora. */
function renderNivel(nv) {
 const p = ST.authState.profile || {};
 const partes = [];
 if (S.perfil === 'profesional' && p.matricula) {
 const vence = nv.matricula_estado === 'validada' && nv.matricula_vence ? ` hasta el ${new Date(String(nv.matricula_vence).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-AR')}` : '';
 partes.push(`<p><b>Matrícula:</b> ${esc(ESTADO_MAT[nv.matricula_estado] || 'Sin verificar todavía')}${vence}.</p>`);
 }
 if (nv.nivel === 'completo') partes.push('<p>Usás la <b>versión profesional</b> de la Calculadora: rendimientos, desperdicio, Factor K, fases y el rango de mercado de la mano de obra.</p>');
 else {
 partes.push('<p>Usás la <b>versión simple</b> de la Calculadora. La profesional se habilita con la matrícula verificada' + (S.perfil === 'oficio' ? ', o pidiendo acceso.' : '. Si todavía no la tenés al día, podés pedir acceso.') + '</p>');
 if (ACCESO[nv.acceso_pro]) partes.push(`<p>${esc(ACCESO[nv.acceso_pro])}</p>`);
 else partes.push('<button type="button" class="btn-action-drawer" data-cta="acceso">Pedir acceso a la versión profesional</button>');
 }
 return `<div class="cta-nivel">${partes.join('')}</div>`;
}

async function pedirAcceso() {
 const { error } = await ST.supabaseClient.rpc('pedir_acceso_pro');
 if (error) { ST.showToast('No se pudo enviar el pedido. Probá de nuevo en un rato.'); return; }
 ST.showToast('Listo: te avisamos cuando lo revisemos.');
 await Auth.refreshAuthUI();
 render();
}

const val = (id) => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : null; };
const chk = (id) => { const el = document.getElementById(id); return el ? el.checked : null; };

async function guardar() {
 const p = ST.authState.profile || {};
 const nombre = val('cta-nombre');
 if (!S.perfil) { S.error = 'Elegí cómo vas a usar NEXOBRA.'; render(); return; }
 if (!nombre) { S.error = 'Escribí tu nombre.'; render(); return; }
 const kNuevo = leerK();
 if (kNuevo === 'incompleto') { S.error = 'Completá los 4 coeficientes del Factor K, o dejalos los 4 vacíos.'; keepAndRender(); return; }
 if (kNuevo === 'fuera') { S.error = 'Cada coeficiente del Factor K va de 0 a 100 %.'; keepAndRender(); return; }
 const prefs = { email_mis_trabajos: !!chk('cta-av-mis'), email_pedidos: chk('cta-av-pedidos') === null ? S.prefs.email_pedidos : !!chk('cta-av-pedidos') };
 const datos = { full_name: nombre, locality: val('cta-localidad') || null, phone: val('cta-telefono') || null, perfil: S.perfil, onboarding_at: new Date().toISOString() };
 if (val('cta-rubro') !== null) datos.rubro_habitual = val('cta-rubro') || null;
 if (val('cta-matricula') !== null) datos.matricula = val('cta-matricula') || null;
 if (val('cta-colegio') !== null) datos.colegio = val('cta-colegio') || null;
 if (val('cta-categoria') !== null) datos.categoria_uocra = val('cta-categoria') || null;
 if (val('cta-origen')) datos.referral_source = val('cta-origen');
 if (val('cta-apodo') !== null) datos.public_nickname = val('cta-apodo') || null;
 const NUEVAS = ['k_gastos_generales', 'k_beneficio', 'k_iibb', 'k_iva'];
 if (kNuevo !== undefined) {
 datos.k_gastos_generales = kNuevo ? kNuevo.gastosGenerales : null; datos.k_beneficio = kNuevo ? kNuevo.beneficio : null;
 datos.k_iibb = kNuevo ? kNuevo.iibb : null; datos.k_iva = kNuevo ? kNuevo.iva : null;
 }
 if (chk('cta-ficha') !== null) S.ficha = chk('cta-ficha');
 const trabaja = S.perfil === 'oficio' || S.perfil === 'profesional';
 const proveedor = S.perfil === 'materiales' || (trabaja && S.ficha);
 // Rol: proveedor si vende o presta servicios; si no, queda como estaba (nunca se baja a un proveedor)
 const rol = proveedor ? 'provider' : (p.role === 'provider' || p.role === 'admin' ? null : 'user');
 S.guardando = true; S.error = ''; render();
 try {
 if (rol && (rol !== p.role || p.role_confirmed === false)) {
 const { error } = await ST.supabaseClient.rpc('perfil_elegir_rol', { p_rol: rol });
 if (error) throw error;
 }
 let { error: e1 } = await ST.supabaseClient.from('profiles').update(datos).eq('id', ST.authState.user.id);
 if (e1 && ['PGRST204', '42703'].includes(e1.code) && NUEVAS.some(k => k in datos)) {
 // sin la migración 052: se guarda todo menos el Factor K
 NUEVAS.forEach(k => delete datos[k]);
 ({ error: e1 } = await ST.supabaseClient.from('profiles').update(datos).eq('id', ST.authState.user.id));
 if (!e1) ST.showToast('Tu Factor K todavía no se puede guardar: falta una actualización del sitio.');
 }
 if (e1 && ['PGRST204', '42703', '23514'].includes(e1.code)) {
 // sin la migración 048: perfiles y columnas de antes
 const viejo = { ...datos, perfil: S.perfil === 'oficio' ? (S.ficha ? 'servicios' : 'tecnico') : S.perfil === 'profesional' ? (S.ficha ? 'servicios' : 'tecnico') : S.perfil };
 delete viejo.colegio; delete viejo.categoria_uocra;
 ({ error: e1 } = await ST.supabaseClient.from('profiles').update(viejo).eq('id', ST.authState.user.id));
 }
 if (e1) throw e1;
 if (kNuevo && typeof kNuevo === 'object' && 'k_gastos_generales' in datos) {
 try {
 const lista = await Perfil.listarK(true);
 if (Perfil.hayVariosK()) { const pred = lista.find(r => r.predeterminado); await Perfil.guardarKConNombre(pred ? pred.nombre : 'Mi Factor K', kNuevo, { predeterminado: true }); }
 } catch (err) { console.warn('[NEXOBRA] Factor K con nombre:', err); }
 }
 const { error: e2 } = await ST.supabaseClient.from('avisos_prefs').upsert({ user_id: ST.authState.user.id, ...prefs }, { onConflict: 'user_id' });
 if (e2) throw e2;
 } catch (err) {
 S.guardando = false; S.error = 'No se pudo guardar. Probá de nuevo en un rato.'; console.error('[NEXOBRA] cuenta:', err); render(); return;
 }
 const eraPendiente = S.pendiente;
 S.guardando = false; S.pendiente = false; S.prefs = prefs;
 S.perfilDB = S.perfil; // (08/12) desde ahora, cambiarlo pasa por revisión
 await cargarPedidoTipo();
 await Auth.refreshAuthUI();
 if (proveedor && eraPendiente) {
 ST.showToast('¡Listo! Ahora cargá la ficha de tu ' + (S.perfil === 'materiales' ? 'comercio.' : 'trabajo.'));
 window.nexoBraApp?.switchView?.('provider');
 } else if (eraPendiente) {
 ST.showToast('¡Listo! Ya podés usar NEXOBRA.');
 window.nexoBraApp?.switchView?.(S.volverA || 'home');
 } else {
 ST.showToast('Guardamos los cambios.');
 render();
 }
}

async function completarDespues() {
 await ST.supabaseClient.from('profiles').update({ onboarding_at: new Date().toISOString() }).eq('id', ST.authState.user.id);
 S.pendiente = false;
 window.nexoBraApp?.switchView?.(S.volverA || 'home');
}

function onClick(e) {
 const av = e.target.closest('[data-avatar]');
 if (av) { const k = av.dataset.avatar; cambiarAvatar(k === 'iniciales' ? 'iniciales' : 'icono', k === 'iniciales' ? null : k); return; }
 const b = e.target.closest('[data-cta]');
 if (!b) return;
 if (b.dataset.cta === 'despues') completarDespues();
 if (b.dataset.cta === 'acceso') pedirAcceso();
 if (b.dataset.cta === 'login') { Auth.showAuthTab('login'); Auth.openAuthModal(); }
 if (b.dataset.cta === 'quitar-foto') cambiarAvatar('iniciales', null);
 if (b.dataset.cta === 'tipo-pedir') { S.pidiendoTipo = true; keepAndRender(); return; }
 if (b.dataset.cta === 'tipo-cerrar') { S.pidiendoTipo = false; keepAndRender(); return; }
 if (b.dataset.cta === 'tipo-enviar') { pedirCambioTipo(); return; }
 if (b.dataset.cta === 'tipo-cancelar') { cancelarCambioTipo(); return; }
 const [acc, id] = b.dataset.cta.split(':');
 if (['k-usar', 'k-borrar', 'k-guardar'].includes(acc)) accionK(acc, id);
}
/** (01/12) Elegir ícono o iniciales, o quitar la foto. */
async function cambiarAvatar(tipo, valor) {
 try {
 await Perfil.guardarAvatar(tipo, valor);
 ST.showToast(tipo === 'iniciales' ? 'Listo: usás tus iniciales.' : 'Avatar actualizado.');
 keepAndRender();
 } catch (err) { ST.showToast(err.message); }
}
async function subirFotoPerfil(input) {
 const file = input.files && input.files[0];
 if (!file) return;
 const lbl = document.querySelector('.perfil-subir');
 if (lbl) lbl.textContent = 'Subiendo…';
 try {
 await Perfil.subirFoto(file);
 ST.showToast('Foto actualizada.');
 } catch (err) { ST.showToast(err.message); }
 keepAndRender();
}
function onChange(e) {
 if (e.target.id === 'perfil-foto-input') { subirFotoPerfil(e.target); return; }
 if (e.target.name === 'cta-perfil') {
 // se conserva lo que ya escribió antes de redibujar
 const p = ST.authState.profile || (ST.authState.profile = {});
 ['full_name:cta-nombre', 'locality:cta-localidad', 'phone:cta-telefono', 'rubro_habitual:cta-rubro', 'matricula:cta-matricula', 'colegio:cta-colegio', 'categoria_uocra:cta-categoria', 'public_nickname:cta-apodo', 'k_gastos_generales:cta-k-gg', 'k_beneficio:cta-k-ben', 'k_iibb:cta-k-iibb', 'k_iva:cta-k-iva'].forEach(par => { const [k, id] = par.split(':'); const v = val(id); if (v !== null) p[k] = v; });
 const f = chk('cta-ficha'); if (f !== null) S.ficha = f;
 // el rubro de un perfil no vale para el otro
 if ((e.target.value === 'oficio') !== esRubroOficio(p.rubro_habitual)) p.rubro_habitual = '';
 const m = chk('cta-av-mis'); if (m !== null) S.prefs.email_mis_trabajos = m;
 const q = chk('cta-av-pedidos'); if (q !== null) S.prefs.email_pedidos = q;
 S.perfil = e.target.value;
 if (S.perfil === 'materiales') S.ficha = true;
 render();
 }
 if (e.target.id === 'cta-ficha') { S.ficha = e.target.checked; keepAndRender(); }
}
function keepAndRender() {
 const p = ST.authState.profile || (ST.authState.profile = {});
 ['full_name:cta-nombre', 'locality:cta-localidad', 'phone:cta-telefono', 'rubro_habitual:cta-rubro', 'matricula:cta-matricula', 'colegio:cta-colegio', 'categoria_uocra:cta-categoria', 'public_nickname:cta-apodo', 'k_gastos_generales:cta-k-gg', 'k_beneficio:cta-k-ben', 'k_iibb:cta-k-iibb', 'k_iva:cta-k-iva'].forEach(par => { const [k, id] = par.split(':'); const v = val(id); if (v !== null) p[k] = v; });
 const m = chk('cta-av-mis'); if (m !== null) S.prefs.email_mis_trabajos = m;
 const q = chk('cta-av-pedidos'); if (q !== null) S.prefs.email_pedidos = q;
 render();
}
