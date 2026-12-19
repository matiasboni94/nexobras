// NEXOBRA - trabajos.js
// ============================================================================
// (24/11) "PEDÍ PRESUPUESTO". Un vecino publica un trabajo
// cerrado (vereda, contrapiso, revoque, pintura...) con sus medidas. El precio
// de referencia sale de las APU del mes. Los prestadores de servicios aprobados
// ofertan un % por encima o por debajo de esa referencia. El vecino compara
// precio, plazo, reseñas y sellos, y elige.
// Base de datos: migración 045 (tablas trabajos / trabajo_ofertas y sus RPC).
// (07/12, migración 064) El vecino ya no ve la referencia: la ve el prestador como
// guía y oferta el precio que quiera, entre un piso y un techo (40 % y 400 % de la
// referencia, configurables). El vecino puede sumar hasta 5 fotos. Abierto a todos.
// La composición de cada trabajo con APU es un borrador: a validar por Matías.
// (07/12, migración 066) Más flexible: la persona escribe qué necesita y le
// sugerimos el trabajo; si no está en la lista, lo pide como "otro trabajo" del
// rubro (sin referencia). Cómo se mide y qué foto sirve, por trabajo. Si compra
// los materiales, ve la lista aproximada (APU) y la pasa a la Calculadora para
// pedir precio a comercios. El vecino compara más barata, promedio y más cara.
// ============================================================================
import * as Apu from './apu.js';
import * as Resenas from './resenas.js'; // (09/12) calificación con criterios y fotos
import * as Auth from './auth.js';
import * as ST from './state.js';
import * as Ver from './verificacion.js';
import * as Push from './push.js'; // (07/12) notificaciones push (migración 068) // (01/12) publicar y ofertar piden perfil verificado (migración 054)

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const f = (n, d = 1) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (n) => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const MAX_FOTOS = 5;
const SERVICIO_TXT = { general: 'obra general', albanileria: 'albañilería', colocador: 'pisos y revestimientos', pintura: 'pintura', techos: 'techos',
 carpinteria: 'carpintería', seco: 'construcción en seco', plomeria_gas: 'plomería y gas', electricidad: 'electricidad', herreria: 'herrería' };
// (07/12) Calificación de las dos partes, atada al pedido (migración 065)
function formCalif(trabajoId, aQuien, ejemplo) {
 // (09/12) El vecino califica con criterios y fotos (js/resenas.js); queda en la ficha del prestador. Se llena después de render().
 if (aQuien === 'al que hizo el trabajo') return `<div class="trb-calif trb-calif-rs" data-rs-trabajo="${esc(trabajoId)}"></div>`;
 const c = S.calif[trabajoId] || { r: 0, txt: '' };
 return `<div class="trb-calif"><p><b>Calificá ${esc(aQuien)}</b> <small class="trb-muted">(queda como trabajo concretado por NEXOBRA)</small></p>
 <div class="trb-estrellas" role="radiogroup" aria-label="Calificación">${[1, 2, 3, 4, 5].map(n => `<button type="button" role="radio" aria-checked="${c.r === n}" aria-label="${n} ${n === 1 ? 'estrella' : 'estrellas'}" class="${n <= c.r ? 'on' : ''}" data-trb="estrella:${trabajoId}|${n}">★</button>`).join('')}</div>
 <textarea rows="2" maxlength="500" data-trb-calif="${trabajoId}" placeholder="${esc(ejemplo)} (opcional)">${esc(c.txt)}</textarea>
 <button type="button" class="btn-computo" data-trb="calificar:${trabajoId}"${c.r ? '' : ' disabled'}>Enviar calificación</button></div>`;
}

// Trabajos cerrados. apus: [id de APU, cantidad de APU por unidad del trabajo
// (o función de las medidas)]. oficio: palabras para reconocer el rubro del
// prestador (se comparan con el nombre de su categoría).
const ALB = ['albañil', 'albañiler', 'construc', 'maestro mayor', 'mmo', 'obra'];
const TRABAJOS = [
 { id: 'vereda', nombre: 'Vereda de hormigón', grupo: 'Albañilería', oficio: ALB, unidad: 'm²',
 medidas: [['largo', 'Largo', 'm', 10], ['ancho', 'Ancho', 'm', 1.5]], cant: m => m.largo * m.ancho,
 apus: [[12, 1], [28, 2], [29, 1]],
 incluye: 'Limpieza y nivelación del terreno, contrapiso de hormigón (dos capas de 5 cm) y carpeta alisada.',
 noIncluye: 'Demoler la vereda vieja, rampas, cordón, raíces ni retiro de escombros.' },
 { id: 'contrapiso', nombre: 'Contrapiso', grupo: 'Albañilería', oficio: ALB, unidad: 'm²',
 medidas: [['largo', 'Largo', 'm', 4], ['ancho', 'Ancho', 'm', 3]], cant: m => m.largo * m.ancho,
 apus: [[28, 1]], incluye: 'Contrapiso de hormigón pobre de 5 cm.', noIncluye: 'Relleno y compactación del suelo, film ni carpeta.' },
 { id: 'carpeta', nombre: 'Carpeta hidrófuga', grupo: 'Albañilería', oficio: ALB, unidad: 'm²',
 medidas: [['largo', 'Largo', 'm', 4], ['ancho', 'Ancho', 'm', 3]], cant: m => m.largo * m.ancho,
 apus: [[29, 1]], incluye: 'Carpeta de 2 cm con hidrófugo.', noIncluye: 'El contrapiso de abajo ni el piso.' },
 { id: 'piso-ceramico', nombre: 'Piso cerámico', grupo: 'Albañilería', oficio: [...ALB, 'coloca'], unidad: 'm²',
 medidas: [['largo', 'Largo', 'm', 4], ['ancho', 'Ancho', 'm', 3]], cant: m => m.largo * m.ancho,
 apus: [[36, 1], [77, m => 2 * (m.largo + m.ancho) / (m.largo * m.ancho)]],
 incluye: 'Colocación del piso cerámico con su pegamento y zócalos en todo el perímetro.', noIncluye: 'Contrapiso ni carpeta (piden aparte).' },
 { id: 'revoque-int', nombre: 'Revoque interior', grupo: 'Albañilería', oficio: ALB, unidad: 'm²',
 medidas: [['superficie', 'Superficie de pared', 'm²', 30]], cant: m => m.superficie,
 apus: [[32, 1]], incluye: 'Revoque grueso y fino en paredes interiores.', noIncluye: 'Pintura ni reparación de grietas grandes.' },
 { id: 'revoque-ext', nombre: 'Revoque exterior', grupo: 'Albañilería', oficio: ALB, unidad: 'm²',
 medidas: [['superficie', 'Superficie de pared', 'm²', 30]], cant: m => m.superficie,
 apus: [[31, 1]], incluye: 'Revoque completo exterior con hidrófugo.', noIncluye: 'Andamios de más de un piso ni pintura.' },
 { id: 'pared-18', nombre: 'Pared de ladrillo hueco 18', grupo: 'Albañilería', oficio: ALB, unidad: 'm²',
 medidas: [['largo', 'Largo', 'm', 5], ['alto', 'Alto', 'm', 2.6]], cant: m => m.largo * m.alto,
 apus: [[10, 1]], incluye: 'Mampostería de ladrillo cerámico hueco 18 con su mortero.', noIncluye: 'Fundación, encadenados, revoques ni aberturas.' },
 { id: 'revest-bano', nombre: 'Revestimiento de baño', grupo: 'Albañilería', oficio: [...ALB, 'coloca'], unidad: 'm²',
 medidas: [['superficie', 'Superficie a revestir', 'm²', 15]], cant: m => m.superficie,
 apus: [[45, 1]], incluye: 'Azulejos colocados con pegamento y pastina.', noIncluye: 'Sacar el revestimiento viejo, griferías ni sanitarios.' },
 { id: 'pintura-int', nombre: 'Pintura interior', grupo: 'Pintura', oficio: ['pint'], unidad: 'm²',
 medidas: [['superficie', 'Superficie de pared y techo', 'm²', 60]], cant: m => m.superficie,
 apus: [[33, 1]], incluye: 'Látex interior a dos manos con fijador.', noIncluye: 'Enduído total ni arreglos de revoque.' },
 { id: 'pintura-ext', nombre: 'Pintura exterior', grupo: 'Pintura', oficio: ['pint'], unidad: 'm²',
 medidas: [['superficie', 'Superficie de pared', 'm²', 40]], cant: m => m.superficie,
 apus: [[34, 1]], incluye: 'Látex exterior a dos manos.', noIncluye: 'Andamios de más de un piso ni hidrolavado.' },
 { id: 'techo-chapa', nombre: 'Cambio de chapas del techo', grupo: 'Techos', oficio: ['tech', 'zingu', 'chap'], unidad: 'm²',
 medidas: [['superficie', 'Superficie de techo', 'm²', 50]], cant: m => m.superficie,
 apus: [[24, 1]], incluye: 'Chapas nuevas colocadas sobre la estructura existente.', noIncluye: 'Cambiar la estructura, aislación ni cielorraso.' },
 { id: 'canaletas', nombre: 'Canaletas y bajadas', grupo: 'Techos', oficio: ['tech', 'zingu', 'chap'], unidad: 'ml',
 medidas: [['largo', 'Largo de canaleta', 'm', 12], ['bajadas', 'Bajadas (de 3 m)', 'un', 2]], cant: m => m.largo,
 apus: [[38, 1], [46, m => (m.bajadas * 3) / m.largo]], incluye: 'Canaleta de chapa y caños de bajada de 3 m.', noIncluye: 'Desagüe enterrado hasta la calle.' },
 { id: 'cielorraso', nombre: 'Cielorraso de machimbre', grupo: 'Carpintería', oficio: ['carpint', 'madera', 'seco', 'durl'], unidad: 'm²',
 medidas: [['largo', 'Largo', 'm', 4], ['ancho', 'Ancho', 'm', 3]], cant: m => m.largo * m.ancho,
 apus: [[25, 1]], incluye: 'Machimbre colocado bajo la estructura.', noIncluye: 'Barniz (se pide aparte) ni aislación.' }
];
const tipoDe = (id) => TRABAJOS.find(t => t.id === id);

// (07/12, Q02) Pedido más flexible: la persona escribe con sus palabras y le
// sugerimos el trabajo (o "otro trabajo" del rubro). Por cada trabajo: cómo se
// mide, qué foto sirve y qué detalle le ayuda al prestador.
const GUIA = {
 vereda: { claves: ['vereda', 'acera', 'entrada del auto', 'entrada de auto', 'camino', 'patio de hormigon'], medir: 'Largo del frente por el ancho de la vereda. Si tiene partes de distinto ancho, medí cada rectángulo y sumalos.', foto: 'Una foto de la vereda de lejos, que se vea todo el frente, y una del estado del suelo.', detalle: 'Ej: la vereda vieja ya está sacada, hay que dejar entrada para el auto…' },
 contrapiso: { claves: ['contrapiso', 'contra piso', 'base del piso', 'hormigon pobre', 'nivelar el piso', 'piso de tierra'], medir: 'Largo por ancho del ambiente, de pared a pared. Si tiene forma de L, dividilo en dos rectángulos y sumalos.', foto: 'Una foto del ambiente como está hoy (tierra, escombro, piso viejo).', detalle: 'Ej: es para un dormitorio, el suelo ya está compactado…' },
 carpeta: { claves: ['carpeta', 'alisado', 'hidrofug', 'nivelacion'], medir: 'Largo por ancho del ambiente, de pared a pared.', foto: 'Una foto del contrapiso como está hoy.', detalle: 'Ej: va abajo de un piso cerámico, el contrapiso ya está hecho…' },
 'piso-ceramico': { claves: ['piso', 'ceramic', 'porcelanat', 'baldosa', 'zocalo', 'embaldos', 'colocar piso', 'poner piso'], medir: 'Largo por ancho del ambiente, de pared a pared. Los zócalos los calculamos solos con el perímetro.', foto: 'Una foto del piso como está hoy y, si ya lo compraste, una de la caja del piso.', detalle: 'Ej: porcelanato 60×60 que ya compré, hay que sacar el piso viejo…' },
 'revoque-int': { claves: ['revoc', 'revoque', 'reboc', 'grueso y fino', 'enlucid', 'interior', 'adentro', 'pieza', 'habitacion'], medir: 'Largo por alto de cada pared y sumalas. Descontá las puertas y ventanas (ancho por alto de cada una).', foto: 'Una foto de la pared de lejos y una de cerca: que se vea si hay grietas, humedad o ladrillo a la vista.', detalle: 'Ej: pared nueva de ladrillo hueco, sin revocar; tiene una mancha de humedad abajo…' },
 'revoque-ext': { claves: ['revoque exterior', 'revocar el frente', 'frente', 'fachada', 'afuera', 'exterior', 'medianera'], medir: 'Largo por alto de cada pared de afuera y sumalas. Descontá puertas y ventanas.', foto: 'Una foto de la pared de afuera de lejos y una de cerca. Contanos si hay que trabajar en altura.', detalle: 'Ej: es el frente de la casa, hay que hacer andamio porque es alto…' },
 'pared-18': { claves: ['pared', 'muro', 'levantar', 'ladrillo', 'mamposter', 'tabique', 'cerrar'], medir: 'Largo por alto de la pared nueva. Descontá los huecos de puertas y ventanas.', foto: 'Una foto del lugar donde va la pared.', detalle: 'Ej: cerrar la galería para hacer una pieza, ya hay contrapiso…' },
 'revest-bano': { claves: ['azulejo', 'revestimiento', 'revestir', 'pared del bano', 'pared de la cocina'], medir: 'Ancho por alto de cada pared que lleva revestimiento (hasta donde llega) y sumalas, sin la puerta ni la ventana.', foto: 'Una foto de cada pared del baño o la cocina como está hoy.', detalle: 'Ej: azulejo 30×60 hasta el techo en la ducha y a 1,20 m en el resto…' },
 'pintura-int': { claves: ['pint', 'latex', 'interior', 'adentro', 'pieza', 'habitacion', 'cielorraso pintado'], medir: 'Paredes: largo por alto de cada una; techo: largo por ancho. Sumá todo y descontá puertas y ventanas grandes.', foto: 'Una foto de las paredes con buena luz: que se vea si hay humedad, manchas o pintura que se sale.', detalle: 'Ej: 2 piezas y el living, paredes y techo, colores claros…' },
 'pintura-ext': { claves: ['pintura exterior', 'pintar el frente', 'pintar afuera', 'frente', 'fachada', 'exterior', 'afuera', 'rejas'], medir: 'Largo por alto de cada pared de afuera y sumalas, sin puertas ni ventanas.', foto: 'Una foto del frente de lejos y una de cerca de la pintura vieja.', detalle: 'Ej: frente y una medianera, la pintura vieja se está saliendo…' },
 'techo-chapa': { claves: ['chapa', 'techo', 'gotera', 'cubierta', 'zinc', 'se llueve'], medir: 'Largo por ancho del techo, con los aleros. Si no podés subir, medí la casa desde abajo y sumale lo que sobresalen los aleros.', foto: 'Una foto del techo desde afuera y, si hay goteras, una de adentro donde gotea.', detalle: 'Ej: chapa sinusoidal oxidada, la estructura de madera está bien…' },
 canaletas: { claves: ['canaleta', 'bajada', 'cano de lluvia', 'desague pluvial', 'agua de lluvia', 'rebalsa'], medir: 'El largo del borde del techo donde va la canaleta, y cuántas bajadas querés.', foto: 'Una foto del borde del techo donde va la canaleta.', detalle: 'Ej: la canaleta vieja está rota y rebalsa cuando llueve fuerte…' },
 cielorraso: { claves: ['cielorraso', 'cielo raso', 'machimbre', 'techo de adentro', 'forrar el techo'], medir: 'Largo por ancho de cada ambiente y sumalos.', foto: 'Una foto del techo de adentro como está hoy.', detalle: 'Ej: machimbre de pino en 2 piezas, la estructura ya está…' }
};
// "Otro trabajo": rubros y palabras que los delatan
const SERV_OTRO = ['albanileria', 'colocador', 'pintura', 'techos', 'carpinteria', 'seco', 'plomeria_gas', 'electricidad', 'herreria', 'general'];
const RUBRO_CLAVES = {
 electricidad: ['enchufe', 'toma', 'luz', 'electric', 'cable', 'tablero', 'disyuntor', 'termica', 'lampara', 'ventilador de techo', 'corto'],
 plomeria_gas: ['cano', 'perdida', 'agua', 'canilla', 'griferia', 'inodoro', 'sanitario', 'calefon', 'termotanque', 'gas', 'cloaca', 'destap', 'pileta', 'tanque', 'ducha', 'pozo'],
 herreria: ['reja', 'porton', 'herrer', 'soldar', 'baranda', 'metalic', 'escalera de hierro'],
 carpinteria: ['puerta', 'ventana', 'mueble', 'placard', 'madera', 'carpinter', 'alacena', 'deck', 'pergola'],
 seco: ['durlock', 'placa de yeso', 'construccion en seco', 'steel', 'tabique de placa'],
 pintura: ['pint', 'latex', 'barniz', 'impermeabiliz'],
 techos: ['techo', 'chapa', 'gotera', 'membrana', 'teja', 'zingu', 'se llueve'],
 colocador: ['porcelanato', 'ceramic', 'piso', 'revestimiento', 'azulejo'],
 albanileria: ['albanil', 'pared', 'revoque', 'revoc', 'contrapiso', 'vereda', 'hormigon', 'ladrillo', 'fisura', 'grieta', 'humedad', 'demoler', 'romper', 'ampliar', 'pieza nueva', 'obra']
};
const normaliza = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ñ/g, 'n');
/** Qué trabajo (o rubro) parece ser lo que escribió: { trabajos: [mejores primero], servicio } */
function detectar(texto) {
 const q = ' ' + normaliza(texto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
 const pesa = (claves) => claves.reduce((n, c) => n + (q.includes(normaliza(c)) ? (c.includes(' ') ? 3 : 2) : 0), 0);
 let servicio = null, mejor = 0;
 for (const [sv, claves] of Object.entries(RUBRO_CLAVES)) { const n = pesa(claves); if (n > mejor) { mejor = n; servicio = sv; } }
 // un trabajo de otro rubro solo aparece si pesa al menos tanto como el rubro detectado
 const RUBROS_GRUPO = { 'Albañilería': ['albanileria', 'colocador', 'general'], Pintura: ['pintura'], Techos: ['techos'], 'Carpintería': ['carpinteria', 'seco'] };
 const trabajos = TRABAJOS.map(t => ({ t, n: pesa(GUIA[t.id].claves) + (q.includes(normaliza(t.nombre)) ? 4 : 0) }))
 .filter(x => x.n > 0 && (!servicio || (RUBROS_GRUPO[x.t.grupo] || []).includes(servicio) || x.n >= mejor))
 .sort((a, b) => b.n - a.n).map(x => x.t);
 return { trabajos, servicio };
}
const OTRO_UNIDADES = [['gl', 'Trabajo completo'], ['m²', 'Metros cuadrados (m²)'], ['ml', 'Metros lineales (m)'], ['un', 'Unidades']];
const LOCALIDADES = ['Oberá', 'Posadas', 'Leandro N. Alem', 'Campo Viera', 'Aristóbulo del Valle', 'Otra'];

const S = {
 tab: 'pedir', tipo: 'vereda', tipoOk: false, paso: 1, medidas: {}, q: '', verTodos: false, servicio: 'albanileria', otroCant: '1', otroUnidad: 'gl', materiales: 'prestador', localidad: 'Oberá', barrio: '', descripcion: '', publicando: false,
 fotos: [], urls: {},
 servicios: null, resenas: {}, calif: {}, califRs: {}, avisoMail: null, pushEstado: null, pushPrefs: { pedidos: false, mis_trabajos: false }, pushExplica: '', pushMotivo: '', pushActivando: false, // (07/12) servicios del prestador, reseñas ya hechas por mí (por pedido) y borradores de calificación // (07/12) fotos elegidas para el pedido (File + vista previa) y links firmados de las fotos guardadas
 mios: null, abierto: '', ofertas: {}, nOfertas: {},
 paraOfertar: null, misOfertas: null, prestador: undefined, rubroPrestador: '', filtro: 'mio', borradores: {}, errorOfertar: ''
};
let listo = false;

// ---------------------------------------------------------------------------
// Precio de referencia con las APU del mes
// ---------------------------------------------------------------------------
function medidasDe(T) {
 const m = {};
 T.medidas.forEach(([k, , , def]) => { const v = Number(S.medidas[`${T.id}.${k}`]); m[k] = Number.isFinite(v) && v > 0 ? v : def; });
 return m;
}
function referencia(T, m, materiales = S.materiales) {
 const cant = T.cant(m);
 let mat = 0, mo = 0, eq = 0;
 const detalle = [];
 for (const [apuId, fac] of T.apus) {
 const q = cant * (typeof fac === 'function' ? fac(m) : fac);
 if (!(q > 0)) continue;
 let b;
 try { b = Apu.calcItemBreakdown(Apu.buildBudgetItem(apuId, q)); } catch (e) { return { falta: apuId }; }
 mat += b.materialesCost; mo += b.manoObraCost; eq += b.equiposCost;
 const task = (ST.apuCatalogState.tasks || []).find(t => t.id === apuId);
 detalle.push({ apu_id: apuId, cantidad: Math.round(q * 100) / 100, nombre: task ? task.nombre : `APU ${apuId}`, unidad: task ? task.unidad : '' });
 }
 const manoObra = mo + eq, total = materiales === 'vecino' ? manoObra : mat + manoObra;
 return { cant, materialesCost: mat, manoObra, total, detalle };
}

// ---------------------------------------------------------------------------
// Carga y render
// ---------------------------------------------------------------------------
export async function loadTrabajosView() {
 const root = document.getElementById('trabajos-root');
 if (!root) return;
 if (!root.dataset.listo) {
 root.dataset.listo = '1';
 root.addEventListener('click', onClick);
 root.addEventListener('input', onInput);
 root.addEventListener('change', onChange);
 root.addEventListener('click', (e) => { const sm = e.target.closest('details[data-trb-todos] > summary'); if (sm) S.verTodos = !sm.parentElement.open; });
 }
 if (!ST.apuCatalogState.loaded) {
 root.innerHTML = '<p class="trb-muted">Cargando los precios de referencia…</p>';
 try { await Apu.loadApuCatalog(); } catch (e) { /* se informa abajo */ }
 }
 listo = true;
 render();
 if (ST.authState.user) { cargarMios(); cargarPrestador(); cargarPrefsPush(); }
}

function render() {
 const root = document.getElementById('trabajos-root');
 if (!root || !listo) return;
 const logueado = !!ST.authState.user;
 const TABS = [['pedir', 'Pedir presupuesto'], ['mios', 'Mis pedidos'], ['ofertar', 'Pedidos para ofertar']];
 const tabs = `<div class="trb-tabs" role="tablist" aria-label="Pedí presupuesto">${TABS.map(([k, n]) => `<button type="button" role="tab" class="trb-tab${S.tab === k ? ' on' : ''}" aria-selected="${S.tab === k}" data-trb="tab:${k}">${esc(n)}${k === 'mios' && S.mios && S.mios.length ? ` <span class="trb-cuenta">${S.mios.length}</span>` : ''}</button>`).join('')}</div>`;
 let cuerpo = '';
 if (S.tab === 'pedir') cuerpo = vistaPedir();
 else if (!logueado) cuerpo = `<div class="trb-vacio"><p>Para ver tus pedidos y ofertas tenés que iniciar sesión.</p><button type="button" class="btn-computo" data-trb="login:1">Ingresar o crear cuenta</button></div>`;
 else if (S.tab === 'mios') cuerpo = vistaMios();
 else cuerpo = vistaOfertar();
 root.innerHTML = `
 <div class="trb-head">
 <div><h2 class="catalog-title">Pedí presupuesto</h2>
 <p class="catalog-subtitle">Publicá el trabajo que necesitás con sus medidas y fotos, y los prestadores de tu zona te mandan su precio. Comparás precio, plazo y reseñas, y elegís.</p></div>
 </div>
 ${tabs}
 ${cuerpo}`;
 montarCalifs(root);
}

// (09/12) Calificación del vecino con criterios, fotos y texto (migración 072; sin ella, como antes)
function montarCalifs(root) {
 root.querySelectorAll('[data-rs-trabajo]').forEach(host => {
 const id = host.dataset.rsTrabajo;
 const st = S.califRs[id] || (S.califRs[id] = Resenas.nuevoForm('services'));
 const pintarUno = () => {
 host.innerHTML = `<p><b>¿Cómo te fue con el que hizo el trabajo?</b> <small class="trb-muted">(tu opinión queda en su ficha como trabajo concretado por NEXOBRA)</small></p>`
 + Resenas.formHtml(st, { idBase: 'trb-' + id.slice(0, 8), boton: 'Enviar calificación' });
 };
 pintarUno();
 Resenas.engancharForm(host, st, { onCambio: pintarUno, onEnviar: () => calificarV2(id, pintarUno) });
 });
}
async function calificarV2(id, repintar) {
 const st = S.califRs[id];
 if (!st || st.enviando) return;
 if (!Resenas.formCompleto(st)) { ST.showToast('Completá la nota general y los 4 criterios.'); return; }
 st.enviando = true; repintar();
 let subidas = { rutas: [], nuevas: [] };
 try { if (st.fotos.length) subidas = await Resenas.subirFotos(st); }
 catch (err) { subidas = null; }
 const args = { p_trabajo: id, p_rating: st.general, p_comentario: st.txt.trim() || null };
 let { error } = subidas
 ? await ST.supabaseClient.rpc('trabajo_resenar_v2', { ...args, p_criterios: Resenas.criteriosDe(st), p_fotos: subidas.rutas })
 : { error: { message: 'trabajo_resenar_v2' } };
 if (error && /trabajo_resenar_v2|function|schema cache/i.test(error.message || '')) {
 // Sin la 072: se guarda como antes (estrellas y comentario), sin criterios ni fotos
 if (subidas && subidas.nuevas.length) ST.supabaseClient.storage.from('resenas').remove(subidas.nuevas).catch(() => {});
 ({ error } = await ST.supabaseClient.rpc('trabajo_resenar', args));
 } else if (error && subidas && subidas.nuevas.length) {
 ST.supabaseClient.storage.from('resenas').remove(subidas.nuevas).catch(() => {});
 }
 st.enviando = false;
 if (error) { repintar(); ST.showToast(/trabajo_resenar/.test(error.message || '') ? 'Falta correr la migración 065.' : errTxt(error, 'enviar la calificación')); return; }
 st.fotos.forEach(f => { if (f.blob) URL.revokeObjectURL(f.url); });
 delete S.califRs[id];
 S.resenas[id] = true;
 ST.showToast('¡Gracias por calificar! Tu opinión ya se ve en su ficha.');
 render();
}

const ICO_INFO = '<svg class="nx-aviso-ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.3v.2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const avisoInfo = (html) => `<div class="nx-aviso nx-aviso-info nx-aviso-chico" role="note">${ICO_INFO}<div>${html}</div></div>`;
const esOtro = () => S.tipo === 'otro';
/** Datos del pedido según lo elegido: un trabajo de la lista o "otro trabajo" del rubro. */
function pedidoActual() {
 if (esOtro()) {
 const cant = Number(String(S.otroCant).replace(',', '.'));
 const u = OTRO_UNIDADES.find(x => x[0] === S.otroUnidad) ? S.otroUnidad : 'gl';
 return { otro: true, nombre: `Otro trabajo de ${SERVICIO_TXT[S.servicio] || 'obra'}`, unidad: u, cant: Number.isFinite(cant) && cant > 0 ? cant : 1 };
 }
 const T = tipoDe(S.tipo) || TRABAJOS[0], m = medidasDe(T), R = referencia(T, m);
 return { otro: false, T, m, R, nombre: T.nombre, unidad: T.unidad, cant: R.cant };
}
const EJEMPLOS = ['Hacer una vereda', 'Revocar una pared', 'Pintar la casa por dentro', 'Cambiar las chapas del techo', 'Poner piso cerámico', 'Arreglar una pérdida de agua'];
function sugerencias() {
 const q = S.q.trim();
 if (q.length < 3) return `<p class="trb-chico trb-muted">Por ejemplo:</p><div class="trb-ejemplos">${EJEMPLOS.map(e => `<button type="button" class="trb-ejemplo" data-trb="ejemplo:${esc(e)}">${esc(e)}</button>`).join('')}</div>`;
 const { trabajos, servicio } = detectar(q);
 const elegido = (on) => on ? ' on' : '';
 const filas = trabajos.slice(0, 3).map(t => `<button type="button" class="trb-opcion${elegido(!esOtro() && t.id === S.tipo && S.tipoOk)}" data-trb="tipo:${t.id}"><b>${esc(t.nombre)}</b><small>${esc(t.grupo)} · se mide por ${esc(t.unidad)}</small><span aria-hidden="true">›</span></button>`).join('');
 const sv = servicio || (trabajos.length ? null : 'general');
 const otro = sv ? `<button type="button" class="trb-opcion trb-opcion-otro${elegido(esOtro() && S.servicio === sv && S.tipoOk)}" data-trb="otro:${sv}"><b>${trabajos.length ? 'Es otra cosa' : 'Pedirlo igual'} · ${esc(SERVICIO_TXT[sv][0].toUpperCase() + SERVICIO_TXT[sv].slice(1))}</b><small>Lo describís con tus palabras en el paso siguiente</small><span aria-hidden="true">›</span></button>` : '';
 return `<p class="trb-chico">${trabajos.length ? '<b>¿Es alguno de estos?</b> Tocá el que corresponde:' : '<b>No lo tenemos en la lista</b>, pero lo podés pedir igual:'}</p>
 <div class="trb-opciones">${filas}${otro}</div>
 <button type="button" class="casa-link trb-ver-rubros" data-trb="verrubros:1">${S.verTodos ? 'Ocultar los rubros' : 'No es ninguno · elegir el rubro'}</button>
 ${S.verTodos ? `<div class="trb-rubros">${SERV_OTRO.map(x => `<button type="button" class="trb-ejemplo" data-trb="otro:${x}">${esc(SERVICIO_TXT[x][0].toUpperCase() + SERVICIO_TXT[x].slice(1))}</button>`).join('')}</div>` : ''}`;
}
function materialesPara(T, m) {
 const cant = T.cant(m), items = [];
 for (const [apuId, fac] of T.apus) {
 const q = cant * (typeof fac === 'function' ? fac(m) : fac);
 if (q > 0) { try { items.push(Apu.buildBudgetItem(apuId, q)); } catch (e) { /* sin esa APU */ } }
 }
 if (!items.length) return [];
 try { return Apu.calcBudgetBreakdown(items, { kFactor: null }).materialesConsolidados.filter(x => x.cantidadAPedir > 0); } catch (e) { return []; }
}
function listaMateriales(P) {
 const mats = materialesPara(P.T, P.m);
 if (!mats.length) return '';
 return `<div class="trb-mats">
 <p><b>Materiales aproximados para ${f(P.cant, 2)} ${esc(P.unidad)}</b></p>
 <ul>${mats.map(x => `<li><span>${esc(x.denominacion)}</span><b>${f(x.cantidadAPedir, 0)} ${esc(x.unidadCompra || x.unidad)}</b></li>`).join('')}</ul>
 <p class="trb-chico trb-muted">Salen de los análisis de NEXOBRA, con el desperdicio incluido. Confirmalos con el que haga el trabajo antes de comprar.</p>
 <button type="button" class="btn-computo btn-sec" data-trb="materiales:1">Pedir precio de estos materiales a comercios</button>
 </div>`;
}
function arriba() { document.querySelector('.trb-wiz')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
const PASOS_PEDIR = ['Qué necesitás', 'Medidas', 'Detalles y fotos', 'Dónde y listo'];
function vistaPedir() {
 const paso = S.tipoOk ? Math.min(Math.max(S.paso || 1, 1), 4) : 1;
 const P = pedidoActual(), T = P.T, G = P.otro ? null : GUIA[T.id];
 const falta = !P.otro && P.R.falta;
 const barra = `<ol class="trb-pasos" aria-label="Pasos">${PASOS_PEDIR.map((n, i) => `<li class="${i + 1 === paso ? 'on' : i + 1 < paso ? 'hecho' : ''}"${i + 1 === paso ? ' aria-current="step"' : ''}><span>${i + 1}</span><em>${esc(n)}</em></li>`).join('')}</ol>`;
 const nav = (sig, txtSig = 'Siguiente') => `<div class="trb-wiz-nav">${paso > 1 ? `<button type="button" class="casa-link" data-trb="paso:${paso - 1}">‹ Atrás</button>` : '<span></span>'}${sig}</div>`;
 const elegido = S.tipoOk ? `<p class="trb-elegido"><span>${esc(P.nombre)}</span><button type="button" class="casa-link" data-trb="paso:1">Cambiar</button></p>` : '';
 let cuerpo = '';
 if (paso === 1) {
 cuerpo = `<h3>¿Qué necesitás hacer?</h3>
 <p class="trb-muted">Escribilo con tus palabras, como se lo dirías a un albañil o a un pintor.</p>
 <input type="search" class="trb-q" data-trb-q="1" value="${esc(S.q)}" placeholder="Ej: quiero hacer una vereda" aria-label="Contá qué necesitás hacer" autocomplete="off" enterkeyhint="search">
 <div id="trb-sug" aria-live="polite">${sugerencias()}</div>`;
 } else if (paso === 2) {
 const campos = P.otro ? `
 <label class="trb-campo"><span>Cantidad</span><span class="trb-num"><input type="text" inputmode="decimal" data-trb-f="otroCant" value="${esc(S.otroCant)}" aria-label="Cantidad"></span></label>
 <label class="trb-campo"><span>Se mide en</span><select data-trb-f="otroUnidad">${OTRO_UNIDADES.map(([u, n]) => `<option value="${esc(u)}"${u === S.otroUnidad ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`
 : T.medidas.map(([k, n, u]) => `<label class="trb-campo"><span>${esc(n)}</span><span class="trb-num"><input type="text" inputmode="decimal" data-trb-m="${T.id}.${k}" value="${f(P.m[k], u === 'un' ? 0 : 2)}" aria-label="${esc(n)} en ${esc(u)}"><em>${esc(u)}</em></span></label>`).join('');
 cuerpo = `${elegido}<h3>¿Cuánto hay que hacer?</h3>
 ${P.otro ? avisoInfo('<b>Cómo se mide.</b> Si se puede medir, poné los m² o los metros; si no, dejalo como "trabajo completo".') : avisoInfo(`<b>Cómo se mide.</b> ${esc(G.medir)}`)}
 <div class="trb-campos">${campos}</div>
 <p class="trb-total" aria-live="polite">En total: <b id="trb-ref-cant">${P.otro && P.unidad === 'gl' ? 'trabajo completo' : `${f(P.cant, 2)} ${esc(P.unidad)}`}</b></p>
 ${nav(`<button type="button" class="btn-computo" data-trb="paso:3">Siguiente</button>`)}`;
 } else if (paso === 3) {
 const fotoTip = P.otro ? 'Sacá una foto de lo que hay que arreglar o hacer, de lejos y de cerca.' : G.foto;
 cuerpo = `${elegido}<h3>Contale un poco más</h3>
 <label class="trb-campo trb-ancho"><span>${P.otro ? '¿Qué hay que hacer? (obligatorio)' : 'Detalles (opcional)'}</span><textarea maxlength="1000" rows="4" data-trb-f="descripcion" placeholder="${esc(P.otro ? 'Ej: cambiar 3 enchufes de la cocina y poner una luz en el patio' : G.detalle)}">${esc(S.descripcion)}</textarea></label>
 <h4 class="trb-sub-chico">Fotos (recomendado)</h4>
 <p class="trb-chico trb-foto-tip">${esc(fotoTip)}</p>
 <div class="trb-fotos-sel">${S.fotos.map((ft, i) => `<figure><img src="${esc(ft.url)}" alt="Foto ${i + 1} del trabajo"><button type="button" class="trb-foto-x" data-trb="quitarfoto:${i}" aria-label="Quitar la foto ${i + 1}">×</button></figure>`).join('')}
 ${S.fotos.length < MAX_FOTOS ? `<label class="trb-foto-mas"><input type="file" accept="image/*" multiple data-trb-fotos="1" hidden><span>+ Sumar fotos</span><small>${S.fotos.length}/${MAX_FOTOS}</small></label>` : ''}</div>
 <p class="trb-muted trb-chico">Evitá que se vea la numeración de la casa o personas.</p>
 <fieldset class="trb-radio"><legend>¿Quién compra los materiales?</legend>
 <label><input type="radio" name="trb-mat" value="prestador" data-trb-mat="1"${S.materiales !== 'vecino' ? ' checked' : ''}> El que hace el trabajo</label>
 <label><input type="radio" name="trb-mat" value="vecino" data-trb-mat="1"${S.materiales === 'vecino' ? ' checked' : ''}> Yo</label>
 </fieldset>
 ${S.materiales === 'vecino' && !P.otro && !falta ? listaMateriales(P) : ''}
 ${nav(`<button type="button" class="btn-computo" data-trb="paso:4">Siguiente</button>`)}`;
 } else {
 cuerpo = `${elegido}<h3>¿Dónde es?</h3>
 <div class="trb-campos">
 <label class="trb-campo"><span>Localidad</span><select data-trb-f="localidad">${LOCALIDADES.map(l => `<option${l === S.localidad ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
 <label class="trb-campo"><span>Barrio (opcional)</span><input type="text" maxlength="60" data-trb-f="barrio" value="${esc(S.barrio)}" placeholder="Ej: Villa Svea"></label>
 </div>
 <div class="trb-resumen">
 <p class="trb-ref-tit">Tu pedido</p>
 <p><b>${esc(P.nombre)}</b> · ${P.otro && P.unidad === 'gl' ? 'trabajo completo' : `${f(P.cant, 2)} ${esc(P.unidad)}`}</p>
 <p class="trb-muted">${S.fotos.length ? `${S.fotos.length} ${S.fotos.length === 1 ? 'foto' : 'fotos'} · ` : 'Sin fotos · '}materiales: ${S.materiales === 'vecino' ? 'los comprás vos' : 'los pone el que hace el trabajo'}</p>
 ${S.descripcion.trim() ? `<p class="trb-msj">“${esc(S.descripcion.trim().slice(0, 200))}”</p>` : ''}
 ${!P.otro ? `<p class="trb-chico"><b>Incluye:</b> ${esc(T.incluye)} <b>No incluye:</b> ${esc(T.noIncluye)}</p>` : ''}
 </div>
 ${nav(`<button type="button" class="btn-computo trb-publicar" data-trb="publicar:1"${falta || S.publicando ? ' disabled' : ''}>${S.publicando ? 'Publicando…' : ST.authState.user ? 'Publicar pedido' : 'Ingresá para publicar'}</button>`)}
 <p class="trb-muted trb-chico">Le avisamos a los prestadores aprobados de ese rubro, sin tu nombre ni tu dirección. Cada uno te manda su precio y vos comparás. Recibís hasta 5 ofertas y el pedido vence a los 14 días. Tu contacto lo ve solo el que elijas.</p>
 <p class="trb-muted trb-chico">NEXOBRA te conecta con el prestador pero no garantiza el trabajo. El precio es sin ver el lugar: conviene confirmarlo con una visita. Para gas, electricidad o estructura, pedí un matriculado.</p>`;
 }
 return `<div class="trb-wiz">${barra}<section class="trb-card trb-wiz-card">${cuerpo}</section></div>`;
}

// (07/12) Avisos: mail y notificaciones push. El permiso del navegador se pide recién
// después de explicar para qué es.
const PUSH_PARA = {
 pedidos: { titulo: 'Enterate de los pedidos de tu rubro sin tener que entrar a mirar.', explica: 'Te vamos a pedir permiso para mandarte notificaciones a este celular o compu. Las usamos solo para avisarte cuando un vecino de tu zona publica un pedido de tu rubro, así podés ofertar a tiempo. Nada de publicidad, y las podés apagar cuando quieras.' },
 mis_trabajos: { titulo: 'Enterate apenas te llegue una oferta.', explica: 'Te vamos a pedir permiso para mandarte notificaciones a este celular o compu. Las usamos solo para avisarte cuando un prestador le pone precio a tu pedido. Nada de publicidad, y las podés apagar cuando quieras.' }
};
function bloqueAvisos(para) {
 if (!ST.authState.user) return '';
 const conf = PUSH_PARA[para];
 const mailOn = para === 'pedidos' ? S.avisoMail : null;
 const pushOn = S.pushEstado === 'activo' && S.pushPrefs[para];
 let push = '';
 if (S.pushEstado === 'no') push = `<small class="trb-muted">Notificaciones: ${esc(Push.motivoNoSoportado())}</small>`;
 else if (S.pushEstado === 'bloqueado') push = '<small class="trb-muted">Bloqueaste las notificaciones de NEXOBRA en este navegador: habilitalas en su configuración.</small>';
 else if (pushOn) push = `<span class="trb-ok-txt">✓ Notificaciones en este dispositivo</span> <button type="button" class="casa-link" data-trb="pushoff:${para}">Apagar</button>`;
 else if (S.pushEstado) push = `<button type="button" class="btn-computo" data-trb="pushexplica:${para}">Avisame en el celular</button>`;
 const mail = para !== 'pedidos' ? '' : mailOn ? '<span class="trb-ok-txt">✓ Te avisamos por mail</span>' : mailOn === false ? '<button type="button" class="btn-computo btn-sec" data-trb="avisame:1">Avisame por mail</button>' : '';
 if (pushOn && (para !== 'pedidos' || mailOn)) return `<p class="trb-chico">${mail} ${push}</p>`;
 const explica = S.pushExplica === para ? `<div class="trb-push-explica" role="dialog" aria-label="Para qué son las notificaciones"><p>${esc(conf.explica)}</p><div class="trb-acciones"><button type="button" class="btn-computo" data-trb="pushactivar:${para}"${S.pushActivando ? ' disabled' : ''}>${S.pushActivando ? 'Activando…' : 'Entendido, activar'}</button><button type="button" class="casa-link" data-trb="pushexplica:">Ahora no</button></div></div>` : '';
 return `<div class="trb-avisame"><p><b>${esc(conf.titulo)}</b></p><div class="trb-avisame-btns">${push}${mail}</div>${explica}${S.pushMotivo ? `<p class="trb-chico trb-aviso-chico">${esc(S.pushMotivo)}</p>` : ''}</div>`;
}
async function cargarPrefsPush() {
 S.pushEstado = await Push.estado();
 if (ST.authState.user) {
 const { data, error } = await ST.supabaseClient.from('avisos_prefs').select('push_pedidos, push_mis_trabajos').eq('user_id', ST.authState.user.id).maybeSingle();
 if (!error && data) S.pushPrefs = { pedidos: !!data.push_pedidos, mis_trabajos: !!data.push_mis_trabajos };
 }
 render();
}

const ESTADO_TXT = { abierto: 'Recibiendo ofertas', adjudicado: 'Elegiste a alguien', terminado: 'Terminado', cancelado: 'Cancelado', vencido: 'Venció' };
const estadoDe = (t) => t.estado === 'abierto' && new Date(t.vence_at) <= new Date() ? 'vencido' : t.estado;
const diasPara = (fecha) => Math.max(0, Math.ceil((new Date(fecha) - new Date()) / 86400000));
const telWa = (tel) => { let d = String(tel || '').replace(/\D/g, ''); if (!d) return ''; if (d.startsWith('0')) d = d.slice(1); if (!d.startsWith('54')) d = '549' + d; return d; };

/** (07/12, Q02) El vecino no ve una referencia: compara entre las ofertas que recibió. */
function resumenOfertas(ofs) {
 const p = ofs.filter(o => o.estado !== 'retirada').map(o => Number(o.precio)).filter(x => x > 0);
 if (p.length < 2) return '';
 const min = Math.min(...p), max = Math.max(...p), prom = p.reduce((a, b) => a + b, 0) / p.length;
 return `<div class="trb-resumen-of" aria-label="Resumen de las ofertas"><div><span>Más barata</span><b>${money(min)}</b></div><div><span>Promedio</span><b>${money(prom)}</b></div><div><span>Más cara</span><b>${money(max)}</b></div>
 <p class="trb-chico trb-muted">Entre las ${p.length} ofertas que recibiste. Mirá también el plazo, lo que incluye cada una y las reseñas.</p></div>`;
}
function vistaMios() {
 if (S.mios === null) return '<p class="trb-muted">Cargando tus pedidos…</p>';
 if (!S.mios.length) return '<div class="trb-vacio"><p>Todavía no publicaste ningún pedido.</p><button type="button" class="btn-computo" data-trb="tab:pedir">Pedir un presupuesto</button></div>';
 return `${bloqueAvisos('mis_trabajos')}<div class="trb-lista">${S.mios.map(t => {
 const est = estadoDe(t), abierto = S.abierto === t.id, n = S.nOfertas[t.id] || 0;
 const ofs = S.ofertas[t.id];
 let ofertasHtml = '';
 if (abierto) {
 if (!ofs) ofertasHtml = '<p class="trb-muted">Cargando ofertas…</p>';
 else if (!ofs.length) ofertasHtml = `<p class="trb-muted">Todavía no hay ofertas. ${est === 'abierto' ? `Le quedan ${diasPara(t.vence_at)} días.` : ''}</p>`;
 else ofertasHtml = resumenOfertas(ofs) + `<div class="trb-ofertas">${ofs.map(o => {
 const elegida = o.estado === 'elegida';
 return `<article class="trb-oferta${elegida ? ' elegida' : ''}${o.estado === 'no_elegida' ? ' apagada' : ''}">
 <div class="trb-of-quien"><b>${esc(o.business_name)}</b>
 <span class="trb-sellos">${o.matriculado ? '<span class="trb-sello">Matrícula</span>' : ''}${o.verificado ? '<span class="trb-sello">Verificado</span>' : ''}</span>
 <span class="trb-muted">${o.n_resenas ? `★ ${f(o.rating, 1)} · ${o.n_resenas} ${o.n_resenas === 1 ? 'reseña' : 'reseñas'}` : 'Sin reseñas todavía'}${o.plazo_dias ? ` · ${o.plazo_dias} ${o.plazo_dias === 1 ? 'día' : 'días'}` : ''}</span>
 ${Number(o.trabajos_nexobra) ? `<span class="trb-chico trb-rep">${o.trabajos_nexobra} ${Number(o.trabajos_nexobra) === 1 ? 'trabajo concretado' : 'trabajos concretados'} por NEXOBRA${o.rating_trabajos ? ` · ★ ${f(o.rating_trabajos, 1)}` : ''}</span>` : ''}
 ${o.mensaje ? `<p class="trb-msj">“${esc(o.mensaje)}”</p>` : ''}</div>
 <div class="trb-of-precio"><strong>${money(o.precio)}</strong></div>
 <div class="trb-of-acc">${elegida
 ? `<span class="trb-ok">Elegido</span>${o.contacto ? `<a class="btn-computo trb-wa" href="https://wa.me/${telWa(o.contacto)}?text=${encodeURIComponent(`Hola, te elegí en NEXOBRA para: ${t.titulo}`)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}`
 : (est === 'abierto' && o.estado === 'enviada' ? `<button type="button" class="btn-computo" data-trb="elegir:${o.id}">Elegir</button>` : `<span class="trb-muted">${o.estado === 'no_elegida' ? 'No elegida' : ''}</span>`)}</div>
 </article>`;
 }).join('')}</div>`;
 }
 const calif = abierto && est === 'terminado' && t.oferta_elegida ? (S.resenas[t.id] ? '<p class="trb-ok-txt">Ya calificaste este trabajo. ¡Gracias!</p>' : formCalif(t.id, 'al que hizo el trabajo', 'Ej: cumplió el plazo, prolijo, buen trato…')) : '';
 const acciones = abierto ? `${calif}<div class="trb-acciones">${est === 'adjudicado' ? `<button type="button" class="btn-computo" data-trb="cerrar:${t.id}|terminado">El trabajo está terminado</button>` : ''}${['abierto', 'adjudicado'].includes(est) ? `<button type="button" class="casa-link" data-trb="cerrar:${t.id}|cancelado">Cancelar pedido</button>` : ''}</div>` : '';
 return `<section class="trb-card trb-pedido${abierto ? ' abierto' : ''}">
 <button type="button" class="trb-pedido-head" data-trb="abrir:${t.id}" aria-expanded="${abierto}">
 <span><b>${esc(t.titulo)}</b><small>${f(t.cantidad, 2)} ${esc(t.unidad)} · ${esc(t.localidad)}${t.barrio ? ', ' + esc(t.barrio) : ''}${t.fotos && t.fotos.length ? ` · ${t.fotos.length} ${t.fotos.length === 1 ? 'foto' : 'fotos'}` : ''}</small></span>
 <span class="trb-est trb-est-${est}">${esc(ESTADO_TXT[est])}</span>
 <span class="trb-cuenta-of">${n} ${n === 1 ? 'oferta' : 'ofertas'}</span>
 </button>
 ${abierto && t.fotos && t.fotos.length ? fotosGuardadas(t.fotos) : ''}${ofertasHtml}${acciones}
 </section>`;
 }).join('')}</div>`;
}

function vistaOfertar() {
 if (S.prestador === undefined) return '<p class="trb-muted">Buscando tu ficha de prestador…</p>';
 if (!S.prestador) return `<div class="trb-vacio"><p>Para ofertar necesitás una ficha de prestador de servicios aprobada.</p><button type="button" class="btn-computo" data-trb="ficha:1">Ir a Mi proveedor</button></div>`;
 if (S.prestador.verification_status !== 'approved') return `<div class="trb-vacio"><p>Tu ficha todavía está en revisión. Cuando la aprobemos vas a ver los pedidos de tu zona.</p></div>`;
 if (S.errorOfertar) return `<p class="trb-aviso">${esc(S.errorOfertar)}</p>`;
 if (S.paraOfertar === null) return '<p class="trb-muted">Cargando pedidos…</p>';
 // (07/12, migración 065) la base ya manda solo los pedidos de tu rubro
 const lista = S.paraOfertar;
 const sinServ = Array.isArray(S.servicios) && !S.servicios.length;
 const filtros = `<div class="trb-rubro-nota">${sinServ
 ? '<p class="trb-aviso">Todavía no marcaste qué trabajos hacés, así que no te llegan pedidos. <button type="button" class="casa-link" data-trb="ficha:1">Marcalos en Mi proveedor</button>.</p>'
 : `${bloqueAvisos('pedidos')}<p class="trb-muted">Te mostramos los pedidos de tu rubro${S.servicios && S.servicios.length ? `: <b>${esc(S.servicios.map(x => SERVICIO_TXT[x] || x).join(', '))}</b>` : ''}. <button type="button" class="casa-link" data-trb="ficha:1">Cambiar</button></p>`}</div>`;
 const pedidos = !lista.length ? `<div class="trb-vacio"><p>No hay pedidos de tu rubro abiertos en este momento.</p></div>` : `<div class="trb-lista">${lista.map(t => {
 const T = tipoDe(t.tipo), b = borrador(t.id);
 const precio = precioNum(b.precio);
 const lleno = Number(t.n_ofertas) >= 5 && !t.mi_oferta_id;
 const yaOferte = t.mi_oferta_id && t.mi_estado === 'enviada';
 return `<section class="trb-card trb-paraof">
 <div class="trb-paraof-info">
 <span class="trb-grupo-chip">${esc(T ? T.grupo : (String(t.tipo).startsWith('otro-') ? `Otro trabajo · ${SERVICIO_TXT[String(t.tipo).slice(5)] || ''}` : t.tipo))}</span>
 <h4>${esc(t.titulo)}</h4>
 <p class="trb-muted">${f(t.cantidad, 2)} ${esc(t.unidad)} · ${esc(t.localidad)}${t.barrio ? ', ' + esc(t.barrio) : ''} · materiales: ${t.materiales === 'vecino' ? 'los pone el vecino' : 'los ponés vos'} · vence en ${diasPara(t.vence_at)} días · ${t.n_ofertas}/5 ofertas</p>
 <p class="trb-chico trb-rep">${Number(t.vecino_trabajos) ? `Vecino con ${t.vecino_trabajos} ${Number(t.vecino_trabajos) === 1 ? 'trabajo concretado' : 'trabajos concretados'} por NEXOBRA${t.vecino_rating ? ` · ★ ${f(t.vecino_rating, 1)} de los prestadores` : ''}` : 'Vecino nuevo en NEXOBRA'}</p>
 ${t.descripcion ? `<p class="trb-msj">“${esc(t.descripcion)}”</p>` : ''}
 ${t.fotos && t.fotos.length ? fotosGuardadas(t.fotos) : ''}
 ${T ? `<p class="trb-chico"><b>Incluye:</b> ${esc(T.incluye)} <b>No incluye:</b> ${esc(T.noIncluye)}</p>` : ''}
 ${!(Number(t.precio_ref) > 0) ? `<div class="trb-guia"><span class="trb-ref-tit">Trabajo a medida</span><p class="trb-chico trb-muted">No tiene referencia NEXOBRA: leé lo que pide, mirá las fotos y pasá tu precio. Si necesitás ver el lugar, decilo en el mensaje.</p></div>` : `<div class="trb-guia"><span class="trb-ref-tit">Referencia NEXOBRA <small>(orientativa, solo la ves vos)</small></span>
 <ul class="trb-ref-partes"><li><span>Total</span><b>${money(t.precio_ref)}</b></li>${t.materiales !== 'vecino' ? `<li><span>Materiales</span><b>${money(t.ref_materiales)}</b></li>` : ''}<li><span>Mano de obra</span><b>${money(t.ref_mano_obra)}</b></li></ul>
 <p class="trb-chico trb-muted">Sale de las APU del mes, sin gastos generales, beneficio ni impuestos. Usala como guía: tu precio lo ponés vos.</p></div>`}
 </div>
 <div class="trb-paraof-form">
 ${lleno ? '<p class="trb-aviso">Este pedido ya tiene 5 ofertas.</p>' : `
 <label class="trb-campo"><span>Tu precio total${t.materiales === 'vecino' ? ' (solo mano de obra)' : ' (con materiales)'}</span>
 <span class="trb-num trb-num-precio"><em>$</em><input type="text" inputmode="numeric" value="${esc(b.precio)}" data-trb-precio="${t.id}" placeholder="${Number(t.precio_ref) > 0 ? esc(Math.round(t.precio_ref).toLocaleString('es-AR')) : 'Ej: 150.000'}" aria-label="Tu precio en pesos"></span></label>
 <p class="trb-precio-of" id="trb-of-${t.id}">${comparaRef(precio, t)}</p>
 <div class="trb-campos">
 <label class="trb-campo"><span>Plazo (días)</span><input type="text" inputmode="numeric" data-trb-plazo="${t.id}" value="${esc(b.plazo)}" placeholder="Ej: 5"></label>
 </div>
 <label class="trb-campo trb-ancho"><span>Mensaje (opcional)</span><textarea rows="2" maxlength="500" data-trb-msj="${t.id}" placeholder="Qué incluye tu precio, cuándo podés empezar…">${esc(b.msj)}</textarea></label>
 <div class="trb-acciones"><button type="button" class="btn-computo" data-trb="ofertar:${t.id}">${yaOferte ? 'Actualizar oferta' : 'Enviar oferta'}</button>${yaOferte ? `<button type="button" class="casa-link" data-trb="retirar:${t.id}">Retirar</button>` : ''}</div>
 ${yaOferte ? `<p class="trb-ok-txt">Ofertaste ${money(t.mi_precio)}.</p>` : ''}`}
 </div>
 </section>`;
 }).join('')}</div>`;
 const mis = S.misOfertas && S.misOfertas.length ? `<h3 class="trb-sub">Mis ofertas</h3><div class="trb-lista">${S.misOfertas.map(o => `<div class="trb-card trb-miof trb-miof-${o.estado}">
 <span><b>${esc(o.titulo)}</b><small>${esc(o.localidad)}${o.barrio ? ', ' + esc(o.barrio) : ''} · ${money(o.precio)}${o.pct != null ? ` (${o.pct > 0 ? '+' : ''}${f(o.pct, 1)} %)` : ''}</small></span>
 <span class="trb-est">${esc(o.estado === 'elegida' && o.trabajo_estado === 'terminado' ? 'Trabajo terminado' : { enviada: o.trabajo_estado === 'abierto' ? 'Esperando respuesta' : 'Cerrado', elegida: '¡Te eligieron!', no_elegida: 'Eligieron otra oferta', retirada: 'La retiraste' }[o.estado] || o.estado)}</span>
 ${o.estado === 'elegida' && o.trabajo_estado === 'adjudicado' ? `<button type="button" class="casa-link" data-trb="cerrar:${o.trabajo_id}|terminado">El trabajo está terminado</button>` : ''}
 ${o.estado === 'elegida' && o.trabajo_estado === 'terminado' ? (o.ya_califique ? '<span class="trb-ok-txt">Ya calificaste al vecino. ¡Gracias!</span>' : formCalif(o.trabajo_id, 'al vecino', 'Ej: pagó lo acordado, buena comunicación…')) : ''}
 ${o.estado === 'elegida' && o.vecino_telefono ? `<a class="btn-computo trb-wa" href="https://wa.me/${telWa(o.vecino_telefono)}?text=${encodeURIComponent(`Hola ${o.vecino || ''}, te escribo por tu pedido en NEXOBRA: ${o.titulo}`)}" target="_blank" rel="noopener">WhatsApp a ${esc(o.vecino || 'el vecino')}</a>` : ''}
 </div>`).join('')}</div>` : '';
 return `${filtros}${pedidos}${mis}`;
}

// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------
const errTxt = (e, ctx) => (e && e.code === 'P0001' && e.message) ? e.message : ST.friendlyError(e, ctx);
async function cargarMios() {
 if (!ST.supabaseClient || !ST.authState.user) return;
 const { data, error } = await ST.supabaseClient.from('trabajos').select('*').eq('owner_id', ST.authState.user.id).order('created_at', { ascending: false }).limit(50);
 if (error) { S.mios = []; ST.showToast(errTxt(error, 'cargar tus pedidos')); render(); return; }
 S.mios = data || [];
 const ids = S.mios.map(t => t.id);
 const n = {}; // (07/12) se arma aparte: si se llamaba dos veces a la vez, se sumaban de más
 if (ids.length) {
 const { data: ofs } = await ST.supabaseClient.from('trabajo_ofertas').select('trabajo_id, estado').in('trabajo_id', ids);
 (ofs || []).filter(o => o.estado !== 'retirada').forEach(o => { n[o.trabajo_id] = (n[o.trabajo_id] || 0) + 1; });
 }
 S.nOfertas = n;
 if (ids.length) { // calificaciones que ya hice como vecino
 const { data: rs, error: er } = await ST.supabaseClient.from('trabajo_resenas').select('trabajo_id').eq('rol', 'vecino').in('trabajo_id', ids);
 const m = {}; if (!er) (rs || []).forEach(r => { m[r.trabajo_id] = true; }); S.resenas = m;
 }
 render();
}
async function cargarOfertas(id) {
 const { data, error } = await ST.supabaseClient.rpc('trabajo_ofertas_de', { p_trabajo: id });
 if (error) { ST.showToast(errTxt(error, 'cargar las ofertas')); S.ofertas[id] = []; }
 else S.ofertas[id] = data || [];
 render();
}
async function cargarPrestador() {
 if (!ST.supabaseClient || !ST.authState.user) return;
 const { data } = await ST.supabaseClient.from('providers').select('id, business_name, verification_status, category_id').eq('owner_id', ST.authState.user.id).maybeSingle();
 S.prestador = data || null;
 if (data && data.category_id) {
 const { data: cat } = await ST.supabaseClient.from('provider_categories').select('name').eq('id', data.category_id).maybeSingle();
 S.rubroPrestador = cat ? cat.name : '';
 }
 // (07/12) ¿Le llegan los pedidos de su rubro por mail?
 if (data) {
 const { data: pr } = await ST.supabaseClient.from('avisos_prefs').select('email_pedidos').eq('user_id', ST.authState.user.id).maybeSingle();
 S.avisoMail = !!(pr && pr.email_pedidos);
 }
 if (S.tab === 'ofertar') cargarParaOfertar(); else render();
}
async function cargarParaOfertar() {
 if (!S.prestador || S.prestador.verification_status !== 'approved') { render(); return; }
 S.errorOfertar = '';
 const [a, b] = await Promise.all([ST.supabaseClient.rpc('trabajos_para_ofertar'), ST.supabaseClient.rpc('trabajos_mis_ofertas')]);
 if (a.error) { S.errorOfertar = errTxt(a.error, 'cargar los pedidos'); S.paraOfertar = []; }
 else S.paraOfertar = a.data || [];
 S.misOfertas = b.error ? [] : (b.data || []);
 try { const { data: sv, error: es } = await ST.supabaseClient.rpc('prestador_servicios', { p_provider: S.prestador.id }); S.servicios = es ? null : (sv || []); } catch (e) { S.servicios = null; }
 render();
}

async function publicar() {
 if (!ST.authState.user) { Auth.showAuthTab('login'); Auth.openAuthModal(); return; }
 if (esOtro()) { publicarOtro(); return; }
 const T = tipoDe(S.tipo), m = medidasDe(T), R = referencia(T, m);
 if (R.falta || !(R.total > 0)) { ST.showToast('Este trabajo todavía no está disponible.'); return; }
 if (!(await Ver.exigirVerificado('publicar un pedido de presupuesto'))) return;
 // "12 × 1,5 m", "85 m²" o "12 m · 2 bajadas"
 const dimsM = T.medidas.filter(([, , u]) => u !== 'un'), dimsU = T.medidas.filter(([, , u]) => u === 'un');
 const fm = (v) => f(v, Number.isInteger(v) ? 0 : 2);
 const dims = [dimsM.map(([k]) => fm(m[k])).join(' × ') + (dimsM.length ? ' ' + dimsM[0][2] : ''), ...dimsU.map(([k]) => `${fm(m[k])} ${k}`)].filter(Boolean).join(' · ');
 S.publicando = true; render();
 let fotos = null;
 if (S.fotos.length) {
 try { fotos = await subirFotos(); }
 catch (e) { S.publicando = false; ST.showToast('No se pudieron subir las fotos. Probá de nuevo o publicá sin fotos.'); render(); return; }
 }
 const { error } = await ST.supabaseClient.from('trabajos').insert({
 tipo: T.id, titulo: `${T.nombre} · ${dims}`.slice(0, 120), cantidad: Math.round(R.cant * 100) / 100, unidad: T.unidad, medidas: m,
 descripcion: S.descripcion.trim() || null, localidad: S.localidad, barrio: S.barrio.trim() || null, materiales: S.materiales,
 precio_ref: Math.round(R.total), ref_materiales: Math.round(S.materiales === 'vecino' ? 0 : R.materialesCost), ref_mano_obra: Math.round(R.manoObra),
 apu_detalle: R.detalle.map(d => ({ apu_id: d.apu_id, cantidad: d.cantidad })),
 ...(fotos ? { fotos } : {})
 });
 S.publicando = false;
 if (error) {
 if (fotos) ST.supabaseClient.storage.from('trabajos').remove(fotos).catch(() => {});
 if (!Ver.manejarError(error)) ST.showToast(errTxt(error, 'publicar el pedido')); render(); return;
 }
 S.fotos.forEach(ft => URL.revokeObjectURL(ft.url)); S.fotos = [];
 ST.showToast('¡Listo! Tu pedido ya lo ven los prestadores de la zona.');
 S.descripcion = ''; S.q = ''; S.paso = 1; S.tipoOk = false; S.tab = 'mios'; S.mios = null; render();
 await cargarMios();
}
// (07/12, migración 066) "Otro trabajo": sin receta ni referencia; lo ven los prestadores del rubro elegido
async function publicarOtro() {
 const P = pedidoActual();
 const desc = S.descripcion.trim();
 if (desc.length < 10) { ST.showToast('Contá en unas palabras qué hay que hacer.'); document.querySelector('[data-trb-f="descripcion"]')?.focus(); return; }
 if (!(await Ver.exigirVerificado('publicar un pedido de presupuesto'))) return;
 S.publicando = true; render();
 let fotos = null;
 if (S.fotos.length) {
 try { fotos = await subirFotos(); }
 catch (e) { S.publicando = false; ST.showToast('No se pudieron subir las fotos. Probá de nuevo o publicá sin fotos.'); render(); return; }
 }
 const corto = desc.replace(/\s+/g, ' ').slice(0, 60);
 const { error } = await ST.supabaseClient.from('trabajos').insert({
 tipo: `otro-${S.servicio}`, titulo: `${SERVICIO_TXT[S.servicio][0].toUpperCase() + SERVICIO_TXT[S.servicio].slice(1)} · ${corto}`.slice(0, 120),
 cantidad: Math.round(P.cant * 100) / 100, unidad: P.unidad, medidas: {},
 descripcion: desc, localidad: S.localidad, barrio: S.barrio.trim() || null, materiales: S.materiales,
 precio_ref: 0, ref_materiales: 0, ref_mano_obra: 0, apu_detalle: [],
 ...(fotos ? { fotos } : {})
 });
 S.publicando = false;
 if (error) {
 if (fotos) ST.supabaseClient.storage.from('trabajos').remove(fotos).catch(() => {});
 if (/precio_ref|Rubro inválido|otro/.test(error.message || '') && !/Contá/.test(error.message || '')) { ST.showToast('Falta correr la migración 066 para pedir otros trabajos.'); render(); return; }
 if (!Ver.manejarError(error)) ST.showToast(errTxt(error, 'publicar el pedido')); render(); return;
 }
 S.fotos.forEach(ft => URL.revokeObjectURL(ft.url)); S.fotos = [];
 ST.showToast('¡Listo! Les avisamos a los prestadores de ese rubro.');
 S.descripcion = ''; S.q = ''; S.paso = 1; S.tipoOk = false; S.tab = 'mios'; S.mios = null; render();
 await cargarMios();
}
// (07/12) "Yo compro los materiales": los suma a la Calculadora para pedir precio a comercios
function pasarMateriales() {
 const P = pedidoActual(); if (P.otro) return;
 if (!ST.authState.user) { ST.showToast('Creá tu cuenta gratis (o ingresá) para pedirle precio a los comercios.'); Auth.showAuthTab('login'); Auth.openAuthModal(); return; }
 const mats = materialesPara(P.T, P.m).filter(x => x.material_id);
 if (!mats.length) { ST.showToast('No encontramos los materiales de este trabajo en el catálogo.'); return; }
 let n = 0;
 mats.forEach(x => { try { Apu.addMaterialDirectoToBudget(x.material_id, Math.round(x.cantidad * 1000) / 1000); n++; } catch (e) { /* material fuera del catálogo */ } });
 if (!n) { ST.showToast('No se pudieron sumar los materiales.'); return; }
 ST.showToast(`Sumamos ${n} ${n === 1 ? 'material' : 'materiales'} a tu presupuesto. Elegí los comercios y mandales el pedido.`);
 Apu.requestApuStep('pedir');
 window.nexoBraApp?.switchView?.('apu');
}
async function ofertar(id) {
 const t = (S.paraOfertar || []).find(x => x.id === id); if (!t) return;
 const b = borrador(id);
 const precio = precioNum(b.precio);
 if (!(precio > 0)) { ST.showToast('Poné el precio de tu oferta.'); return; }
 if (t.piso && precio < Number(t.piso)) { ST.showToast(`El precio es demasiado bajo para este trabajo: el mínimo es ${money(t.piso)}.`); return; }
 if (t.techo && precio > Number(t.techo)) { ST.showToast(`El precio es demasiado alto: el máximo es ${money(t.techo)}. Revisá que no sobre un cero.`); return; }
 const plazo = parseInt(b.plazo, 10);
 if (!(await Ver.exigirVerificado('mandar ofertas'))) return;
 const { error } = await ST.supabaseClient.rpc('trabajo_ofertar_precio', { p_trabajo: id, p_precio: precio, p_plazo: Number.isFinite(plazo) && plazo > 0 ? plazo : null, p_mensaje: (b.msj || '').trim() || null });
 if (error) {
 if (/trabajo_ofertar_precio/.test(error.message || '')) { ST.showToast('Falta correr la migración 064 en Supabase.'); return; }
 if (!Ver.manejarError(error)) ST.showToast(errTxt(error, 'enviar la oferta')); return;
 }
 delete S.borradores[id];
 ST.showToast('Oferta enviada. Si te eligen lo vas a ver en "Mis ofertas".');
 cargarParaOfertar();
}

// (07/12) Precio de la oferta: "$ 1.234.567" → 1234567
function precioNum(v) { const n = Number(String(v ?? '').replace(/\./g, '').replace(/\s/g, '').replace(',', '.').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? Math.round(n) : 0; }
function comparaRef(precio, t) {
 if (!(Number(t.precio_ref) > 0)) return precio > 0 ? `Tu oferta: <strong>${money(precio)}</strong>` : 'Poné tu precio total por el trabajo.';
 if (!(precio > 0)) return `Podés ofertar entre ${money(t.piso || t.precio_ref * 0.4)} y ${money(t.techo || t.precio_ref * 4)}.`;
 const pct = (precio / t.precio_ref - 1) * 100;
 const fuera = (t.piso && precio < Number(t.piso)) || (t.techo && precio > Number(t.techo));
 const txt = Math.abs(pct) < 0.5 ? 'igual a la referencia' : `${pct > 0 ? '+' : '−'}${f(Math.abs(pct), 0)} % respecto de la referencia`;
 return `Tu oferta: <strong>${money(precio)}</strong> <span class="trb-pct ${pct < 0 ? 'baja' : pct > 0 ? 'sube' : ''}">${txt}</span>${fuera ? `<br><span class="trb-aviso-chico">Tiene que estar entre ${money(t.piso)} y ${money(t.techo)}.</span>` : ''}`;
}

// (07/12) Fotos: se achican en el navegador (JPEG, lado mayor 1600 px; así se borran los datos de ubicación)
async function achicarFoto(file) {
 const bmp = await createImageBitmap(file);
 let lado = 1600, calidad = 0.82, blob;
 for (let i = 0; i < 4; i++) {
 const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
 const c = document.createElement('canvas');
 c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
 c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
 blob = await new Promise(res => c.toBlob(res, 'image/jpeg', calidad));
 if (blob && blob.size < 1400000) break;
 lado = Math.round(lado * 0.8); calidad -= 0.1;
 }
 if (!blob) throw new Error('No se pudo leer la foto.');
 return blob;
}
async function sumarFotos(files) {
 for (const file of [...files]) {
 if (S.fotos.length >= MAX_FOTOS) { ST.showToast(`Podés subir hasta ${MAX_FOTOS} fotos.`); break; }
 if (!/^image\//.test(file.type)) continue;
 try { const blob = await achicarFoto(file); S.fotos.push({ blob, url: URL.createObjectURL(blob) }); }
 catch (e) { ST.showToast('No se pudo leer una de las fotos.'); }
 }
 render();
}
async function subirFotos() {
 const uid = ST.authState.user.id, rutas = [];
 for (let i = 0; i < S.fotos.length; i++) {
 const ruta = `${uid}/${Date.now()}-${i + 1}.jpg`;
 const { error } = await ST.supabaseClient.storage.from('trabajos').upload(ruta, S.fotos[i].blob, { contentType: 'image/jpeg', upsert: false });
 if (error) { if (rutas.length) ST.supabaseClient.storage.from('trabajos').remove(rutas).catch(() => {}); throw error; }
 rutas.push(ruta);
 }
 return rutas;
}
// Fotos ya guardadas (bucket privado): links firmados que duran una hora
function fotosGuardadas(rutas) {
 const faltan = rutas.filter(r => !(r in S.urls));
 if (faltan.length) firmar(faltan);
 return `<div class="trb-fotos">${rutas.map((r, i) => S.urls[r] ? `<a href="${esc(S.urls[r])}" target="_blank" rel="noopener"><img src="${esc(S.urls[r])}" alt="Foto ${i + 1} del trabajo" loading="lazy"></a>` : '<span class="trb-foto-carga" aria-hidden="true"></span>').join('')}</div>`;
}
let firmando = false;
async function firmar(rutas) {
 if (firmando) return; firmando = true;
 try {
 const { data } = await ST.supabaseClient.storage.from('trabajos').createSignedUrls(rutas, 3600);
 (data || []).forEach(d => { if (d.signedUrl) S.urls[d.path] = d.signedUrl; });
 rutas.forEach(r => { if (!S.urls[r]) S.urls[r] = ''; });
 } catch (e) { /* sin fotos */ }
 firmando = false;
 if (rutas.some(r => S.urls[r])) render();
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
async function onClick(e) {
 const b = e.target.closest('[data-trb]');
 if (!b || b.getAttribute('aria-disabled') === 'true') return;
 const [acc, val] = b.dataset.trb.split(':');
 if (acc === 'tab') { S.tab = val; render(); if (val === 'ofertar' && ST.authState.user && S.prestador) cargarParaOfertar(); if (val === 'mios' && ST.authState.user && S.mios === null) cargarMios(); return; }
 if (acc === 'tipo') { S.tipo = val; S.tipoOk = true; S.paso = 2; S.verTodos = false; render(); arriba(); return; }
 if (acc === 'otro') {
 S.tipo = 'otro'; if (SERV_OTRO.includes(val)) S.servicio = val; S.tipoOk = true; S.paso = 2; S.verTodos = false;
 if (!S.descripcion.trim() && S.q.trim().length >= 3) S.descripcion = S.q.trim(); // lo que escribió arranca como descripción
 render(); arriba(); return;
 }
 if (acc === 'ejemplo') { S.q = val; render(); document.querySelector('[data-trb-q]')?.focus(); return; }
 if (acc === 'verrubros') { S.verTodos = !S.verTodos; const el = document.getElementById('trb-sug'); if (el) el.innerHTML = sugerencias(); return; }
 if (acc === 'paso') {
 const n = Number(val), P = pedidoActual();
 if (n > (S.paso || 1)) {
 if (n >= 3 && P.otro && !(P.cant > 0)) { ST.showToast('Poné la cantidad.'); return; }
 if (n >= 4 && P.otro && S.descripcion.trim().length < 10) { ST.showToast('Contá en unas palabras qué hay que hacer.'); document.querySelector('[data-trb-f="descripcion"]')?.focus(); return; }
 }
 S.paso = n; if (n === 1) S.tipoOk = false; render(); arriba(); return;
 }
 if (acc === 'materiales') { pasarMateriales(); return; }
 if (acc === 'pushexplica') { S.pushExplica = val || ''; S.pushMotivo = ''; render(); return; }
 if (acc === 'pushactivar') {
 S.pushActivando = true; render();
 const r = await Push.activar(val);
 S.pushActivando = false; S.pushExplica = '';
 if (r.ok) { S.pushEstado = 'activo'; S.pushPrefs[val] = true; S.pushMotivo = ''; ST.showToast('Listo: te vamos a avisar en este dispositivo.'); }
 else { S.pushMotivo = r.motivo || ''; S.pushEstado = await Push.estado(); }
 render(); return;
 }
 if (acc === 'pushoff') { await Push.desactivar(val); S.pushPrefs[val] = false; ST.showToast('Apagamos esas notificaciones.'); render(); return; }
 if (acc === 'avisame') {
 const { error } = await ST.supabaseClient.from('avisos_prefs').upsert({ user_id: ST.authState.user.id, email_pedidos: true }, { onConflict: 'user_id' });
 if (error) { ST.showToast(errTxt(error, 'activar los avisos')); return; }
 S.avisoMail = true; ST.showToast('Listo: te avisamos por mail cuando haya un pedido de tu rubro.'); render(); return;
 }
 if (acc === 'quitarfoto') { const ft = S.fotos.splice(Number(val), 1)[0]; if (ft) URL.revokeObjectURL(ft.url); render(); return; }
 if (acc === 'login') { Auth.showAuthTab('login'); Auth.openAuthModal(); return; }
 if (acc === 'ficha') { window.nexoBraApp?.switchView?.('provider'); return; }
 if (acc === 'publicar') { publicar(); return; }
 if (acc === 'abrir') { S.abierto = S.abierto === val ? '' : val; render(); if (S.abierto && !S.ofertas[val]) cargarOfertas(val); return; }
 if (acc === 'elegir') {
 if (!confirm('¿Elegís esta oferta? Las demás quedan como no elegidas y le mostramos tu nombre y teléfono a este prestador.')) return;
 const { error } = await ST.supabaseClient.rpc('trabajo_elegir', { p_oferta: val });
 if (error) { ST.showToast(errTxt(error, 'elegir la oferta')); return; }
 ST.showToast('¡Listo! Ya podés escribirle por WhatsApp.');
 const t = S.abierto; delete S.ofertas[t]; await cargarMios(); cargarOfertas(t); return;
 }
 if (acc === 'cerrar') {
 const [id, estado] = val.split('|');
 if (estado === 'cancelado' && !confirm('¿Cancelás el pedido?')) return;
 if (estado === 'terminado' && !confirm('¿El trabajo está terminado? Después cada uno califica al otro.')) return;
 const { error } = await ST.supabaseClient.rpc('trabajo_cerrar', { p_trabajo: id, p_estado: estado });
 if (error) { ST.showToast(errTxt(error, 'cerrar el pedido')); return; }
 ST.showToast(estado === 'terminado' ? '¡Buenísimo! Ahora calificá cómo te fue.' : 'Pedido cancelado.');
 if (S.tab === 'ofertar') cargarParaOfertar(); else await cargarMios();
 return;
 }
 if (acc === 'estrella') { const [id, n] = val.split('|'); const c = S.calif[id] || (S.calif[id] = { r: 0, txt: '' }); c.r = Number(n); render(); return; }
 if (acc === 'calificar') { calificar(val); return; }
 if (acc === 'ofertar') { ofertar(val); return; }
 if (acc === 'retirar') {
 const { error } = await ST.supabaseClient.rpc('trabajo_retirar_oferta', { p_trabajo: val });
 if (error) { ST.showToast(errTxt(error, 'retirar la oferta')); return; }
 cargarParaOfertar(); return;
 }
}
function borrador(id) {
 const t = (S.paraOfertar || []).find(x => x.id === id) || {};
 return S.borradores[id] || (S.borradores[id] = { precio: t.mi_precio ? Math.round(t.mi_precio).toLocaleString('es-AR') : '', plazo: t.mi_plazo || '', msj: t.mi_mensaje || '' });
}
function actualizarPrecioOferta(id) {
 const t = (S.paraOfertar || []).find(x => x.id === id); if (!t) return;
 const el = document.getElementById(`trb-of-${id}`);
 if (el) el.innerHTML = comparaRef(precioNum(borrador(id).precio), t);
}
async function calificar(id) {
 const c = S.calif[id]; if (!c || !c.r) { ST.showToast('Elegí de 1 a 5 estrellas.'); return; }
 const { error } = await ST.supabaseClient.rpc('trabajo_resenar', { p_trabajo: id, p_rating: c.r, p_comentario: (c.txt || '').trim() || null });
 if (error) { ST.showToast(/trabajo_resenar/.test(error.message || '') ? 'Falta correr la migración 065.' : errTxt(error, 'enviar la calificación')); return; }
 delete S.calif[id];
 ST.showToast('¡Gracias por calificar!');
 if (S.tab === 'ofertar') cargarParaOfertar(); else { S.resenas[id] = true; render(); }
}
function onInput(e) {
 const d = e.target.dataset || {};
 if (d.trbCalif) { (S.calif[d.trbCalif] || (S.calif[d.trbCalif] = { r: 0, txt: '' })).txt = e.target.value; return; }
 if (d.trbM) {
 S.medidas[d.trbM] = String(e.target.value).replace(',', '.');
 const T = tipoDe(S.tipo), R = referencia(T, medidasDe(T));
 const el = document.getElementById('trb-ref-cant');
 if (!R.falta && el) el.textContent = `${f(R.cant, 2)} ${T.unidad}`;
 return;
 }
 if (d.trbQ) { S.q = e.target.value; const el = document.getElementById('trb-sug'); if (el) el.innerHTML = sugerencias(); return; }
 if (d.trbF === 'otroCant') {
 S.otroCant = e.target.value;
 const P = pedidoActual(), el = document.getElementById('trb-ref-cant');
 if (el) el.textContent = P.unidad === 'gl' ? 'Trabajo completo' : `${f(P.cant, 2)} ${P.unidad}`;
 return;
 }
 if (d.trbF) { S[d.trbF] = e.target.value; return; }
 if (d.trbPrecio) { borrador(d.trbPrecio).precio = e.target.value; actualizarPrecioOferta(d.trbPrecio); return; }
 if (d.trbPlazo) { borrador(d.trbPlazo).plazo = e.target.value; return; }
 if (d.trbMsj) { borrador(d.trbMsj).msj = e.target.value; }
}
function onChange(e) {
 const d = e.target.dataset || {};
 if (d.trbFotos) { sumarFotos(e.target.files || []); e.target.value = ''; return; }
 if (d.trbMat) { S.materiales = e.target.value; render(); return; }
 if (d.trbF === 'localidad') S.localidad = e.target.value;
 if (d.trbF === 'servicio' || d.trbF === 'otroUnidad') { S[d.trbF] = e.target.value; render(); return; }
 // (19/12) Medidas: sin render() al salir del campo. Volver a pintar todo borraba el campo siguiente
 // justo cuando la persona lo tocaba (en el celular se cerraba el teclado y se perdía lo escrito).
 // onInput ya actualiza S.medidas y la cantidad.
 if (d.trbM) return;
}

/** (24/11) Al cambiar la sesión: se vuelven a cargar pedidos y ficha. */
export function onAuthChange() {
 S.mios = null; S.prestador = undefined; S.paraOfertar = null; S.misOfertas = null; S.ofertas = {}; S.pushPrefs = { pedidos: false, mis_trabajos: false }; S.pushExplica = '';
 if (ST.state.currentView === 'trabajos') loadTrabajosView();
}
