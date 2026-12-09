// NEXOBRA - state.js
// Estado compartido, referencias al DOM y utilidades chicas.

 export const state = {
 currentView: 'home', // 'home' | 'catalog'
 pricingMode: 'venta', // 'venta' | 'computo'
 activeRubro: 'Todos',
 searchQuery: '',
 sortBy: 'relevance',
 viewMode: 'grid', // 'grid' | 'table'
 computoCart: JSON.parse(localStorage.getItem('nexobra_computo') || '[]'),
 excelProcessedRows: [],
 priceMonth: null, // "YYYY-MM-01", mes elegido por el usuario para EXPLORAR precios en el catálogo
 computoMonth: null, // "YYYY-MM-01", mes al que se recalcula TODO "Mi Cómputo" (independiente del anterior)
 // Calculadora de Obra (APU) -- sección separada de "Mi Cómputo" (ver
 // claude/estado-proyecto.md, decisión 03/11). apuBudgetItems es la lista
 // de tareas agregadas al presupuesto en curso (cada una con sus
 // componentes) -- misma idea que computoCart, pero con un nivel más de
 // anidamiento (tarea -> componentes) porque acá se arma por receta, no
 // ítem por ítem. apuMonth es independiente de computoMonth: cambiar el
 // mes en Mi Cómputo no debe recalcular un presupuesto de obra abierto.
 apuBudgetItems: JSON.parse(localStorage.getItem('nexobra_apu_budget') || '[]'),
 // Fases de obra del presupuesto en curso (05/11, a pedido del usuario:
 // "que el usuario pueda crear fases de obra... para así pedir
 // materiales por fase"). Cada fase es {localId, dbId, nombre, orden,
 // fechaEstimada, estado} -- dbId es null hasta el primer guardado (ver
 // saveApuBudget en apu.js). Cada item de apuBudgetItems referencia una
 // fase por su phase_id (= localId de una fase de esta lista, o null =
 // sin fase). Se persiste en localStorage con el mismo criterio que
 // apuBudgetItems, para no perder la organización si el usuario arma
 // las fases antes de guardar el presupuesto por primera vez.
 apuPhases: JSON.parse(localStorage.getItem('nexobra_apu_phases') || '[]'),
 apuMonth: null,
 compareNearbyProviders: false, // true = mostrar comparación con proveedores cercanos (Fase G2, ya no es un "modo" que reemplaza el precio)
 catalogPage: 1, // Fase G/F3: paginación del catálogo completo
 catalogPageSize: 25
 };

 // Serie de índices IPC cargada desde public.index_values (tabla real, no valores fijos).
 // Se completa en loadIndexSeries(); mientras no haya datos, se usa el factor estático
 // heredado (precioVenta / precioBase) como respaldo para no romper el catálogo.
 export const indexState = {
 seriesCode: 'ipc_materials_reference',
 values: {}, // { "2025-04-01": 8402.26, ... }
 months: [], // ["2016-12-01", ..., "2026-02-01"] ordenado
 loaded: false
 };

 export const REFERENCE_PRICE_INFO = {
 period: 'sin datos de índice cargados',
 updatedAt: '',
 source: 'Carga manual NEXOBRA',
 materialMethod: 'Precio base actualizado con la serie de IPC (INDEC) mes a mes'
 };

 export function monthLabel(dateStr) {
 if (!dateStr) return '';
 const d = new Date(`${dateStr}T00:00:00`);
 return d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
 }

 export const NOMBRE_MES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
 export function parsePeriodo(dateStr) {
 const d = new Date(`${dateStr}T00:00:00`);
 return { year: d.getFullYear(), monthIdx: d.getMonth() };
 }

 /**
 * Arma un par de <select> (año / mes) a partir de una lista de fechas "YYYY-MM-01",
 * mostrando solo los meses que realmente tienen datos cargados. Reutilizable para
 * el catálogo de materiales y para mano de obra.
 */
 export function wireYearMonthPicker(yearSelectEl, monthSelectEl, months, currentValue, onChange) {
 if (!yearSelectEl || !monthSelectEl || !months || months.length === 0) return;
 const parsed = months.map(m => ({ value: m, ...parsePeriodo(m) }));
 const years = [...new Set(parsed.map(p => p.year))].sort((a, b) => b - a);

 function monthsForYear(year) {
 return parsed.filter(p => p.year === year).sort((a, b) => b.monthIdx - a.monthIdx);
 }

 function renderMonths(year, preferredValue) {
 const opts = monthsForYear(year);
 monthSelectEl.innerHTML = opts.map(o => `<option value="${o.value}">${NOMBRE_MES[o.monthIdx]}</option>`).join('');
 const match = opts.find(o => o.value === preferredValue);
 monthSelectEl.value = match ? match.value : (opts[0] ? opts[0].value : '');
 }

 yearSelectEl.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
 const initial = parsed.find(p => p.value === currentValue) || parsed[parsed.length - 1];
 yearSelectEl.value = initial.year;
 renderMonths(initial.year, currentValue);

 yearSelectEl.onchange = () => {
 renderMonths(parseInt(yearSelectEl.value, 10), null);
 onChange(monthSelectEl.value);
 };
 monthSelectEl.onchange = () => onChange(monthSelectEl.value);
 }

 // Meses en los que HAY dato real tanto de IPC como de los 5 roles de UOCRA.
 // Es el único calendario que se le ofrece al usuario: así el presupuesto final
 // (materiales + mano de obra) siempre queda con una sola fecha de referencia.
 export const supabaseSettings = window.NEXOBRA_SUPABASE;
 export const hasSupabaseSettings = Boolean(
 supabaseSettings &&
 supabaseSettings.url &&
 supabaseSettings.publishableKey &&
 !supabaseSettings.url.includes('PEGAR_AQUI') &&
 !supabaseSettings.publishableKey.includes('PEGAR_AQUI') &&
 window.supabase
 );
 export const supabaseClient = hasSupabaseSettings
 ? window.supabase.createClient(supabaseSettings.url, supabaseSettings.publishableKey)
 : null;

 // --- AUTENTICACIÓN (Fase A) ---
 /**
 * Prepara un valor para insertarlo dentro de un atributo onclick='...' de
 * forma segura, sin importar qué caracteres tenga (comillas, apóstrofes,
 * acentos). JSON.stringify solo ya NO alcanza: si el string tiene una
 * comilla, rompe el atributo HTML y tira "Unexpected end of input" en
 * TODA la página, no solo en ese botón (bug real que encontramos: nombres
 * de proveedores con onclick="...${JSON.stringify(x)}..." rompían el parseo
 * de HTML apenas se renderizaba la tarjeta).
 * Uso: onclick='miFuncion(${ST.escAttr(valor)})' -- SIEMPRE con comillas
 * simples afuera del atributo.
 */
 export function escAttr(value) {
 return JSON.stringify(value).replace(/'/g, '&#39;').replace(/"/g, '&quot;');
 }

 /**
 * Escapa texto para insertarlo como CONTENIDO visible dentro de un innerHTML
 * (a diferencia de escAttr, que es para adentro de un atributo onclick).
 * Hace falta en TODO texto que haya escrito un usuario -- nombre de
 * proveedor, descripción, nombre de un material propuesto, nombre de un
 * presupuesto, datos de obra, motivo de rechazo, etc. -- para que alguien
 * no pueda cargar algo como '<img src=x onerror="...">' como su razón
 * social y que ese código se ejecute en la pantalla de otro usuario que
 * vea esa ficha (XSS). NO hace falta usarla con los datos de NUESTRO
 * catálogo curado (NEXOBRA_DATA), esos son confiables.
 */
 // (22/11-d) clase CSS segura para el estado de stock (el valor viene de la base)
export function stockClass(value) {
 return ['en_stock', 'a_pedido', 'agotado'].includes(value) ? value : 'agotado';
}

export function escapeHtml(value) {
 if (value === null || value === undefined) return '';
 return String(value)
 .replace(/&/g, '&amp;')
 .replace(/</g, '&lt;')
 .replace(/>/g, '&gt;')
 .replace(/"/g, '&quot;')
 .replace(/'/g, '&#39;');
 }

 /**
 * Neutraliza "inyección de fórmulas" en exportaciones a Excel: si un texto
 * escrito por un usuario (nombre de material, razón social, etc.) empieza
 * con =, +, -, @ o un tabulador, algunos Excel lo interpretan como el
 * inicio de una fórmula al abrir el archivo, no como texto literal -- un
 * vector de ataque conocido ("CSV/Excel injection"). Anteponerle un
 * apóstrofe fuerza a que se lea como texto plano, sin cambiar lo que se ve
 * en la celda. Usar SOLO en campos de texto (nombres, descripciones), no
 * en números.
 */
 export function sanitizeForExcel(value) {
 if (value === null || value === undefined) return value;
 const str = String(value);
 return /^[=+\-@\t\r]/.test(str) ? `'${str}` : value;
 }

 /**
 * Carga la librería de Excel (SheetJS/XLSX) recién la primera vez que
 * hace falta -- no en cada visita al sitio. Antes se cargaba siempre en
 * el <head>, aunque el visitante nunca tocara el cotizador de Excel; es
 * una librería bastante pesada, así que ahora se pide sola bajo demanda.
 * Todo lo que use el objeto global XLSX debe hacer
 * "await ST.ensureXlsxLoaded();" antes.
 */
 let xlsxLoadPromise = null;
 export function ensureXlsxLoaded() {
 if (window.XLSX) return Promise.resolve();
 if (xlsxLoadPromise) return xlsxLoadPromise;
 xlsxLoadPromise = new Promise((resolve, reject) => {
 const script = document.createElement('script');
 // (22/11, seguridad) 0.18.5 tenía vulnerabilidades al leer archivos armados a propósito
 // (CVE-2023-30533 y CVE-2024-22363). Las versiones corregidas solo se publican en el
 // CDN oficial de SheetJS. Ese CDN no manda el header CORS, así que acá no se puede
 // usar integrity: queda fijada la versión exacta.
 script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
 script.onload = () => resolve();
 script.onerror = () => reject(new Error('No se pudo cargar la librería de Excel. Revisá tu conexión e intentá de nuevo.'));
 document.head.appendChild(script);
 });
 return xlsxLoadPromise;
 }

 /**
 * Igual que ensureXlsxLoaded, pero para Chart.js -- solo hace falta en el
 * gráfico de evolución del IPC dentro de "Quiénes Somos", así que no tiene
 * sentido cargarlo en cada visita al sitio.
 */
 let chartJsLoadPromise = null;
 export function ensureChartJsLoaded() {
 if (window.Chart) return Promise.resolve();
 if (chartJsLoadPromise) return chartJsLoadPromise;
 chartJsLoadPromise = new Promise((resolve, reject) => {
 const script = document.createElement('script');
 script.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.6.2/dist/chart.umd.min.js';
 // (22/11, seguridad) Subresource Integrity: si el CDN entrega otro archivo, el navegador no lo ejecuta.
 script.integrity = 'sha384-wFIO1nJgUOP2XDesMi2Xqyej8+jLnzOfBrJbdvz7Pp+UI88xOiL08fKFupi2KqR0';
 script.crossOrigin = 'anonymous';
 script.onload = () => resolve();
 script.onerror = () => reject(new Error('No se pudo cargar el gráfico. Revisá tu conexión e intentá de nuevo.'));
 document.head.appendChild(script);
 });
 return chartJsLoadPromise;
 }

 /**
 * Igual que ensureXlsxLoaded/ensureChartJsLoaded, pero para jsPDF -- solo
 * hace falta cuando un proveedor descarga su informe mensual en PDF desde
 * su panel, así que no tiene sentido cargarlo en cada visita al sitio.
 * Expone window.jspdf.jsPDF una vez cargado.
 */
 let pdfLibsLoadPromise = null;
 export function ensurePdfLibsLoaded() {
 if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
 if (pdfLibsLoadPromise) return pdfLibsLoadPromise;
 pdfLibsLoadPromise = new Promise((resolve, reject) => {
 const script = document.createElement('script');
 // (26/11, hardening) 2.5.2 → 4.2.1: la 2.5.2 tenía vulnerabilidades conocidas (ReDoS, DoS, inyección en PDF;
 // GHSA-w532-jxjh-hjhj, GHSA-8mvj-3j78-4qmw, GHSA-pqxr-3g65-p328). Hash verificado contra el CDN.
 script.src = 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js';
 script.integrity = 'sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3';
 script.crossOrigin = 'anonymous';
 script.onload = () => resolve();
 script.onerror = () => reject(new Error('No se pudo cargar el generador de PDF. Revisá tu conexión e intentá de nuevo.'));
 document.head.appendChild(script);
 });
 return pdfLibsLoadPromise;
 }

 /**
 * Achica una imagen en el navegador ANTES de subirla (06/11, para las fotos
 * de trabajos realizados de los proveedores -- "reducir al máximo el
 * impacto en el almacenamiento"): la redibuja en un <canvas> a como mucho
 * `maxDim` px de lado más largo y la recodifica como JPEG a `quality`. El
 * logo de proveedor (uploadProviderLogo en provider.js) no pasa por esto
 * todavía -- solo chequea un tope de 2MB en crudo -- pero esta función
 * queda genérica a propósito para poder reusarla ahí más adelante si hace
 * falta.
 */
 export function compressImageForUpload(file, { maxDim = 1280, quality = 0.72 } = {}) {
 return new Promise((resolve, reject) => {
 const url = URL.createObjectURL(file);
 const img = new Image();
 img.onload = () => {
 let { width, height } = img;
 if (width > maxDim || height > maxDim) {
 if (width >= height) { height = Math.round(height * (maxDim / width)); width = maxDim; }
 else { width = Math.round(width * (maxDim / height)); height = maxDim; }
 }
 const canvas = document.createElement('canvas');
 canvas.width = width;
 canvas.height = height;
 const ctx = canvas.getContext('2d');
 ctx.drawImage(img, 0, 0, width, height);
 URL.revokeObjectURL(url);
 canvas.toBlob((blob) => {
 if (blob) resolve(blob);
 else reject(new Error('No se pudo procesar la imagen.'));
 }, 'image/jpeg', quality);
 };
 img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen — ¿es un archivo de imagen válido?')); };
 img.src = url;
 });
 }

 /**
 * Para mostrar un error de la base al usuario SIN exponer el mensaje
 * técnico crudo de Postgres/Supabase (que puede ser confuso o revelar de
 * más). El error real queda en la consola del navegador, para quien
 * necesite diagnosticarlo.
 */
 export function friendlyError(error, context) {
 console.error(`[NEXOBRA] ${context}:`, error);
 return 'No se pudo cargar esto en este momento. Probá de nuevo en un rato.';
 }

 /**
 * Registra una búsqueda para la analítica del admin (qué se busca y con
 * cuántos resultados) -- lo más valioso son las búsquedas con 0
 * resultados. Con debounce: espera a que la persona deje de escribir un
 * momento antes de guardar, para no llenar la tabla con cada letra.
 */
 let searchLogTimeout = null;
 export function logSearch(query, resultsCount, source = 'catalogo') {
 if (!query || query.trim().length < 2) return;
 clearTimeout(searchLogTimeout);
 searchLogTimeout = setTimeout(() => {
 if (!supabaseClient) return;
 logEvent('search', source);
 supabaseClient.from('search_log').insert({
 query: query.trim(),
 results_count: resultsCount,
 user_id: authState.user?.id || null
 }).then(({ error }) => {
 if (error) console.warn('No se pudo registrar la búsqueda:', error.message);
 });
 }, 1200);
 }

 /**
 * Registra una "interacción" de un usuario con un proveedor puntual, para
 * alimentar el dashboard de estadísticas del proveedor (Mi Proveedor):
 * cuántas consultas recibe, por qué material, a qué distancia, etc.
 * Fire-and-forget: si falla, no debe romper ni frenar nada de la UI (por
 * eso no se espera el resultado ni se muestra ningún error al usuario).
 * Funciona también para usuarios sin login (user_id queda null).
 */
 export function logProviderInteraction(branchId, providerId, eventType, materialId, materialName, distanceKm) {
 if (!supabaseClient || !branchId || !providerId || !eventType) return;
 if (eventType === 'whatsapp_click') logEvent('provider_contact', 'whatsapp');
 supabaseClient.from('provider_interaction_events').insert({
 branch_id: branchId,
 provider_id: providerId,
 event_type: eventType,
 material_id: materialId || null,
 material_name: materialName || null,
 distance_km: (distanceKm === undefined || distanceKm === null || isNaN(distanceKm)) ? null : distanceKm,
 user_id: authState.user?.id || null
 }).then(({ error }) => {
 if (error) console.warn('No se pudo registrar la interacción con el proveedor:', error.message);
 });
 }

 /**
 * Registra UNA visita a la web, para el contador del home ("Visitas a la
 * web"). Se cuenta una vez por pestaña/sesión de navegador (guardado en
 * sessionStorage), no una por cada cambio de vista dentro de la SPA --
 * cambiar de "Catálogo" a "Proveedores" no es una visita nueva. Igual que
 * logProviderInteraction: fire-and-forget, funciona sin login, si falla
 * no rompe nada visible para el usuario.
 */
 export function logSiteVisit() {
 if (!supabaseClient) return;
 try {
 if (sessionStorage.getItem('nexobra_visit_logged')) return;
 sessionStorage.setItem('nexobra_visit_logged', '1');
 } catch (err) {
 // Si sessionStorage no está disponible (privado/bloqueado), se sigue
 // igual -- en el peor caso esa visita se cuenta de más, no rompe nada.
 }
 // (16/11, tablero del administrador) Además del path, se guarda de
 // dónde llegó la visita -- solo el dominio del sitio anterior (nunca la
 // URL completa), las etiquetas utm_* del link si las trae, el tipo de
 // pantalla, si el navegador ya había entrado antes y un id de sesión
 // al azar que no identifica a la persona (sirve para armar el embudo:
 // cuántas visitas buscaron algo, cuántas contactaron a un proveedor).
 // Si la migración 032 todavía no se corrió, esas columnas no existen:
 // se reintenta con el path solo, como antes, para no perder la visita.
 const row = { path: window.location.pathname, ...getVisitOrigin() };
 supabaseClient.from('site_visits').insert(row).then(({ error }) => {
 if (!error) return;
 supabaseClient.from('site_visits').insert({ path: window.location.pathname }).then(({ error: e2 }) => {
 if (e2) console.warn('No se pudo registrar la visita:', e2.message);
 });
 });
 }

 /** Id de sesión al azar (uno por pestaña), compartido entre la visita y los eventos. No identifica a la persona ni se guarda entre visitas. */
 export function getSessionId() {
 try {
 let sid = sessionStorage.getItem('nexobra_sid');
 if (!sid) {
 sid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
 sessionStorage.setItem('nexobra_sid', sid);
 }
 return sid;
 } catch (err) {
 return null;
 }
 }

 function getVisitOrigin() {
 const clip = (v, n) => (v ? String(v).slice(0, n) : null);
 let referrerHost = null;
 try {
 if (document.referrer) {
 const host = new URL(document.referrer).hostname;
 if (host && host !== window.location.hostname) referrerHost = host;
 }
 } catch (err) { /* referrer ilegible: se deja vacío */ }
 const params = new URLSearchParams(window.location.search);
 let isReturning = false;
 try {
 isReturning = !!localStorage.getItem('nexobra_seen');
 localStorage.setItem('nexobra_seen', '1');
 } catch (err) { /* sin localStorage: se cuenta como nueva */ }
 const w = window.innerWidth || 0;
 return {
 session_id: getSessionId(),
 referrer_host: clip(referrerHost, 120),
 utm_source: clip(params.get('utm_source'), 60),
 utm_medium: clip(params.get('utm_medium'), 60),
 utm_campaign: clip(params.get('utm_campaign'), 60),
 device: w < 768 ? 'mobile' : (w < 1024 ? 'tablet' : 'desktop'),
 is_returning: isReturning
 };
 }

 /**
  * (16/11, tablero del administrador) Registra un paso del recorrido de una
  * visita: buscó, agregó una tarea a la Calculadora, contactó a un
  * proveedor, empezó o terminó un registro, guardó/compartió/exportó un
  * presupuesto. Fire-and-forget como el resto: si falla (por ejemplo,
  * porque la migración 032 todavía no se corrió) no rompe nada visible.
  */
 const SITE_EVENTS = ['search', 'apu_task_added', 'register_prompt', 'signup_start', 'signup', 'provider_contact', 'provider_cta', 'save_budget', 'share_budget', 'export']; // provider_cta: migración 034
 export function logEvent(event, detail) {
 if (!supabaseClient || !SITE_EVENTS.includes(event)) return;
 supabaseClient.from('site_events').insert({
 session_id: getSessionId(),
 event,
 detail: detail ? String(detail).slice(0, 120) : null,
 user_id: authState.user?.id || null
 }).then(({ error }) => {
 if (error) console.warn('No se pudo registrar el evento:', error.message);
 });
 }

 /** Formatea un entero con separador de miles en formato argentino (ej. 1.234). Para contadores, no para plata (eso es formatMoney). */
 export function formatInt(n) {
 if (n === null || n === undefined || isNaN(n)) return '0';
 return new Intl.NumberFormat('es-AR').format(n);
 }

 /**
  * Auditoría 12/11, falla 2: cantidades con coma decimal y punto de miles,
  * como se leen en Argentina. Antes se mostraban con toFixed(3) -- "441.220
  * un" se leía cuatrocientos cuarenta y un mil. Hasta 3 decimales por
  * debajo de 1 (0,362 m³), 2 por encima (441,22 un), sin ceros sobrantes
  * (30 hs, no 30,000). Solo para MOSTRAR: los <input type="number"> y los
  * Excel siguen recibiendo el número crudo.
  */
 const qtyFormatSmall = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
 const qtyFormatLarge = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
 export function formatQty(n) {
 const v = Number(n);
 if (!isFinite(v)) return '0';
 return (Math.abs(v) < 1 ? qtyFormatSmall : qtyFormatLarge).format(v);
 }

 /** Porcentaje con coma decimal (ej. 12,5 %), para incidencias y similares. */
 export function formatPct(n, decimals = 2) {
 const v = Number(n);
 if (!isFinite(v)) return '0';
 return new Intl.NumberFormat('es-AR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
 }

 /**
  * Auditoría 12/11, falla 10: lee un número escrito como texto en una
  * planilla, en formato argentino o internacional. parseFloat("12.000,50")
  * daba 12. Reglas: si hay punto Y coma, el último de los dos es el
  * decimal; con solo coma, la coma es decimal (12,5); con solo punto, si
  * hay varios o exactamente 3 dígitos después, es separador de miles
  * (12.000 → 12000), si no es decimal (12.5). Las celdas que la planilla ya
  * guarda como número se devuelven tal cual. Devuelve NaN si no hay número.
  */
 export function parseLocaleNumber(value) {
 if (typeof value === 'number') return value;
 if (value === null || value === undefined) return NaN;
 let txt = String(value).trim().replace(/[^\d.,-]/g, '');
 if (!txt || !/\d/.test(txt)) return NaN;
 const lastDot = txt.lastIndexOf('.');
 const lastComma = txt.lastIndexOf(',');
 if (lastDot !== -1 && lastComma !== -1) {
 if (lastComma > lastDot) txt = txt.replace(/\./g, '').replace(',', '.');
 else txt = txt.replace(/,/g, '');
 } else if (lastComma !== -1) {
 txt = (txt.match(/,/g).length > 1) ? txt.replace(/,/g, '') : txt.replace(',', '.');
 } else if (lastDot !== -1) {
 const dots = txt.match(/\./g).length;
 const after = txt.length - lastDot - 1;
 if (dots > 1 || after === 3) txt = txt.replace(/\./g, '');
 }
 return parseFloat(txt);
 }

 // (22/09) Comparte una URL usando el selector nativo del celular/navegador
 // (WhatsApp, Instagram, mail, etc. aparecen solos ahí) cuando está
 // disponible -- si no (la mayoría de las notebooks/PC de escritorio no lo
 // soportan), cae a copiar el link al portapapeles, mismo comportamiento
 // que ya tenían los botones " Copiar link". `title`/`text` son
 // opcionales, van en el mensaje que arma el selector nativo (ej. WhatsApp
 // los usa como el texto que acompaña al link).
 export function shareOrCopyLink(url, title = 'NEXOBRA', text = '') {
 if (navigator.share) {
 navigator.share({ title, text, url }).catch((err) => {
 // AbortError: el usuario cerró el selector sin elegir nada -- no es un error real, no mostrar nada.
 if (err && err.name !== 'AbortError') {
 navigator.clipboard.writeText(url).then(
 () => showToast('No se pudo abrir el selector — copiamos el link al portapapeles.'),
 () => showToast('No se pudo compartir ni copiar — copialo a mano: ' + url)
 );
 }
 });
 return;
 }
 navigator.clipboard.writeText(url).then(
 () => showToast('Tu navegador no tiene selector de compartir — copiamos el link al portapapeles.'),
 () => showToast('No se pudo copiar — copialo a mano: ' + url)
 );
 }

 /**
 * (18/11, auditoría 12/11) Antigüedad de un precio de proveedor (reported_at)
 * para mostrarle a la gente: "hoy", "hace 5 días", "hace 3 meses". stale =
 * más de 60 días: se muestra en otro color, porque puede estar desactualizado.
 */
 export function formatOfferAge(dateStr) {
 if (!dateStr) return null;
 const d = new Date(dateStr);
 if (isNaN(d)) return null;
 const dias = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
 let text;
 if (dias === 0) text = 'actualizado hoy';
 else if (dias === 1) text = 'actualizado ayer';
 else if (dias < 30) text = `actualizado hace ${dias} días`;
 else if (dias < 60) text = 'actualizado hace 1 mes';
 else if (dias < 365) text = `actualizado hace ${Math.floor(dias / 30)} meses`;
 else text = 'actualizado hace más de un año';
 return { text, dias, stale: dias > 60, date: d.toLocaleDateString('es-AR') };
 }

 /** Etiqueta HTML lista para usar ("actualizado hace 5 días", en gris; en ámbar si tiene más de 60 días). '' si no hay fecha. */
 export function offerAgeTag(dateStr) {
 const age = formatOfferAge(dateStr);
 if (!age) return '';
 return `<span class="offer-age${age.stale ? ' stale' : ''}" title="Precio cargado por el proveedor el ${age.date}${age.stale ? '. Puede estar desactualizado: confirmalo antes de comprar.' : ''}">${age.text}</span>`;
 }

 /**
 * (01/12) Trae TODAS las filas de una consulta, de a 1000. Supabase corta cada
 * respuesta en 1000 filas: con 1257 materiales y 1792 componentes de APU, el
 * catálogo y la Calculadora estaban quedando incompletos (129 APU en $ 0).
 * "armar" devuelve la consulta nueva cada vez (con un .order() estable).
 */
 export async function traerTodo(armar, tam = 1000) {
 const filas = [];
 for (let desde = 0; desde < 200000; desde += tam) {
 const { data, error } = await armar().range(desde, desde + tam - 1);
 if (error) return { data: filas.length ? filas : null, error };
 filas.push(...(data || []));
 if (!data || data.length !== tam) break; // menos de una página (o un servidor que no respeta el rango): fin
 }
 return { data: filas, error: null };
 }

 export function formatMoney(amount) {
 if (isNaN(amount)) return '$ 0,00';
 return new Intl.NumberFormat('es-AR', {
 style: 'currency',
 currency: 'ARS',
 minimumFractionDigits: 2,
 maximumFractionDigits: 2
 }).format(amount);
 }

 export function normalizeText(text) {
 if (!text) return '';
 return text.toString()
 .toLowerCase()
 .normalize("NFD")
 .replace(/[\u0300-\u036f]/g, "")
 .replace(/[^a-z0-9\s]/g, " ")
 .replace(/\s+/g, " ")
 .trim();
 }

 /** "Corralón Oberá S.A." -> "corralon-obera-sa" -- para armar la página pública de cada proveedor. */
 /**
 * URL única de cada material (SEO, 16/11): /material/<ID>-<nombre>. Tiene
 * que dar EXACTAMENTE lo mismo que materialPath() de worker.js (que arma el
 * sitemap y redirige cualquier otra variante a esta).
 */
 export function materialPath(id, denominacion) {
 const slug = String(denominacion || '')
 .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
 .toLowerCase()
 .replace(/[^a-z0-9]+/g, '-')
 .replace(/^-+|-+$/g, '')
 .slice(0, 80)
 .replace(/-+$/g, '');
 return `/material/${id}${slug ? '-' + slug : ''}`;
 }

 export function slugify(text) {
 const base = (text || '')
 .toString()
 .normalize('NFD')
 .replace(/[̀-ͯ]/g, '')
 .toLowerCase()
 .replace(/[^a-z0-9]+/g, '-')
 .replace(/^-+|-+$/g, '')
 .slice(0, 60);
 return base || 'proveedor';
 }

 /**
 * Genera un slug único para la página pública de una sucursal nueva, a
 * partir del nombre comercial del proveedor. Si ya existe (dos proveedores
 * con el mismo nombre, por ejemplo), le agrega un sufijo numérico hasta
 * encontrar uno libre. Se llama UNA sola vez, al crear la sucursal -- el
 * slug de una sucursal ya existente nunca se regenera (es el link que el
 * proveedor ya puede haber compartido).
 */
 export async function generateUniqueBranchSlug(businessName) {
 const base = slugify(businessName);
 let candidate = base;
 let suffix = 2;
 // eslint-disable-next-line no-constant-condition
 while (true) {
 // (22/11-d) sec_slug_libre (migración 044) ve también los slugs de las fichas
 // en borrador, que por RLS ya no se leen desde la tabla. Si la función todavía
 // no existe, se usa la lectura directa de antes.
 const { data: libre, error: errLibre } = await supabaseClient.rpc('sec_slug_libre', { p_slug: candidate });
 if (!errLibre && typeof libre === 'boolean') {
 if (libre) return candidate;
 } else {
 const { data } = await supabaseClient.from('provider_branches').select('id').eq('slug', candidate).maybeSingle();
 if (!data) return candidate;
 }
 candidate = `${base}-${suffix}`;
 suffix += 1;
 }
 }

 export function formatFactor(factor) {
 return new Intl.NumberFormat('es-AR', {
 minimumFractionDigits: 3,
 maximumFractionDigits: 3
 }).format(factor);
 }

 /** "abr-25" -> "2025-04-01" (para buscar el índice de mes base de cada material) */
 export function baseLabelToDate(label) {
 const MESES = { ene:1, feb:2, mar:3, abr:4, may:5, jun:6, jul:7, ago:8, sep:9, sept:9, oct:10, nov:11, dic:12 };
 const match = /^([a-záéíóú]{3,4})-(\d{2})$/i.exec((label || '').trim());
 if (!match) return null;
 const mes = MESES[match[1].toLowerCase()];
 if (!mes) return null;
 return `20${match[2]}-${String(mes).padStart(2, '0')}-01`;
 }

 /**
 * Calcula el precio actualizado de un material al mes elegido por el usuario
 * (state.priceMonth), usando la serie real de IPC cargada en indexState.
 * Si todavía no hay serie cargada (Supabase sin datos, o carga en curso),
 * cae al factor estático precioVenta/precioBase como respaldo para no romper
 * la vista, pero deja marcado dynamic:false para que la UI lo aclare.
 */
 export function showToast(message, { actionLabel = null, onAction = null } = {}) {
 const toast = document.createElement('div');
 toast.className = 'toast';
 toast.innerHTML = `
 <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F5B000" stroke-width="2.5">
 <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
 <polyline points="22 4 12 14.01 9 11.01"></polyline>
 </svg>
 <span></span>
 `;
 // El mensaje se pone con textContent (no innerHTML): así, si en algún
 // lugar del código un toast llega a mostrar un dato que escribió un
 // usuario (nombre de proveedor, etc.), nunca se interpreta como HTML.
 toast.querySelector('span').textContent = message;
 // (18/11) Toast con acción, ej. "Agregado ✓ · Ver mi presupuesto". Dura
 // un poco más para que dé tiempo a tocarlo.
 if (actionLabel && typeof onAction === 'function') {
 const btn = document.createElement('button');
 btn.type = 'button';
 btn.className = 'toast-action';
 btn.textContent = actionLabel;
 btn.addEventListener('click', () => { toast.remove(); onAction(); });
 toast.appendChild(btn);
 }
 toastContainer.appendChild(toast);
 setTimeout(() => {
 toast.style.opacity = '0';
 toast.style.transform = 'translateY(10px)';
 toast.style.transition = '0.3s ease';
 setTimeout(() => toast.remove(), 300);
 }, actionLabel ? 5000 : 2800);
 }

 // --- NAVIGATION VIEW SWITCHER ---
 export function singularize(word) {
 if (word.length > 4 && word.endsWith('es')) return word.slice(0, -2);
 if (word.length > 3 && word.endsWith('s')) return word.slice(0, -1);
 return word;
 }

 // --- FILTER & SORT LOGIC ---
 export const laborState = { roles: [], months: [], loaded: false };
 export const authState = { user: null, profile: null };
 export const computationState = { currentId: null };

 // --- CALCULADORA DE OBRA (APU) ---
 // Catálogo de referencia (apu_tasks/apu_task_components/apu_labor_rates/
 // apu_equipment_rates, cargados por NEXOBRA vía migración 018) una vez
 // por sesión -- ver Apu.loadApuCatalog() en js/apu.js.
 export const apuCatalogState = {
 loaded: false,
 loading: false,
 tasks: [], // filas de apu_tasks
 componentsByTask: {}, // apu_task_id -> filas de apu_task_components
 laborRates: [], // filas de apu_labor_rates
 equipmentRates: [], // filas de apu_equipment_rates
 herramientasRateId: null // id (en apu_equipment_rates) de "Herramientas Manuales", resuelto por nombre, no hardcodeado
 };
 // Metadatos del presupuesto de obra en curso -- espeja computationState +
 // los campos de obra_* del drawer de Mi Cómputo, más lo que es propio de
 // esta calculadora (factor k opcional, a nivel de todo el presupuesto).
 export const apuBudgetMeta = {
 currentId: null,
 name: 'Mi presupuesto de obra',
 locality: null,
 obraNombre: '',
 obraUbicacion: '',
 obraComitente: '',
 obraReferencia: '',
 kFactor: null,
 // Coeficientes del Factor K (migración 028) -- de estos 4, nexobra
 // calcula kFactor solo (ver computeKFactor en apu.js), igual que el
 // Excel de referencia del usuario (hoja "Índices"). null = el usuario
 // todavía no cargó ese coeficiente (o el presupuesto es de antes de
 // este cambio y solo tiene el kFactor final, sin coeficientes).
 kGastosGenerales: null,
 kBeneficio: null,
 kIibb: null,
 kIva: null
 };
 export const providerState = { provider: null, branch: null, offers: [], excelPending: [] };
 export const DEFAULT_MAP_CENTER = { lat: -27.4864, lng: -55.1199 };
 export const mapState = { map: null, markers: [], center: { ...DEFAULT_MAP_CENTER }, radiusKm: 25, initialized: false, filterMaterialId: null, filterMaterialName: null, offerPickerCartIndex: null };
 export const directoryState = { center: { ...DEFAULT_MAP_CENTER }, radiusKm: 50, categoryId: null, categories: [], searchQuery: '', grupo: 'materiales' }; // (09/12) grupo: materiales | oficios | profesionales
 export const providerPricesState = { loaded: false, byMaterial: {} };
 export const favoritesState = { ids: new Set(), loaded: false };
 export const alertsState = { byMaterial: {}, loaded: false };
 // "Recibir sus ofertas por mail" -- distinto de favoritesState (guardar el
 // proveedor para contactarlo rápido): esto es pedirle al proveedor que te
 // avise por mail cuando manda sus ofertas del día/semana.
 export const offerSubscriptionsState = { ids: new Set(), loaded: false };
 export const categoryAlertsState = { byCategoryId: {}, loaded: false }; // "avisame de proveedores nuevos de este rubro cerca mío" (distinto de alertsState, que es por material)
 // Comparador de ofertas: hasta 2 ofertas (de distintas marcas/proveedores,
 // para el mismo material) elegidas desde el panel "ofertas cercanas" en el
 // mapa, para verlas lado a lado. Se vacía al cerrar el comparador o al
 // buscar un material distinto.
 export const compareState = { materialId: null, materialName: null, items: [] };
 export const homeView = document.getElementById('home-view');
 export const catalogView = document.getElementById('catalog-view');
 export const laborView = document.getElementById('labor-view');
 export const myComputationsView = document.getElementById('my-computations-view');

 // Nav elements
 export const navBrandLogo = document.getElementById('nav-brand-logo');
 export const navBtnCatalogo = document.getElementById('nav-btn-catalogo');
 export const navBtnManoObra = document.getElementById('nav-btn-manoobra');
 export const btnBackHome = document.getElementById('btn-back-home');

 // Search & Hub elements
 export const rubrosHubGrid = document.getElementById('rubros-hub-grid');
 export const catalogSearchInput = document.getElementById('catalog-search-input');
 export const catalogCurrentRubro = document.getElementById('catalog-current-rubro');
 export const catalogHeaderTitle = document.getElementById('catalog-header-title');
 export const catalogHeaderSubtitle = document.getElementById('catalog-header-subtitle');

 // Catalog Controls
 export const rubrosFilterContainer = document.getElementById('rubros-filter-container');
 export const productsGrid = document.getElementById('products-grid');
 export const productsTableView = document.getElementById('products-table-view');
 export const productsTableBody = document.getElementById('products-table-body');
 export const visibleCount = document.getElementById('visible-count');
 export const activeFilterLabel = document.getElementById('active-filter-label');
 export const sortSelect = document.getElementById('sort-select');

 export const modeVentaBtn = document.getElementById('mode-venta');
 export const modeComputoBtn = document.getElementById('mode-computo');
 export const btnViewGrid = document.getElementById('btn-view-grid');
 export const btnViewTable = document.getElementById('btn-view-table');
 export const sourceReferenceBtn = document.getElementById('source-reference');
 export const referencePriceStatus = document.getElementById('reference-price-status');

 // Drawer Elements
 export const computoDrawer = document.getElementById('computo-drawer');
 export const drawerBackdrop = document.getElementById('drawer-backdrop');
 export const btnOpenDrawer = document.getElementById('btn-open-drawer');
 export const drawerCloseBtn = document.getElementById('drawer-close-btn');
 export const drawerBody = document.getElementById('drawer-body');
 export const drawerTotalItems = document.getElementById('drawer-total-items');
 export const drawerSubtotal = document.getElementById('drawer-subtotal');
 export const drawerTotal = document.getElementById('drawer-total');
 export const headerCartCount = document.getElementById('header-cart-count');
 export const btnPrintComputo = document.getElementById('btn-print-computo');
 export const btnExportPresupuestoReferencia = document.getElementById('btn-export-presupuesto-referencia');
 export const btnExportListaCompra = document.getElementById('btn-export-lista-compra');
 export const btnCopyComputo = document.getElementById('btn-copy-computo');
 export const btnClearComputo = document.getElementById('btn-clear-computo');
 export const toastContainer = document.getElementById('toast-container');

 // Excel Modal Elements
 export const btnOpenExcelModal = document.getElementById('btn-open-excel-modal');
 export const excelModal = document.getElementById('excel-modal');
 export const excelModalBackdrop = document.getElementById('excel-modal-backdrop');
 export const excelModalCloseBtn = document.getElementById('excel-modal-close-btn');
 export const excelDropzone = document.getElementById('excel-dropzone');
 export const excelFileInput = document.getElementById('excel-file-input');
 export const btnBrowseFile = document.getElementById('btn-browse-file');
 export const btnDownloadTemplate = document.getElementById('btn-download-template');
 export const customFactorField = document.getElementById('custom-factor-field');
 export const customFactorInput = document.getElementById('custom-factor-input');
 export const excelPricingMode = document.getElementById('excel-pricing-mode');
 export const excelResultsContainer = document.getElementById('excel-results-container');
 export const excelPreviewTbody = document.getElementById('excel-preview-tbody');
 export const excelStatsText = document.getElementById('excel-stats-text');
 export const btnDownloadProcessedExcel = document.getElementById('btn-download-processed-excel');
 export const btnSaveExcelToComputo = document.getElementById('btn-save-excel-to-computo');
 export const btnOpenAuthModal = document.getElementById('btn-open-auth-modal');
 export const authModal = document.getElementById('auth-modal');
 export const authModalBackdrop = document.getElementById('auth-modal-backdrop');
 export const authModalCloseBtn = document.getElementById('auth-modal-close-btn');
 export const authTabLogin = document.getElementById('auth-tab-login');
 export const authTabRegister = document.getElementById('auth-tab-register');
 export const authFormLogin = document.getElementById('auth-form-login');
 export const authFormRegister = document.getElementById('auth-form-register');
 export const authErrorMsg = document.getElementById('auth-error-msg');
 export const authInfoMsg = document.getElementById('auth-info-msg');
 export const btnForgotPassword = document.getElementById('btn-forgot-password');
 export const btnGoogleAuth = document.getElementById('btn-google-auth');
 export const authHeaderLabel = document.getElementById('auth-header-label');
 export const authDropdown = document.getElementById('auth-dropdown');
 export const btnLogout = document.getElementById('btn-logout');
 export const profileModal = document.getElementById('profile-modal');
 export const profileModalBackdrop = document.getElementById('profile-modal-backdrop');
 export const profileModalCloseBtn = document.getElementById('profile-modal-close-btn');
 export const profileForm = document.getElementById('profile-form');
 export const profileErrorMsg = document.getElementById('profile-error-msg');
 export const profileInfoMsg = document.getElementById('profile-info-msg');
 export const btnOpenProfile = document.getElementById('btn-open-profile');
 export const roleModal = document.getElementById('role-modal');
 export const roleModalBackdrop = document.getElementById('role-modal-backdrop');
 export const roleForm = document.getElementById('role-form');
 export const roleErrorMsg = document.getElementById('role-error-msg');
 export const drawerComputationName = document.getElementById('drawer-computation-name');
 export const drawerObraNombre = document.getElementById('drawer-obra-nombre');
 export const drawerObraUbicacion = document.getElementById('drawer-obra-ubicacion');
 export const drawerObraComitente = document.getElementById('drawer-obra-comitente');
 export const drawerObraReferencia = document.getElementById('drawer-obra-referencia');
 export const btnSaveComputation = document.getElementById('btn-save-computation');
 export const btnSaveComputationLabel = document.getElementById('btn-save-computation-label');
 export const btnOpenMyComputations = document.getElementById('btn-open-my-computations');
 export const myComputationsList = document.getElementById('my-computations-list');
 export const btnNewComputation = document.getElementById('btn-new-computation');
 export const btnOpenMyProvider = document.getElementById('btn-open-my-provider');
 export const providerView = document.getElementById('provider-view');
 export const providerProfileForm = document.getElementById('provider-profile-form');
 export const providerProfileStatus = document.getElementById('provider-profile-status');
 export const providerAddSearch = document.getElementById('provider-add-search');
 export const providerAddResults = document.getElementById('provider-add-results');
 export const providerExcelInput = document.getElementById('provider-excel-input');
 export const providerExcelPreview = document.getElementById('provider-excel-preview');
 export const btnConfirmProviderExcel = document.getElementById('btn-confirm-provider-excel');
 export const providerCatalogList = document.getElementById('provider-catalog-list');
 export const providerBulkPercent = document.getElementById('provider-bulk-percent');
 export const btnApplyBulkPercent = document.getElementById('btn-apply-bulk-percent');
 export const mapStatusMsg = document.getElementById('map-status-msg');
 export const mapBranchPanel = document.getElementById('map-branch-panel');
 export const mapRadiusSelect = document.getElementById('map-radius-select');
 export const btnGeolocate = document.getElementById('btn-geolocate');
 export const offerPickerModal = document.getElementById('offer-picker-modal');
 export const offerPickerModalBackdrop = document.getElementById('offer-picker-modal-backdrop');
 export const offerPickerModalCloseBtn = document.getElementById('offer-picker-modal-close-btn');
 export const newMaterialModal = document.getElementById('new-material-modal');
 export const newMaterialModalBackdrop = document.getElementById('new-material-modal-backdrop');
 export const newMaterialModalCloseBtn = document.getElementById('new-material-modal-close-btn');
 export const btnSubmitNewMaterial = document.getElementById('btn-submit-new-material');
 export const btnOpenNewMaterialAdmin = document.getElementById('btn-open-new-material-admin');
 export const offerPickerSubtitle = document.getElementById('offer-picker-subtitle');
 export const offerPickerResults = document.getElementById('offer-picker-results');

 export const materialHistoryModal = document.getElementById('material-history-modal');
 export const materialHistoryModalBackdrop = document.getElementById('material-history-modal-backdrop');
 export const materialHistorySubtitle = document.getElementById('material-history-subtitle');
 export const materialHistoryStatus = document.getElementById('material-history-status');
 export const materialHistoryChart = document.getElementById('material-history-chart');

 // --- CALCULADORA DE OBRA (APU) -- Fase 1 ---
 export const apuView = document.getElementById('apu-view');
 export const myApuBudgetsView = document.getElementById('my-apu-budgets-view');
 export const apuTaskSearch = document.getElementById('apu-task-search');
 export const apuTaskRubroFilter = document.getElementById('apu-task-rubro-filter');
 export const apuTaskResults = document.getElementById('apu-task-results');
 export const apuBudgetItemsEl = document.getElementById('apu-budget-items');
 export const apuBudgetEmpty = document.getElementById('apu-budget-empty');
 export const apuBudgetFooter = document.getElementById('apu-budget-footer');
 export const apuBudgetDrawerActions = document.getElementById('apu-budget-drawer-actions');
 export const apuAnonBanner = document.getElementById('apu-anon-banner');
 // Gating a cuentas registradas (06/11) -- sin sesión, estos 3 bloques
 // quedan ocultos (ver Apu.updateApuGatingUI): nombre+Guardar, datos de
 // obra/factor K, y fases de obra.
 export const apuBudgetMetaBar = document.getElementById('apu-budget-meta');
 export const apuObraDataSection = document.getElementById('apu-obra-data');
 export const apuPhasesSection = document.getElementById('apu-phases-section');
 export const apuBudgetName = document.getElementById('apu-budget-name');
 export const btnSaveApuBudget = document.getElementById('btn-save-apu-budget');
 export const btnSaveApuBudgetLabel = document.getElementById('btn-save-apu-budget-label');
 export const apuObraNombre = document.getElementById('apu-obra-nombre');
 export const apuObraUbicacion = document.getElementById('apu-obra-ubicacion');
 export const apuObraComitente = document.getElementById('apu-obra-comitente');
 export const apuObraReferencia = document.getElementById('apu-obra-referencia');
 // Factor K por coeficientes (migración 028) -- reemplaza al viejo input
 // único "apu-k-factor" (texto libre): ahora el usuario carga los 4
 // coeficientes y nexobra calcula y muestra el K solo (ver computeKFactor
 // en apu.js), igual que el Excel de referencia.
 export const apuKGastosGenerales = document.getElementById('apu-k-gastos-generales');
 export const apuKBeneficio = document.getElementById('apu-k-beneficio');
 export const apuKIibb = document.getElementById('apu-k-iibb');
 export const apuKIva = document.getElementById('apu-k-iva');
 export const apuKFactorDisplay = document.getElementById('apu-k-factor-display');
 export const apuTotalMateriales = document.getElementById('apu-total-materiales');
 export const apuTotalManoObra = document.getElementById('apu-total-mano-obra');
 export const apuTotalEquipos = document.getElementById('apu-total-equipos');
 export const apuTotalGeneral = document.getElementById('apu-total-general');
 export const apuConsolidatedSection = document.getElementById('apu-consolidated-section');
 export const apuConsolidatedBody = document.getElementById('apu-consolidated-body');
 // Resumen tipo planilla + curva de inversiones (06/11).
 export const apuSummarySection = document.getElementById('apu-summary-section');
 export const apuSummaryBody = document.getElementById('apu-summary-body');
 export const apuCurvaInversionSection = document.getElementById('apu-curva-inversion-section');
 // Fases de obra (05/11) -- panel de gestión de fases + lista de
 // materiales agrupada por fase ("pedir materiales por fase").
 export const apuPhasesList = document.getElementById('apu-phases-list');
 export const apuMaterialesPorFaseSection = document.getElementById('apu-materiales-por-fase-section');
 export const apuMaterialesPorFaseBody = document.getElementById('apu-materiales-por-fase-body');
 export const myApuBudgetsList = document.getElementById('my-apu-budgets-list');
 export const apuProviderPickerModal = document.getElementById('apu-provider-picker-modal');
 export const apuProviderPickerBackdrop = document.getElementById('apu-provider-picker-backdrop');
 export const apuProviderPickerSearch = document.getElementById('apu-provider-picker-search');
 export const apuProviderPickerResults = document.getElementById('apu-provider-picker-results');
 export const apuProviderPickerSelectedCount = document.getElementById('apu-provider-picker-selected-count');
 export const btnSendApuProviderSelection = document.getElementById('btn-send-apu-provider-selection');

 // "Agregar material suelto" (sin APU, para consulta de precio a un proveedor) -- 04/11
 export const apuDirectMaterialSearch = document.getElementById('apu-direct-material-search');
 export const apuDirectMaterialResults = document.getElementById('apu-direct-material-results');

 // "Crear tu propia APU" (tarea personalizada, sin pasar por el catálogo) -- 05/11
 export const btnOpenApuCustomTask = document.getElementById('btn-open-apu-custom-task');
 export const apuCustomTaskModal = document.getElementById('apu-custom-task-modal');
 export const apuCustomTaskBackdrop = document.getElementById('apu-custom-task-backdrop');
 export const apuCustomTaskCloseBtn = document.getElementById('apu-custom-task-close-btn');
 export const apuCustomNombre = document.getElementById('apu-custom-nombre');
 export const apuCustomUnidad = document.getElementById('apu-custom-unidad');
 export const apuCustomRubro = document.getElementById('apu-custom-rubro');
 export const apuCustomDesperdicio = document.getElementById('apu-custom-desperdicio');
 export const apuCustomHerramientas = document.getElementById('apu-custom-herramientas');
 export const apuCustomMaterialSearch = document.getElementById('apu-custom-material-search');
 export const apuCustomMaterialResults = document.getElementById('apu-custom-material-results');
 export const apuCustomLaborSelect = document.getElementById('apu-custom-labor-select');
 export const apuCustomLaborRend = document.getElementById('apu-custom-labor-rend');
 export const btnApuCustomAddLabor = document.getElementById('btn-apu-custom-add-labor');
 export const apuCustomEquipmentSelect = document.getElementById('apu-custom-equipment-select');
 export const apuCustomEquipmentRend = document.getElementById('apu-custom-equipment-rend');
 export const btnApuCustomAddEquipment = document.getElementById('btn-apu-custom-add-equipment');
 export const apuCustomDraftList = document.getElementById('apu-custom-draft-list');
 export const apuCustomQuantity = document.getElementById('apu-custom-quantity');
 export const btnApuCustomConfirm = document.getElementById('btn-apu-custom-confirm');

 // Elegir proveedor (u oferta puntual) para un material de una tarea ya agregada al presupuesto -- 05/11
 export const apuMaterialOfferModal = document.getElementById('apu-material-offer-modal');
 export const apuMaterialOfferBackdrop = document.getElementById('apu-material-offer-backdrop');
 export const apuMaterialOfferSubtitle = document.getElementById('apu-material-offer-subtitle');
 export const apuMaterialOfferResults = document.getElementById('apu-material-offer-results');
