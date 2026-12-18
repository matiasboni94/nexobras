// NEXOBRA - main.js

// (26/11, velocidad) admin.js (~160 KB, más panel-datos.js) ya no lo descarga todo el
// mundo: se carga a pedido solo si la cuenta es admin (cargarAdmin, más abajo).
import * as Apu from './apu.js';
import * as Auth from './auth.js';
import * as Catalog from './catalog.js';
import * as Computo from './computo.js';
// (21/11, auditoría de pulido) casa.js ("Armá tu casa", solo admin) se carga a pedido.
const esAdmin = () => ST.authState.profile?.role === 'admin';
let adminMod = null, adminCarga = null;
/** Carga admin.js la primera vez (y arma sus listeners). Devuelve el módulo. */
export function cargarAdmin() {
 if (adminMod) return Promise.resolve(adminMod);
 if (!adminCarga) adminCarga = import('./admin.js').then(m => { adminMod = m; m.setupAdminListeners(); return m; })
 .catch(err => { adminCarga = null; console.error('[NEXOBRA] No se pudo cargar el panel de admin', err); throw err; });
 return adminCarga;
}
/** Menú de la cuenta: el acceso al panel solo para el admin. (07/12) Pedí presupuesto queda abierto a todos. */
function actualizarNavAdmin() {
 if (esAdmin()) { cargarAdmin().then(m => m.updateAdminNavVisibility()).catch(() => {}); return; }
 const b = document.getElementById('btn-open-admin'); if (b) b.style.display = 'none';
}
// Las funciones del panel que se llaman desde el HTML que arma admin.js (onclick):
// para cuando existen esos botones, el módulo ya está cargado.
const adm = (fn) => (...args) => (adminMod ? adminMod[fn](...args) : cargarAdmin().then(m => m[fn](...args)));
function loadCasaView() {
 // (02/12) Costo por m² abierto a todos (precios estimativos)
 return import('./casa.js').then(m => m.loadCasaView()).catch(err => console.error('No se pudo cargar Armá tu casa', err));
}
import * as CostoM2 from './costo-m2.js';
import * as Trabajos from './trabajos.js';
import * as Alquiler from './alquiler.js'; // (07/12) Alquiler de equipos
import * as Sobrantes from './sobrantes.js'; // (17/12) Sobrantes de obra (migración 080)
import * as Cuenta from './cuenta.js';
import * as Ver from './verificacion.js'; // (01/12) verificación del perfil y plan (migración 054)
import * as Modo from './modo.js';
import * as Lanzamiento from './lanzamiento.js';
import * as Excel from './excel.js';
import * as MapModule from './map.js';
import * as Pricing from './pricing.js';
import * as Provider from './provider.js';
import * as ST from './state.js';
import * as Instalar from './instalar.js'; // (09/12) Instalá NEXOBRA
import * as Franja from './franja.js'; // (14/12, Ronda 1) franja rotativa del inicio

 /**
 * Modo claro/oscuro. Por defecto sigue la preferencia del sistema (ver el
 * @media prefers-color-scheme en style.css); este botón la anula guardando
 * la elección en localStorage. El script inline en el <head> ya aplicó el
 * atributo data-theme antes de que cargara el CSS, así que acá solo hace
 * falta reflejar el ícono correcto y manejar el click.
 */
 function getEffectiveTheme() {
 const saved = document.documentElement.getAttribute('data-theme');
 if (saved === 'dark' || saved === 'light') return saved;
 return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
 }

 function updateThemeIcon() {
 const sunIcon = document.getElementById('theme-icon-sun');
 const moonIcon = document.getElementById('theme-icon-moon');
 if (!sunIcon || !moonIcon) return;
 const isDark = getEffectiveTheme() === 'dark';
 sunIcon.style.display = isDark ? 'none' : 'block';
 moonIcon.style.display = isDark ? 'block' : 'none';
 }

 function setupThemeToggle() {
 const btn = document.getElementById('btn-theme-toggle');
 updateThemeIcon();
 if (btn) {
 btn.addEventListener('click', () => {
 const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
 document.documentElement.setAttribute('data-theme', next);
 localStorage.setItem('nexobra-theme', next);
 updateThemeIcon();
 });
 }
 // Si el usuario nunca eligió manualmente, seguir reflejando el cambio en
 // vivo si el sistema operativo cambia de tema mientras navega (algunos
 // SO pasan a oscuro solo de noche, por ejemplo).
 if (window.matchMedia) {
 window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
 if (!localStorage.getItem('nexobra-theme')) updateThemeIcon();
 });
 }
 }

 // URL linda por vista (ej. nexoobra.com.ar/catalogo) -- así el navegador
 // no vuelve siempre a home al recargar la página o al copiar el link.
 // "provider-public" queda afuera a propósito: esa ruta lleva un slug
 // dinámico (/proveedor/<slug>) y ya se resuelve aparte en init(), más
 // abajo -- no tiene sentido en esta tabla de rutas fijas.
 const VIEW_ROUTES = {
 home: '/',
 catalog: '/catalogo',
 labor: '/mano-de-obra',
 'my-computations': '/mis-presupuestos',
 apu: '/calculadora-de-obra',
 'my-apu-budgets': '/mis-presupuestos-de-obra',
 provider: '/mi-proveedor',
 favorites: '/favoritos',
 alerts: '/alertas',
 admin: '/admin',
 about: '/quienes-somos',
 guide: '/guia-de-uso',
 contact: '/contacto',
 'providers-directory': '/proveedores',
 'costo-m2': '/costo-m2',
 trabajos: '/pedi-presupuesto',
 alquiler: '/alquiler-de-equipos',
 sobrantes: '/sobrantes', // (17/12)
 comercios: '/para-comercios', // (08/12) qué gana un comercio al sumarse
 app: '/app', // (09/12) Instalá NEXOBRA (PWA)
 cuenta: '/mi-cuenta',
 };
 const PATH_TO_VIEW = Object.fromEntries(Object.entries(VIEW_ROUTES).map(([view, path]) => [path, view]));

 // <title> de cada vista (SEO/pestañas, 16/11) -- los mismos que pone
 // worker.js en el HTML que reciben los buscadores.
 const VIEW_TITLES = {
 home: 'NEXOBRA | Planificador de obra: precios, cálculo y proveedores de tu zona',
 catalog: 'Catálogo de materiales de construcción con precios de referencia | NEXOBRA',
 labor: 'Mano de obra UOCRA: valor de la hora por categoría | NEXOBRA',
 'my-computations': 'Listas anteriores (Mi Cómputo) | NEXOBRA',
 apu: 'Calculadora de Obra: presupuesto por tareas con análisis de precios | NEXOBRA',
 'my-apu-budgets': 'Mis presupuestos | NEXOBRA',
 provider: 'Panel de proveedor | NEXOBRA',
 favorites: 'Favoritos | NEXOBRA',
 alerts: 'Alertas | NEXOBRA',
 admin: 'Administración | NEXOBRA',
 about: 'Quiénes somos | NEXOBRA',
 guide: 'Guía de uso | NEXOBRA',
 contact: 'Contacto | NEXOBRA',
 'providers-directory': 'Proveedores de materiales de construcción | NEXOBRA',
 'costo-m2': 'Costo por m² de construcción: viviendas tipo y Armá tu casa | NEXOBRA',
 trabajos: 'Pedí presupuesto a albañiles, pintores y techistas de tu zona | NEXOBRA',
 alquiler: 'Alquiler de equipos para la obra: precios por día, semana y mes | NEXOBRA',
 sobrantes: 'Sobrantes de obra: material para vender o regalar en tu zona | NEXOBRA',
 comercios: 'Sumá tu corralón, ferretería u oficio a NEXOBRA: gratis | NEXOBRA',
 app: 'Instalá NEXOBRA en tu celular o tu compu | NEXOBRA',
 cuenta: 'Mi perfil | NEXOBRA',
 };

 // (17/11) Menú de 4 entradas: qué botón del menú queda marcado en cada vista
 // (data-nav en index.html). Precios agrupa materiales y mano de obra.
 const VIEW_NAV = {
 home: ['home'],
 catalog: ['precios', 'precios-materiales'],
 material: ['precios', 'precios-materiales'],
 labor: ['precios', 'precios-mano-obra'],
 apu: ['apu'], 'my-apu-budgets': ['apu'], 'my-computations': ['apu'],
 'providers-directory': ['proveedores'], 'provider-public': ['proveedores'],
 'costo-m2': ['costo-m2'], trabajos: ['proveedores'], alquiler: ['proveedores'], sobrantes: ['proveedores'], comercios: ['proveedores'], provider: ['mi-negocio'],
 about: ['about'], guide: ['guide'], contact: ['contact'], app: ['app'],
 };
 const MATERIAL_PATH_RE = /^\/material\/([A-Za-z]+-\d+)(?:-[a-z0-9-]*)?\/?$/;
 const SSR_PATH_RE = /^\/(precios|cuanto-cuesta)(\/[a-z0-9-]+)?$/; // (07/12, Ronda C) páginas de precios del servidor
 const PROVIDER_PATH_RE = /^\/proveedor\/([a-z0-9-]+)\/?$/i;
 const QR_PATH_RE = /^\/q\/([A-Za-z0-9]{5})\/?$/; // (01/12) cartel con QR sin asignar (js/qr.js)
const VIVIENDA_PATH_RE = /^\/costo-m2\/([a-z0-9-]+)\/?$/; // (02/12) página de una vivienda tipo (js/casa.js)
let abriendoVivienda = false; // switchView('costo-m2') llamado para abrir /costo-m2/<vivienda>: no pisa la URL
 let openingMaterialPage = false; // true solo mientras openMaterialPage() llama a switchView()

 // (24/11, 25/11) La guía cambia según quién la lee: visitante (sin cuenta), usuario, técnico u oficio, o
 // comercio / prestador. Los bloques con data-para="…" se ven solo para esos
 // perfiles (CSS). El perfil sale de lo que eligió en la guía, si no de su
 // cuenta (modo del sitio). Sin cuenta, siempre la del visitante.
 const GUIA_PERFILES = ['visitante', 'usuario', 'oficio', 'profesional', 'materiales']; // (08/12) los mismos tipos que el sitio
 const paraPerfil = (el, perfil) => !el.dataset.para || el.dataset.para.split(' ').includes(perfil);
 // (26/11) La guía arranca SIEMPRE en la del perfil de la cuenta (Modo.guiaDelModo).
 // Ver la de otro perfil es solo para mirar: no se guarda.
 function perfilGuiaInicial() {
 if (Modo.modoActual() === 'visitante') return 'visitante';
 return Modo.guiaDelModo();
 }
 const GUIA_NOMBRE = { visitante: 'Visitante', usuario: 'Usuario', oficio: 'Oficio', profesional: 'Profesional o técnico', materiales: 'Comercio' };
 const MODO_NOMBRE = { usuario: 'Usuario', oficio: 'Oficio', profesional: 'Profesional', materiales: 'Comercio' };
 function aplicarPerfilGuia(perfil) {
 const view = document.getElementById('guide-view');
 if (!view || !GUIA_PERFILES.includes(perfil)) return;
 view.dataset.perfil = perfil;
 document.querySelectorAll('#guide-view .guia-perfil-btn').forEach(b => b.setAttribute('aria-checked', b.dataset.guiaPerfil === perfil ? 'true' : 'false'));
 const propio = Modo.modoActual() === 'visitante' || perfil === Modo.guiaDelModo();
 const txt = document.getElementById('guia-perfil-actual');
 if (txt) {
 txt.innerHTML = propio
 ? `Guía para tu tipo de cuenta: <b>${ST.escapeHtml(MODO_NOMBRE[Modo.modoActual()] || GUIA_NOMBRE[perfil] || '')}</b>.`
 : `Estás viendo la guía para <b>${ST.escapeHtml(GUIA_NOMBRE[perfil] || '')}</b>.`;
 }
 const volver = document.getElementById('guia-perfil-volver');
 if (volver) volver.hidden = propio;
 }
 export function setGuidePerfil(perfil) {
 aplicarPerfilGuia(perfil);
 // si la solapa abierta no es para este perfil, se abre la primera que sí
 const abierta = document.querySelector('#guide-view .guia-seccion:not([hidden])');
 if (!abierta || !paraPerfil(abierta, perfil)) {
 const t = [...document.querySelectorAll('#guide-view .guia-chip[role="tab"]')].find(x => paraPerfil(x, perfil));
 if (t) openGuideSection(t.dataset.guideSection);
 }
 }

 /** (26/11) "Precio" en los resultados del buscador de la portada: el catálogo con esa búsqueda. */
export function buscarEnCatalogo(q) {
 switchView('catalog', 'Todos', String(q || '').trim());
 window.scrollTo({ top: 0 });
}

 /** (21/11) Abre la Guía de uso en una sección (precios, calculadora, proveedores, costo-m2, cuenta, factor-k, negocio). */
// (23/11) La guía va en solapas: se muestra una sección por vez.
export function openGuideSection(seccion) {
 if (ST.state.currentView !== 'guide') switchView('guide');
 const el = seccion ? document.getElementById('guia-' + seccion) : null;
 if (!el || !el.classList.contains('guia-seccion')) { window.scrollTo({ top: 0 }); return; }
 // (24/11) perfil de la guía: si la sección pedida no es para el perfil actual, se cambia al suyo
 const gv = document.getElementById('guide-view');
 if (gv && !gv.dataset.perfil) aplicarPerfilGuia(perfilGuiaInicial());
 if (gv && !paraPerfil(el, gv.dataset.perfil)) {
 // (25/11) sin cuenta, lo que es para cuentas registradas lleva a "¿Necesito cuenta?"
 if (gv.dataset.perfil === 'visitante') { if (seccion !== 'cuenta') openGuideSection('cuenta'); return; }
 aplicarPerfilGuia(el.dataset.para.split(' ')[0]);
 }
 document.querySelectorAll('#guide-view .guia-seccion').forEach(p => { p.hidden = p !== el; });
 document.querySelectorAll('#guide-view .guia-chip[role="tab"]').forEach(t => {
 const on = t.dataset.guideSection === seccion;
 t.setAttribute('aria-selected', on ? 'true' : 'false');
 t.tabIndex = on ? 0 : -1;
 });
 history.replaceState(history.state, '', VIEW_ROUTES.guide + '#' + seccion);
 const indice = document.querySelector('#guide-view .guia-indice');
 if (indice && indice.getBoundingClientRect().top < 0) requestAnimationFrame(() => indice.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

export function switchView(viewName, rubroFilter = null, searchString = null) {
 // (25/11) La Calculadora y los presupuestos piden cuenta: sin sesión, cartel "Creá tu cuenta"
 if (Modo.vistaBloqueada(viewName)) return;
 const vistaAnterior = ST.state.currentView;
 ST.state.currentView = viewName;
 // (01/12) Ayuda: ofrece el recorrido guiado de la vista la primera vez (js/ayuda.js)
 setTimeout(() => document.dispatchEvent(new CustomEvent('nexobra:vista', { detail: viewName })), 0);

 // Si esta vista tiene una URL linda y todavía no estamos ahí, la
 // agregamos al historial -- así el botón "atrás" del navegador funciona,
 // y recargar la página no te manda de vuelta a home. Si ya estamos en
 // esa URL (ej. porque esta llamada vino de resolver el link al cargar,
 // o de un popstate del propio botón "atrás"), no duplicamos entrada.
 const targetPath = VIEW_ROUTES[viewName];
 // La ficha de un material (/material/...) es su propia vista (18/11) y
 // no cambia la URL: ya la puso openMaterialPage().
 const enFichaMaterial = (viewName === 'material' && openingMaterialPage) || (viewName === 'costo-m2' && abriendoVivienda);
 ST.state.materialFocusId = null;
 if (targetPath && window.location.pathname !== targetPath && !enFichaMaterial) {
 history.pushState({ view: viewName }, '', targetPath);
 }
 if (VIEW_TITLES[viewName] && !enFichaMaterial) document.title = VIEW_TITLES[viewName];

 ST.homeView.style.display = viewName === 'home' ? 'block' : 'none';
 ST.catalogView.style.display = viewName === 'catalog' ? 'block' : 'none';
 if (ST.laborView) ST.laborView.style.display = viewName === 'labor' ? 'block' : 'none';
 if (ST.myComputationsView) ST.myComputationsView.style.display = viewName === 'my-computations' ? 'block' : 'none';
 if (ST.apuView) ST.apuView.style.display = viewName === 'apu' ? 'block' : 'none';
 if (ST.myApuBudgetsView) ST.myApuBudgetsView.style.display = viewName === 'my-apu-budgets' ? 'block' : 'none';
 if (ST.providerView) ST.providerView.style.display = viewName === 'provider' ? 'block' : 'none';
 const favoritesViewEl = document.getElementById('favorites-view');
 if (favoritesViewEl) favoritesViewEl.style.display = viewName === 'favorites' ? 'block' : 'none';
 const alertsViewEl = document.getElementById('alerts-view');
 if (alertsViewEl) alertsViewEl.style.display = viewName === 'alerts' ? 'block' : 'none';
 const adminViewEl = document.getElementById('admin-view');
 if (adminViewEl) adminViewEl.style.display = viewName === 'admin' ? 'block' : 'none';
 const aboutViewEl = document.getElementById('about-view');
 if (aboutViewEl) aboutViewEl.style.display = viewName === 'about' ? 'block' : 'none';
 const guideViewEl = document.getElementById('guide-view');
 if (guideViewEl) guideViewEl.style.display = viewName === 'guide' ? 'block' : 'none';
 // (26/11) cada vez que se entra a la guía, arranca en la del perfil propio
 if (viewName === 'guide' && guideViewEl && vistaAnterior !== 'guide') setGuidePerfil(perfilGuiaInicial());
 const contactViewEl = document.getElementById('contact-view');
 if (contactViewEl) contactViewEl.style.display = viewName === 'contact' ? 'block' : 'none';
 const directoryViewEl = document.getElementById('providers-directory-view');
 if (directoryViewEl) directoryViewEl.style.display = viewName === 'providers-directory' ? 'block' : 'none';
 const providerPublicViewEl = document.getElementById('provider-public-view');
 if (providerPublicViewEl) providerPublicViewEl.style.display = viewName === 'provider-public' ? 'block' : 'none';
 const materialViewEl = document.getElementById('material-view');
 if (materialViewEl) materialViewEl.style.display = viewName === 'material' ? 'block' : 'none';
 // (07/12, Ronda C) Página de precios armada en el servidor (/precios, /cuanto-cuesta) o bloque bajo la ficha del material
 const ssrEl = document.getElementById('ssr-view');
 if (ssrEl) ssrEl.style.display = (viewName === 'ssr' || (viewName === 'material' && ssrEl.dataset.ssr === 'material' && window.location.pathname === ssrEl.dataset.path)) ? 'block' : 'none';
 const costoM2ViewEl = document.getElementById('costo-m2-view');
 if (costoM2ViewEl) costoM2ViewEl.style.display = viewName === 'costo-m2' ? 'block' : 'none';
 // (24/11) Pedí presupuesto (prueba cerrada)
 const trabajosViewEl = document.getElementById('trabajos-view');
 if (trabajosViewEl) trabajosViewEl.style.display = viewName === 'trabajos' ? 'block' : 'none';
 if (viewName === 'trabajos') Trabajos.loadTrabajosView();
 const alquilerViewEl = document.getElementById('alquiler-view');
 if (alquilerViewEl) alquilerViewEl.style.display = viewName === 'alquiler' ? 'block' : 'none';
 if (viewName === 'alquiler') Alquiler.loadAlquilerView();
 const sobrantesViewEl = document.getElementById('sobrantes-view'); // (17/12)
 if (sobrantesViewEl) sobrantesViewEl.style.display = viewName === 'sobrantes' ? 'block' : 'none';
 if (viewName === 'sobrantes') Sobrantes.loadSobrantesView();
 const appViewEl = document.getElementById('app-view'); // (09/12) Instalá NEXOBRA
 if (appViewEl) appViewEl.style.display = viewName === 'app' ? 'block' : 'none';
 if (viewName === 'app') Instalar.pintar();
 const comerciosViewEl = document.getElementById('comercios-view'); // (08/12) Para comercios
 if (comerciosViewEl) comerciosViewEl.style.display = viewName === 'comercios' ? 'block' : 'none';
 // (24/11) Mi cuenta: configuración inicial y avisos por mail
 const cuentaViewEl = document.getElementById('cuenta-view');
 if (cuentaViewEl) cuentaViewEl.style.display = viewName === 'cuenta' ? 'block' : 'none';
 const qrViewEl = document.getElementById('qr-view');
 if (qrViewEl) qrViewEl.style.display = viewName === 'qr' ? 'block' : 'none';
 if (viewName === 'cuenta') Cuenta.loadCuentaView();
 if (viewName === 'providers-directory') {
 MapModule.loadDirectoryCategories();
 MapModule.loadProvidersDirectory();
 MapModule.loadCategoryAlertIds().then(() =>MapModule.updateCategoryAlertButton());
 }

 const navKeys = [...(VIEW_NAV[viewName] || [])];
 if (viewName === 'providers-directory') navKeys.push('proveedores-' + (ST.directoryState.grupo || 'materiales')); // (09/12) grupo en el menú del celular
 document.querySelectorAll('[data-nav]').forEach(btn => btn.classList.toggle('active', navKeys.includes(btn.dataset.nav)));
 document.querySelectorAll('.precios-tab').forEach(tab => {
 const on = tab.dataset.gotoView === (viewName === 'material' ? 'catalog' : viewName);
 tab.classList.toggle('active', on);
 tab.setAttribute('aria-selected', on ? 'true' : 'false');
 });

 if (viewName === 'catalog') {
 if (rubroFilter) {
 ST.state.activeRubro = rubroFilter;
 }
 if (searchString !== null) {
 ST.state.searchQuery = searchString;
 ST.catalogSearchInput.value = searchString;
 MapModule.updateCatalogProviderSuggestion(searchString);
 }

 Catalog.updateCatalogHeader();
 Catalog.renderRubroPills();
 Catalog.renderProducts();
 }
 if (viewName === 'costo-m2') loadCasaView();
 if (viewName === 'labor' && !ST.laborState.loaded) {
 Pricing.loadLaborSeries().then(Pricing.reconcilePriceMonth);
 }
 if (viewName === 'about') {
 // El canvas del gráfico de IPC estaba oculto hasta ahora; Chart.js necesita redibujar una vez visible.
 Pricing.renderIpcChart();
 }
 if (viewName === 'my-computations') {
 if (!ST.authState.user) {
 Auth.showAuthTab('login');
 Auth.openAuthModal();
 ST.state.currentView = 'home';
 ST.homeView.style.display = 'block';
 if (ST.myComputationsView) ST.myComputationsView.style.display = 'none';
 } else {
 Computo.loadMyComputations();
 }
 }
 if (viewName === 'apu') {
 // (18/11) La Calculadora en 3 pasos: se abre en el pedido (ej. "Ver mi
 // presupuesto") o según si ya hay algo cargado.
 Apu.showApuStep(Apu.initialApuStep(), { scroll: false });
 // A diferencia de "Mis Presupuestos de Obra", la calculadora en sí no
 // pide login para entrar -- pero desde el 06/11 sin cuenta solo se puede
 // calcular UNA tarea a la vez (ver Apu.enforceApuAnonSingleItemLimit):
 // armar un presupuesto con varias tareas, fases, guardar y compartir por
 // link/a un proveedor quedan ocultos hasta registrarse (Apu.updateApuGatingUI,
 // que corre dentro de updateApuBudgetUI más abajo).
 Apu.aplicarMiKPorDefecto(); // (01/12) Factor K propio en un presupuesto nuevo
 Apu.loadApuCatalog().then(() => {
 Apu.cargarRendimientosMercado(); // (26/11) rango de mercado, solo versión completa
 Apu.renderTaskResults(ST.apuTaskSearch ? ST.apuTaskSearch.value : '');
 Apu.renderApuDirectLaborOptions();
 // Si ya había tareas en el carrito (localStorage) de una sesión
 // anterior, sus precios dependen del catálogo de APU recién cargado
 // -- se vuelve a pintar una vez que está listo (antes de esto puede
 // mostrar "s/d" un instante).
 Apu.updateApuBudgetUI();
 });
 Apu.updateApuBudgetUI();
 Apu.updateApuBudgetNameUI();
 }
 if (viewName === 'my-apu-budgets') {
 if (!ST.authState.user) {
 Auth.showAuthTab('login');
 Auth.openAuthModal();
 ST.state.currentView = 'home';
 ST.homeView.style.display = 'block';
 if (ST.myApuBudgetsView) ST.myApuBudgetsView.style.display = 'none';
 } else {
 Apu.loadMyApuBudgets();
 }
 }
 if (viewName === 'favorites') {
 if (!ST.authState.user) {
 Auth.showAuthTab('login');
 Auth.openAuthModal();
 ST.state.currentView = 'home';
 ST.homeView.style.display = 'block';
 if (favoritesViewEl) favoritesViewEl.style.display = 'none';
 } else {
 MapModule.loadFavorites();
 MapModule.loadOfferSubscriptions();
 }
 }
 if (viewName === 'alerts') {
 if (!ST.authState.user) {
 Auth.showAuthTab('login');
 Auth.openAuthModal();
 ST.state.currentView = 'home';
 ST.homeView.style.display = 'block';
 if (alertsViewEl) alertsViewEl.style.display = 'none';
 } else {
 MapModule.loadAlerts();
 MapModule.loadCategoryAlerts();
 }
 }
 if (viewName === 'provider') {
 if (!ST.authState.user || !Provider.isProvider()) {
 if (Modo.authResuelto()) ST.showToast(!ST.authState.user ? 'Iniciá sesión primero.' : 'Esta sección es solo para cuentas de Proveedor.');
 ST.state.currentView = 'home';
 ST.homeView.style.display = 'block';
 if (ST.providerView) ST.providerView.style.display = 'none';
 } else {
 Provider.loadProviderData();
 import('./aportes.js').then(m => m.pintarEnProveedor()).catch(() => {}); // (01/12) precios que informó la comunidad
 }
 }
 if (viewName === 'admin') {
 if (!ST.authState.user || !esAdmin()) {
 if (Modo.authResuelto()) ST.showToast('Esta sección es solo para administradores.');
 ST.state.currentView = 'home';
 ST.homeView.style.display = 'block';
 if (adminViewEl) adminViewEl.style.display = 'none';
 } else {
 cargarAdmin().then(m => m.loadAdminPanel()).catch(() => ST.showToast('No se pudo abrir el panel. Revisá tu conexión.'));
 }
 }
 if (viewName === 'home') {
 // El mapa ahora vive en el home (Fase G5). Leaflet necesita el contenedor
 // visible para calcular tamaño correctamente: se inicializa/redibuja cada
 // vez que se vuelve al home, por si estuvo oculto en otra vista.
 MapModule.initProviderMap();
 setTimeout(() => {
 if (ST.mapState.map) ST.mapState.map.invalidateSize();
 MapModule.loadNearbyBranchesOnMap();
 }, 50);
 // Datos del home (materiales, análisis de obra, mes de precios) -- los
 // contadores de proveedores/usuarios/visitas pasaron al Panel de Admin (16/11).
 MapModule.loadHomeStats();
 }
 window.scrollTo({ top: 0, behavior: 'smooth' });
 }

 // Navega a la página pública de un proveedor (/proveedor/<slug>) desde
 // CUALQUIER lugar del sitio que ya conozca su slug -- ficha del mapa
 // (showBranchDetail) y tarjetas del Directorio (renderDirectoryList), por
 // ahora. A diferencia de switchView(), esta vista no está en VIEW_ROUTES
 // (lleva un slug dinámico, no una ruta fija), así que arma el pushState a
 // mano y llama directo a loadProviderPublicPage -- mismo resultado que
 // entrar de cero al link, pero sin recargar la página.
 /**
 * Página de un material (/material/<ID>-<nombre>, SEO 16/11): el catálogo
 * mostrando solo ese material. Desde el título de cada tarjeta del catálogo
 * (un link real, para que Google lo siga) o al entrar directo a la URL.
 * Con Ctrl/Cmd o la rueda del mouse se deja que el navegador abra otra
 * pestaña, como cualquier link.
 */
 export function openMaterialPage(id, event = null, { push = true } = {}) {
 if (event && (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1)) return true;
 if (event) event.preventDefault();
 const item = (typeof NEXOBRA_DATA !== 'undefined' ? NEXOBRA_DATA : []).find(m => m.id === id);
 if (!item) {
 ST.showToast('Ese material ya no está en el catálogo.');
 history.replaceState({ view: 'catalog' }, '', '/catalogo');
 switchView('catalog');
 return false;
 }
 const path = ST.materialPath(item.id, item.denominacion);
 if (push && window.location.pathname !== path) history.pushState({ view: 'catalog', material: id }, '', path);
 else if (window.location.pathname !== path) history.replaceState({ view: 'catalog', material: id }, '', path);
 openingMaterialPage = true;
 try { switchView('material'); } finally { openingMaterialPage = false; }
 Catalog.renderMaterialPage(id);
 document.title = `${item.denominacion}: precio de referencia | NEXOBRA`;
 window.scrollTo({ top: 0 });
 return false;
 }

 /** Abre la Calculadora en un paso puntual (ej. "Ver mi presupuesto"). */
 export function openApuStep(step) {
 Apu.requestApuStep(step);
 switchView('apu');
 }

 export function goToProviderPublicPage(slug) {
 if (!slug) return;
 const targetPath = `/proveedor/${slug}`;
 if (window.location.pathname !== targetPath) {
 history.pushState({ view: 'provider-public' }, '', targetPath);
 }
 switchView('provider-public');
 MapModule.loadProviderPublicPage(slug);
 }

 export function init() {
 Ver.marcarSiEsApp(); // (01/12) en la app de Android no se muestran precios ni compras de planes
 Instalar.initInstalar(); // (09/12) instalar como app (después de marcar la TWA)
 Lanzamiento.initLanzamiento(); // (30/11) franja "versión de prueba" y "Avisame cuando lance"
 import('./ayuda.js').then(m => m.initAyuda()).catch(() => {}); // (01/12) botón de Ayuda y recorridos guiados
 // Presupuesto compartido por link público (?share=TOKEN): se muestra una
 // vista mínima de solo lectura, sin inicializar el resto de la app
 // (nav, mapa, auth, etc. no hacen falta acá).
 const shareToken = new URLSearchParams(window.location.search).get('share');
 if (shareToken) {
 Computo.renderSharedComputation(shareToken);
 return;
 }
 Modo.initModo(); // (24/11-f) color, menú e inicio según el perfil
 Franja.iniciar(); // (14/12, Ronda 1) avisos debajo de las 3 tarjetas del inicio (migración 073)
 const apuShareToken = new URLSearchParams(window.location.search).get('apu_share');
 if (apuShareToken) {
 Apu.renderSharedApuBudget(apuShareToken);
 return;
 }

 // Enlace directo a una vista puntual desde afuera del sitio (ej. desde
 // los links de navegación de las páginas legales, que no tienen toda
 // la app cargada). Se resuelve DESPUÉS del resto de init(), ver más abajo.
 const deepLinkView = new URLSearchParams(window.location.search).get('view');

 Catalog.renderHomeSubareas();
 Catalog.renderRubroPills();
 Catalog.renderProducts();
 Computo.updateCartUI();
 if (ST.headerCartCount) ST.headerCartCount.textContent = ST.state.apuBudgetItems.length;
 // (17/11) Lo que haya quedado en el carrito viejo de Mi Cómputo pasa a la Calculadora (una sola vez).
 if ((ST.state.computoCart || []).length) Computo.migrateLegacyCartToCalculator().catch(err => console.warn('[NEXOBRA] migración de Mi Cómputo:', err));
 Pricing.updateReferenceStatus();
 Pricing.loadCatalogFromSupabase();
 Promise.all([Pricing.loadIndexSeries(), Pricing.loadLaborSeries()]).then(() => {
 Pricing.reconcilePriceMonth();
 Excel.setupExcelPeriodPicker();
 // La mano de obra de la Calculadora sale de la serie UOCRA (16/11): si
 // el presupuesto ya estaba en pantalla antes de que la serie cargara,
 // se recalcula con los jornales del mes.
 if (ST.state.apuBudgetItems && ST.state.apuBudgetItems.length) Apu.updateApuBudgetUI();
 });
 Auth.setupAuthListeners();
 Auth.setupProfileListeners();
 Auth.setupRoleListeners();
 Computo.setupComputationListeners();
 Apu.setupApuListeners();
 Provider.setupProviderListeners();
 Provider.setupNewMaterialListeners();
 MapModule.setupMapListeners();
 MapModule.setupPricingSourceListeners();
 MapModule.setupOfferPickerListeners();
 Provider.setupProviderDashboardListeners();
 MapModule.setupFavoritesAndAlertsListeners();

 // El mapa vive en el home (Fase G5) y el home es la vista por defecto al
 // cargar la página (visible por CSS, sin pasar por switchView('home')) —
 // por eso hay que inicializarlo acá también, no solo dentro de switchView.
 MapModule.initProviderMap();
 setTimeout(() => {
 if (ST.mapState.map) ST.mapState.map.invalidateSize();
 MapModule.loadNearbyBranchesOnMap();
 }, 300);

 // Datos del home + registro de la visita (una vez por pestaña,
 // ver ST.logSiteVisit) -- el home es la vista por defecto al cargar,
 // así que esto también va acá, no solo dentro de switchView('home').
 MapModule.loadHomeStats();
 ST.logSiteVisit();

 // Botón de tema claro/oscuro
 setupThemeToggle();

 // Nav buttons
 ST.navBrandLogo.addEventListener('click', (e) => {
 e.preventDefault();
 switchView('home');
 });

 ST.navBtnCatalogo.addEventListener('click', () => switchView('catalog', 'Todos', ''));
 if (ST.navBtnManoObra) ST.navBtnManoObra.addEventListener('click', () => switchView('labor'));
 const navBtnApu = document.getElementById('nav-btn-apu');
 if (navBtnApu) navBtnApu.addEventListener('click', () => switchView('apu'));
 // (09/12) Proveedores abre un menú con Materiales / Oficios / Profesionales (cada opción va con data-goto-view + data-dir-grupo)
 const navBtnProveedores = document.getElementById('nav-btn-proveedores');
 const navProvLista = document.getElementById('nav-proveedores-lista');
 const cerrarMenuProv = (foco = false) => { if (!navProvLista || navProvLista.hidden) return; navProvLista.hidden = true; navBtnProveedores?.setAttribute('aria-expanded', 'false'); if (foco) navBtnProveedores?.focus(); };
 if (navBtnProveedores && navProvLista) {
 navBtnProveedores.addEventListener('click', (e) => {
 e.stopPropagation();
 const abrir = navProvLista.hidden;
 navProvLista.hidden = !abrir;
 navBtnProveedores.setAttribute('aria-expanded', abrir ? 'true' : 'false');
 if (abrir) navProvLista.querySelector('button')?.focus();
 });
 navProvLista.addEventListener('click', () => cerrarMenuProv());
 navProvLista.addEventListener('keydown', (e) => {
 const items = [...navProvLista.querySelectorAll('button')]; const i = items.indexOf(document.activeElement);
 if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
 if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
 });
 document.addEventListener('click', (e) => { if (!e.target.closest('.nav-menu')) cerrarMenuProv(); });
 document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarMenuProv(true); });
 }
 // Pestañas del Directorio
 document.querySelector('.dir-grupos')?.addEventListener('click', (e) => { const b = e.target.closest('[data-dir-tab]'); if (b) MapModule.setDirectoryGrupo(b.dataset.dirTab); });
 document.querySelector('.dir-grupos')?.addEventListener('keydown', (e) => {
 if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
 const tabs = [...document.querySelectorAll('[data-dir-tab]')]; const i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
 const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
 if (n) { n.focus(); MapModule.setDirectoryGrupo(n.dataset.dirTab); }
 });

 const btnDirectoryUseLocation = document.getElementById('btn-directory-use-location');
 if (btnDirectoryUseLocation) btnDirectoryUseLocation.addEventListener('click', MapModule.requestDirectoryUserLocation);
 const directoryRadiusSelect = document.getElementById('directory-radius-select');
 if (directoryRadiusSelect) directoryRadiusSelect.addEventListener('change', (e) => {
 ST.directoryState.radiusKm = parseInt(e.target.value, 10);
 MapModule.loadProvidersDirectory();
 });
 const btnDirectoryCreateAlert = document.getElementById('btn-directory-create-alert');
 if (btnDirectoryCreateAlert) btnDirectoryCreateAlert.addEventListener('click', MapModule.toggleCategoryAlert);
 const directorySearchInput = document.getElementById('directory-search-input');
 if (directorySearchInput) directorySearchInput.addEventListener('input', (e) => {
 ST.directoryState.searchQuery = e.target.value;
 MapModule.renderDirectoryList();
 });

 const btnMethodologyCatalog = document.getElementById('btn-open-methodology-catalog');
 if (btnMethodologyCatalog) btnMethodologyCatalog.addEventListener('click', () => switchView('about'));
 const navBtnQuienesSomos = document.getElementById('nav-btn-quienes-somos');
 if (navBtnQuienesSomos) navBtnQuienesSomos.addEventListener('click', () => switchView('about'));
 const navBtnGuia = document.getElementById('nav-btn-guia');
 if (navBtnGuia) navBtnGuia.addEventListener('click', () => switchView('guide'));

 // (17/11) Cualquier botón con data-goto-view="<vista>" (pestañas de Precios,
 // pie de página, Costo por m², etc.) lleva a esa vista. Si está adentro del
 // menú del celular, además lo cierra.
 document.querySelectorAll('[data-goto-view]').forEach(btn => btn.addEventListener('click', (e) => {
 // (08/12) Si es un link (<a href>), se navega dentro de la app; con Ctrl/Cmd se deja abrir en otra pestaña.
 if (btn.tagName === 'A') { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return; e.preventDefault(); }
 const view = btn.dataset.gotoView;
 if (btn.dataset.dirGrupo) MapModule.setDirectoryGrupo(btn.dataset.dirGrupo, false); // (09/12) Proveedores › Materiales / Oficios / Profesionales
 if (view === 'catalog') switchView('catalog', 'Todos', '');
 else switchView(view);
 if (btn.closest('#mobile-menu-panel')) closeMobileMenuPanel();
 window.scrollTo({ top: 0 });
 // (09/12) data-ir-a: después de abrir la vista, baja a esa parte (ej. "Cómo calculamos los precios")
 if (btn.dataset.irA) setTimeout(() => document.getElementById(btn.dataset.irA)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
 }));
 function closeMobileMenuPanel() {
 document.getElementById('mobile-menu-panel')?.classList.remove('open');
 document.getElementById('mobile-menu-backdrop')?.classList.remove('open');
 document.body.style.overflow = '';
 }
 // (21/11) "¿Cómo funciona?" de cada sección y el índice de la Guía: llevan
 // a la parte de la guía que corresponde (/guia-de-uso#calculadora, etc.).
 document.addEventListener('click', (e) => {
 const btn = e.target.closest('[data-guide-section]');
 if (!btn) return;
 e.preventDefault();
 if (btn.closest('#mobile-menu-panel')) closeMobileMenuPanel();
 openGuideSection(btn.dataset.guideSection);
 });
 // (24/11) Para quién es la guía
 document.getElementById('guia-perfil-otro')?.addEventListener('click', (e) => {
 const sel = document.getElementById('guia-perfil-sel');
 if (!sel) return;
 sel.hidden = !sel.hidden;
 e.currentTarget.setAttribute('aria-expanded', sel.hidden ? 'false' : 'true');
 });
 document.getElementById('guia-perfil-volver')?.addEventListener('click', () => setGuidePerfil(perfilGuiaInicial()));
 document.querySelector('#guide-view .guia-perfil')?.addEventListener('click', (e) => {
 const b = e.target.closest('[data-guia-perfil]');
 if (b) setGuidePerfil(b.dataset.guiaPerfil);
 });
 // Solapas de la guía: flechas izquierda/derecha para moverse entre secciones.
 document.querySelector('#guide-view .guia-indice')?.addEventListener('keydown', (e) => {
 if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
 const perfilG = document.getElementById('guide-view')?.dataset.perfil || 'usuario';
 const tabs = [...document.querySelectorAll('#guide-view .guia-chip[role="tab"]')].filter(t => paraPerfil(t, perfilG));
 const i = tabs.indexOf(document.activeElement);
 if (i < 0) return;
 const sig = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
 sig.focus(); openGuideSection(sig.dataset.guideSection);
 });
 // (26/11) Portada: un solo buscador, el del mapa de proveedores (map.js
 // escucha el "input"). Con Enter/Buscar se muestran los resultados y, si hay
 // uno solo, va directo al mapa.
 document.getElementById('portada-buscar-form')?.addEventListener('submit', async (e) => {
 e.preventDefault();
 await MapModule.searchMaterialOnMap();
 const botones = document.querySelectorAll('#home-map-material-results .provider-search-row-acciones .btn-computo');
 if (botones.length === 1) botones[0].click();
 else document.querySelector('#home-map-material-results button')?.focus();
 });
 // (24/11-f) "Mi negocio" (corralones y prestadores): su panel si ya tiene
 // ficha; si todavía no, el alta de negocio.
 document.querySelectorAll('[data-accion-modo="negocio"]').forEach(el => el.addEventListener('click', () => {
 closeMobileMenuPanel();
 if (ST.authState.user && Provider.isProvider()) switchView('provider');
 else Auth.startProviderSignup();
 window.scrollTo({ top: 0 });
 // (08/12) "Quién te busca": lleva a las métricas de Mi proveedor
 const destino = el.dataset.irA;
 if (destino && ST.authState.user && Provider.isProvider()) setTimeout(() => document.getElementById(destino)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 700);
 }));
 ['btn-sumate-negocio', 'mobile-nav-btn-sumate', 'footer-btn-sumate', 'home-btn-sumate', 'directory-btn-sumate', 'comercios-btn-sumate', 'comercios-btn-sumate-2'].forEach(id => {
 const el = document.getElementById(id);
 if (el) el.addEventListener('click', () => { closeMobileMenuPanel(); Auth.startProviderSignup(); });
 });
 const apuDirectLaborRole = document.getElementById('apu-direct-labor-role');
 if (apuDirectLaborRole) apuDirectLaborRole.addEventListener('change', Apu.updateApuDirectLaborUnit);
 const btnApuAddDirectLabor = document.getElementById('btn-apu-add-direct-labor');
 if (btnApuAddDirectLabor) btnApuAddDirectLabor.addEventListener('click', Apu.addApuDirectLaborFromPanel);

 // Contacto: lleva al home y hace scroll a la sección de contacto (no abre mailto directo).
 function goToContact() {
 switchView('contact');
 }
 const navBtnContacto = document.getElementById('nav-btn-contacto');
 if (navBtnContacto) navBtnContacto.addEventListener('click', goToContact);

 // --- Menú mobile (hamburguesa) ---
 const btnMobileMenu = document.getElementById('btn-mobile-menu');
 const mobileMenuPanel = document.getElementById('mobile-menu-panel');
 const mobileMenuBackdrop = document.getElementById('mobile-menu-backdrop');
 const mobileMenuClose = document.getElementById('mobile-menu-close');

 function openMobileMenu() {
 mobileMenuPanel.classList.add('open');
 mobileMenuBackdrop.classList.add('open');
 document.body.style.overflow = 'hidden';
 }
 function closeMobileMenu() {
 mobileMenuPanel.classList.remove('open');
 mobileMenuBackdrop.classList.remove('open');
 document.body.style.overflow = '';
 }
 // Ejecuta la misma acción que su botón gemelo de escritorio, y cierra el panel después.
 function mobileNavAction(action) {
 action();
 closeMobileMenu();
 }

 if (btnMobileMenu) btnMobileMenu.addEventListener('click', openMobileMenu);
 if (mobileMenuClose) mobileMenuClose.addEventListener('click', closeMobileMenu);
 if (mobileMenuBackdrop) mobileMenuBackdrop.addEventListener('click', closeMobileMenu);

 const mobileNavBtnHome = document.getElementById('mobile-nav-btn-home');
 const mobileNavBtnCatalogo = document.getElementById('mobile-nav-btn-catalogo');
 const mobileNavBtnManoObra = document.getElementById('mobile-nav-btn-manoobra');
 const mobileNavBtnQuienesSomos = document.getElementById('mobile-nav-btn-quienes-somos');
 const mobileNavBtnGuia = document.getElementById('mobile-nav-btn-guia');
 const mobileNavBtnContacto = document.getElementById('mobile-nav-btn-contacto');

 if (mobileNavBtnHome) mobileNavBtnHome.addEventListener('click', () => mobileNavAction(() => switchView('home')));
 if (mobileNavBtnCatalogo) mobileNavBtnCatalogo.addEventListener('click', () => mobileNavAction(() => switchView('catalog', 'Todos', '')));
 if (mobileNavBtnManoObra) mobileNavBtnManoObra.addEventListener('click', () => mobileNavAction(() => switchView('labor')));
 const mobileNavBtnApu = document.getElementById('mobile-nav-btn-apu');
 if (mobileNavBtnApu) mobileNavBtnApu.addEventListener('click', () => mobileNavAction(() => switchView('apu')));
 if (mobileNavBtnQuienesSomos) mobileNavBtnQuienesSomos.addEventListener('click', () => mobileNavAction(() => switchView('about')));
 if (mobileNavBtnGuia) mobileNavBtnGuia.addEventListener('click', () => mobileNavAction(() => switchView('guide')));
 if (mobileNavBtnContacto) mobileNavBtnContacto.addEventListener('click', () => mobileNavAction(goToContact));

 // Quick tag pills en el Home: ahora buscan directo en el mapa de proveedores.
 document.querySelectorAll('.quick-tags-wrapper .tag-pill').forEach(pill => {
 pill.addEventListener('click', () => {
 const query = pill.getAttribute('data-search');
 const mapSearchInput = document.getElementById('home-map-material-search');
 if (mapSearchInput) {
 mapSearchInput.value = query;
 MapModule.searchMaterialOnMap();
 mapSearchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
 }
 });
 });

 const btnCatalogFromMap = document.getElementById('btn-catalog-from-map');
 if (btnCatalogFromMap) btnCatalogFromMap.addEventListener('click', () => switchView('catalog', 'Todos', ''));
 const btnMethodologyFromMap = document.getElementById('btn-methodology-from-map');
 if (btnMethodologyFromMap) btnMethodologyFromMap.addEventListener('click', () => switchView('about'));
 const btnStartComputoHome = document.getElementById('btn-start-computo-home');
 if (btnStartComputoHome) btnStartComputoHome.addEventListener('click', () => switchView('apu'));
 const btnStartApuHome = document.getElementById('btn-start-apu-home');
 if (btnStartApuHome) btnStartApuHome.addEventListener('click', () => switchView('apu'));

 // Evolución histórica de un material
 const materialHistoryCloseBtn = document.getElementById('material-history-modal-close-btn');
 if (materialHistoryCloseBtn) materialHistoryCloseBtn.addEventListener('click', Pricing.closeMaterialHistoryModal);
 if (ST.materialHistoryModalBackdrop) ST.materialHistoryModalBackdrop.addEventListener('click', Pricing.closeMaterialHistoryModal);

 // Comparador de ofertas (mapa)
 const compareModalCloseBtn = document.getElementById('compare-modal-close-btn');
 if (compareModalCloseBtn) compareModalCloseBtn.addEventListener('click', MapModule.closeCompareModal);
 const compareModalBackdrop = document.getElementById('compare-modal-backdrop');
 if (compareModalBackdrop) compareModalBackdrop.addEventListener('click', MapModule.closeCompareModal);

 // Palabras clave del proveedor
 const btnAddProviderKeyword = document.getElementById('btn-add-provider-keyword');
 if (btnAddProviderKeyword) btnAddProviderKeyword.addEventListener('click', Provider.addProviderKeyword);
 const providerKeywordInput = document.getElementById('provider-keyword-input');
 if (providerKeywordInput) providerKeywordInput.addEventListener('keydown', (e) => {
 if (e.key === 'Enter') { e.preventDefault(); Provider.addProviderKeyword(); }
 });

 // Catalog Search listener
 ST.catalogSearchInput.addEventListener('input', (e) => {
 ST.state.searchQuery = e.target.value;
 Catalog.renderRubroPills();
 Catalog.renderProducts();
 MapModule.updateCatalogProviderSuggestion(e.target.value);
 });

 // Paginación del catálogo
 const btnLoadMoreCatalog = document.getElementById('btn-load-more-catalog');
 if (btnLoadMoreCatalog) btnLoadMoreCatalog.addEventListener('click', () =>Catalog.loadMoreCatalogItems());
 const catalogPageSizeSelect = document.getElementById('catalog-page-size-select');
 if (catalogPageSizeSelect) catalogPageSizeSelect.addEventListener('change', (e) =>Catalog.setCatalogPageSize(e.target.value));

 // Pricing Mode Toggle
 ST.modeVentaBtn.addEventListener('click', () => {
 ST.state.pricingMode = 'venta';
 ST.modeVentaBtn.classList.add('active');
 ST.modeComputoBtn.classList.remove('active');
 Catalog.renderProducts();
 ST.showToast('Visualizando: Precio de Venta Comercial (por bulto)');
 });

 ST.modeComputoBtn.addEventListener('click', () => {
 ST.state.pricingMode = 'computo';
 ST.modeComputoBtn.classList.add('active');
 ST.modeVentaBtn.classList.remove('active');
 Catalog.renderProducts();
 ST.showToast('Visualizando: Precio de Cómputo Métrico (m²/m³/ml)');
 });

 if (ST.sourceReferenceBtn) {
 ST.sourceReferenceBtn.addEventListener('click', () => {
 ST.showToast('Mostrando valores de referencia trazables de NEXOBRA');
 });
 }

 // View toggle (Grid vs Table)
 ST.btnViewGrid.addEventListener('click', () => {
 ST.state.viewMode = 'grid';
 ST.btnViewGrid.classList.add('active');
 ST.btnViewTable.classList.remove('active');
 ST.productsGrid.style.display = 'grid';
 ST.productsTableView.style.display = 'none';
 });

 ST.btnViewTable.addEventListener('click', () => {
 ST.state.viewMode = 'table';
 ST.btnViewTable.classList.add('active');
 ST.btnViewGrid.classList.remove('active');
 ST.productsGrid.style.display = 'none';
 ST.productsTableView.style.display = 'block';
 });

 // Sort select
 ST.sortSelect.addEventListener('change', (e) => {
 ST.state.sortBy = e.target.value;
 Catalog.renderProducts();
 });

 // Drawer triggers -- (17/11) "Mi presupuesto" abre la Calculadora (Mi Cómputo se unió con ella).
 ST.btnOpenDrawer.addEventListener('click', () => openApuStep('presupuesto'));

 // (18/11) Pasos de la Calculadora: pestañas, botones "ir a paso", "¿Algo más?" y Ajustes.
 const apuViewEl = document.getElementById('apu-view');
 if (apuViewEl) {
 apuViewEl.addEventListener('click', (e) => {
 const stepBtn = e.target.closest('[data-apu-step]');
 if (stepBtn) { Apu.showApuStep(stepBtn.dataset.apuStep); return; }
 const gotoBtn = e.target.closest('[data-apu-goto]');
 if (gotoBtn) { Apu.showApuStep(gotoBtn.dataset.apuGoto); return; }
 const extraBtn = e.target.closest('[data-apu-extra]');
 if (extraBtn) { Apu.openApuExtra(extraBtn.dataset.apuExtra); return; }
 if (e.target.closest('#btn-apu-settings')) Apu.toggleApuSettings();
 });
 const tablist = apuViewEl.querySelector('.apu-steps-tabs');
 if (tablist) tablist.addEventListener('keydown', (e) => {
 const steps = ['agregar', 'presupuesto', 'pedir'];
 const i = steps.indexOf(Apu.currentApuStep());
 let next = null;
 if (e.key === 'ArrowRight') next = steps[(i + 1) % steps.length];
 else if (e.key === 'ArrowLeft') next = steps[(i + steps.length - 1) % steps.length];
 else if (e.key === 'Home') next = steps[0];
 else if (e.key === 'End') next = steps[steps.length - 1];
 if (!next) return;
 e.preventDefault();
 Apu.showApuStep(next, { scroll: false, focusTab: true });
 });
 }
 ST.drawerCloseBtn.addEventListener('click', Computo.closeDrawer);
 ST.drawerBackdrop.addEventListener('click', Computo.closeDrawer);

 // Drawer Actions
 ST.btnPrintComputo.addEventListener('click', Computo.printComputo);
 if (ST.btnExportPresupuestoReferencia) ST.btnExportPresupuestoReferencia.addEventListener('click', Computo.exportPresupuestoReferencia);
 if (ST.btnExportListaCompra) ST.btnExportListaCompra.addEventListener('click', Computo.exportListaDeCompra);
 ST.btnCopyComputo.addEventListener('click', Computo.copyComputoToClipboard);
 const btnShareComputo = document.getElementById('btn-share-computo');
 if (btnShareComputo) btnShareComputo.addEventListener('click', Computo.shareComputation);
 ST.btnClearComputo.addEventListener('click', Computo.clearComputoCart);

 // Excel Modal Listeners
 if (ST.btnOpenExcelModal) ST.btnOpenExcelModal.addEventListener('click', Excel.openExcelModal);
 document.querySelectorAll('[data-action="open-excel"]').forEach(btn => btn.addEventListener('click', Excel.openExcelModal));
 const btnDownloadFullCatalog = document.getElementById('btn-download-full-catalog');
 if (btnDownloadFullCatalog) btnDownloadFullCatalog.addEventListener('click', Excel.downloadFullCatalog);
 ST.excelModalCloseBtn.addEventListener('click', Excel.closeExcelModal);
 ST.excelModalBackdrop.addEventListener('click', Excel.closeExcelModal);

 const excelUseCustomFactor = document.getElementById('excel-use-custom-factor');
 if (excelUseCustomFactor) excelUseCustomFactor.addEventListener('change', (e) => {
 ST.customFactorField.style.display = e.target.checked ? 'flex' : 'none';
 if (ST.state.excelProcessedRows.length > 0) {
 Excel.recalculateExcelRows();
 }
 });
 const excelTargetMonth = document.getElementById('excel-target-month');
 if (excelTargetMonth) excelTargetMonth.addEventListener('change', () => {
 if (ST.state.excelProcessedRows.length > 0) {
 Excel.recalculateExcelRows();
 }
 });
 const customFactorInputEl = document.getElementById('custom-factor-input');
 if (customFactorInputEl) customFactorInputEl.addEventListener('input', () => {
 if (ST.state.excelProcessedRows.length > 0) {
 Excel.recalculateExcelRows();
 }
 });

 ST.customFactorInput.addEventListener('input', () => {
 if (ST.state.excelProcessedRows.length > 0) {
 Excel.recalculateExcelRows();
 }
 });

 ST.excelPricingMode.addEventListener('change', () => {
 if (ST.state.excelProcessedRows.length > 0) {
 Excel.recalculateExcelRows();
 }
 });

 ST.btnBrowseFile.addEventListener('click', () =>ST.excelFileInput.click());
 ST.excelFileInput.addEventListener('change', Excel.handleExcelFileSelect);

 // Dropzone drag & drop
 ST.excelDropzone.addEventListener('dragover', (e) => {
 e.preventDefault();
 ST.excelDropzone.classList.add('dragover');
 });
 ST.excelDropzone.addEventListener('dragleave', () => {
 ST.excelDropzone.classList.remove('dragover');
 });
 ST.excelDropzone.addEventListener('drop', (e) => {
 e.preventDefault();
 ST.excelDropzone.classList.remove('dragover');
 if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
 Excel.handleExcelFile(e.dataTransfer.files[0]);
 }
 });

 ST.btnDownloadTemplate.addEventListener('click', Excel.generateTemplateExcel);
 ST.btnDownloadProcessedExcel.addEventListener('click', Excel.exportProcessedExcel);

 const contactForm = document.getElementById('contact-form');
 // FIX 2026-09-08: antes esto solo armaba un link "mailto:" y mostraba
 // "enviado con éxito" sin haber mandado nada en realidad — dependía de que
 // el visitante tuviera un cliente de correo configurado en el navegador y
 // ADEMÁS apretara "Enviar" ahí, algo que casi nunca pasa. Ahora se manda
 // de verdad a través de la Edge Function "contact-form" (Resend), igual que
 // ya hacen notify-admin/notify-price-alert.
 if (contactForm) contactForm.addEventListener('submit', async (e) => {
 e.preventDefault();
 const name = document.getElementById('contact-form-name').value.trim();
 const email = document.getElementById('contact-form-email').value.trim();
 const message = document.getElementById('contact-form-message').value.trim();
 const status = document.getElementById('contact-form-status');
 const submitBtn = contactForm.querySelector('button[type="submit"]');

 submitBtn.disabled = true;
 submitBtn.textContent = 'Enviando...';
 status.style.display = 'none';

 try {
 // (26/11, hardening) campo trampa y tiempo desde que se abrió la página: la función descarta robots
 const web = document.getElementById('contact-form-web')?.value || '';
 const { error } = await ST.supabaseClient.functions.invoke('contact-form', {
 body: { name, email, message, web, t: Math.round(performance.now()) }
 });
 if (error) throw error;

 status.textContent = 'Mensaje enviado con éxito ✓';
 status.style.color = 'var(--txt-ok)';
 status.style.display = 'block';
 contactForm.reset();
 } catch (err) {
 status.textContent = 'No se pudo enviar el mensaje. Probá de nuevo o escribinos directo a contacto@nexobra.com.ar.';
 status.style.color = 'var(--txt-error)';
 status.style.display = 'block';
 } finally {
 submitBtn.disabled = false;
 submitBtn.textContent = 'Enviar';
 }
 });
 if (ST.btnSaveExcelToComputo) ST.btnSaveExcelToComputo.addEventListener('click', Excel.saveExcelToComputo);

 // Resuelve el enlace directo, si vino uno (ver chequeo al principio de init())
 if (deepLinkView) switchView(deepLinkView);

 // URL linda (ej. nexoobra.com.ar/catalogo): si la página se abrió o se
 // recargó directo en una de esas rutas, abrimos esa vista en vez de
 // quedarnos en home -- mismo mapa VIEW_ROUTES que usa switchView() para
 // ir "para adelante" (ver más arriba).
 const pathView = PATH_TO_VIEW[window.location.pathname];
 if (pathView && pathView !== 'home') switchView(pathView);
 // (21/11) Link directo a una parte de la guía: /guia-de-uso#calculadora
 if (pathView === 'guide' && window.location.hash.length > 1) setTimeout(() => openGuideSection(window.location.hash.slice(1)), 400); // después de que termine de armarse la página
 window.addEventListener('hashchange', () => { if (ST.state.currentView === 'guide' && window.location.hash.length > 1) openGuideSection(window.location.hash.slice(1)); });

 // Botón "atrás"/"adelante" del navegador: re-sincroniza la vista visible
 // con la URL a la que el navegador ya volvió. No hace falta llamar a
 // history acá -- el navegador ya cambió la URL antes de disparar este
 // evento, así que switchView() no vuelve a apilar una entrada (ver el
 // chequeo de "ya estamos ahí" adentro de switchView).
 window.addEventListener('popstate', () => {
 const path = window.location.pathname;
 // (07/12) Páginas de precios: son del servidor; si no es la que ya está cargada, se pide de nuevo
 if (SSR_PATH_RE.test(path)) { const sv = document.getElementById('ssr-view'); if (sv && sv.dataset.ssr === 'pagina' && sv.dataset.path === path) switchView('ssr'); else window.location.reload(); return; }
 const mat = path.match(MATERIAL_PATH_RE);
 if (mat) { openMaterialPage(mat[1].toUpperCase(), null, { push: false }); return; }
 const prov = path.match(PROVIDER_PATH_RE);
 if (prov) { switchView('provider-public'); MapModule.loadProviderPublicPage(prov[1]); return; }
 const qrm = path.match(QR_PATH_RE);
 if (qrm) { abrirQr(qrm[1]); return; }
 if (VIVIENDA_PATH_RE.test(path)) { if (ST.state.currentView === 'costo-m2') loadCasaView(); else { abriendoVivienda = true; try { switchView('costo-m2'); } finally { abriendoVivienda = false; } } return; }
 const view = PATH_TO_VIEW[path] || 'home';
 switchView(view);
 });

 // Página de un material, entrando directo al link.
 const materialMatch = window.location.pathname.match(MATERIAL_PATH_RE);
 if (materialMatch) openMaterialPage(materialMatch[1].toUpperCase(), null, { push: false });

 // (07/12, Ronda C) /precios y /cuanto-cuesta: el contenido ya vino armado del servidor
 const ssrPagina = document.querySelector('#ssr-view[data-ssr="pagina"]');
 if (ssrPagina) switchView('ssr');

 // URL que no existe (el Worker ya la devolvió con status 404 para los
 // buscadores): a la persona se le avisa y se la lleva al inicio.
 const pathDesconocido = !PATH_TO_VIEW[window.location.pathname]
 && !materialMatch
 && !PROVIDER_PATH_RE.test(window.location.pathname)
 && !QR_PATH_RE.test(window.location.pathname)
 && !VIVIENDA_PATH_RE.test(window.location.pathname)
 && !ssrPagina && !SSR_PATH_RE.test(window.location.pathname)
 && !/\.[a-z0-9]{1,8}$/i.test(window.location.pathname);
 if (pathDesconocido && !deepLinkView) {
 history.replaceState({ view: 'home' }, '', '/' + window.location.search);
 document.title = VIEW_TITLES.home;
 ST.showToast('Esa página no existe. Te llevamos al inicio.');
 }

 // Página pública de un proveedor (nexoobra.com.ar/proveedor/<slug>) --
 // a diferencia de ?share=TOKEN, esta sí corre TODO el init() de arriba
 // (nav, nota de tema, mapa, etc.) porque queremos que quien llega desde
 // el link de un proveedor pueda seguir navegando el resto del sitio
 // normalmente -- el objetivo es que también descubra NEXOBRA, no solo
 // esa ficha puntual.
 const qrMatch = window.location.pathname.match(QR_PATH_RE);
 if (qrMatch) abrirQr(qrMatch[1]);
 if (VIVIENDA_PATH_RE.test(window.location.pathname)) { abriendoVivienda = true; try { switchView('costo-m2'); } finally { abriendoVivienda = false; } }

 const providerSlugMatch = window.location.pathname.match(PROVIDER_PATH_RE);
 if (providerSlugMatch) {
 switchView('provider-public');
 MapModule.loadProviderPublicPage(providerSlugMatch[1]);
 }
 }

 // (01/12) Cartel con QR que todavía no se asignó (el Worker ya redirigió los asignados)
 function abrirQr(codigo) {
 switchView('qr');
 import('./qr.js').then(m => m.abrirPaginaQr(codigo)).catch(() => ST.showToast('No se pudo abrir el código.'));
 }

 // (14/12, Ronda 1) Ir a una dirección interna sin recargar (avisos de la franja del inicio).
 // Devuelve false si no es una vista conocida: ahí sigue el link normal.
 function irARuta(destino) {
 let u;
 try { u = new URL(destino, window.location.origin); } catch (e) { return false; }
 if (u.origin !== window.location.origin) return false;
 const view = PATH_TO_VIEW[u.pathname.replace(/\/$/, '') || '/'];
 if (!view) return false;
 const tipo = u.searchParams.get('tipo');
 if (view === 'providers-directory' && tipo) MapModule.setDirectoryGrupo(tipo, false);
 if (view === 'catalog') switchView('catalog', 'Todos', ''); else switchView(view);
 if (view === 'contact' && u.searchParams.get('asunto') === 'publicidad') {
 const msg = document.getElementById('contact-form-message');
 if (msg && !msg.value) msg.value = 'Hola, quiero publicitar en NEXOBRA. Mi comercio/marca es: ';
 }
 window.scrollTo({ top: 0 });
 return true;
 }

 // --- RENDER SUBAREAS EN EL HOME ---
 // --- PUBLIC API EXPOSURE ---
 window.nexoBraApp = {
 irARuta, // (14/12, Ronda 1) franja del inicio
 verRubroEnMapa: (id) => MapModule.verRubroEnMapa(id), // (17/12) buscador mezclado del mapa
 verFichaDeSucursal: (id) => MapModule.verFichaDeSucursal(id),
 setDirectoryGrupo: (g, recargar) => MapModule.setDirectoryGrupo(g, recargar), // (09/12) Proveedores por grupo
 switchView,
 goToProviderPublicPage,
 openMaterialPage,
 openApuStep,
 loadCostoM2View: loadCasaView,
 loadTrabajosView: Trabajos.loadTrabajosView,
 onTrabajosAuthChange: Trabajos.onAuthChange,
 cuentaPendiente: Cuenta.cuentaPendiente,
 abrirConfiguracionInicial: Cuenta.abrirConfiguracionInicial,
 loadCuentaView: Cuenta.loadCuentaView,
 aplicarModo: Modo.aplicarModo,
 actualizarSaludo: Modo.actualizarSaludo,
 abrirAvisame: Lanzamiento.abrirAvisame,
 irAVerificar: Ver.irAVerificar, // (01/12)
 abrirAportar: (materialId) => import('./aportes.js').then(m => m.abrirAportar({ materialId: materialId || null })), // (01/12) aportes de precios
 abrirAyuda: (texto) => import('./ayuda.js').then(m => m.abrirPanel(texto || '')),
 iniciarRecorrido: (id) => import('./ayuda.js').then(m => m.iniciarRecorrido(id)),
 aplicarMiKPorDefecto: Apu.aplicarMiKPorDefecto,
 usarMiK: Apu.usarMiK,
 usarKGuardado: Apu.usarKGuardado,
 agregarAyudasGremio: Apu.agregarAyudasGremio,
 guardarKComo: Modo.conCuenta(Apu.guardarKComo, 'guardar tu Factor K'),
 guardarComoMiK: Modo.conCuenta(Apu.guardarComoMiK, 'guardar tu Factor K'),
 prepararCartelQr: () => import('./qr.js').then(m => m.prepararCartelProveedor()).catch(e => ST.showToast(e.message)),
 actualizarNavAdmin,
 cargarAdmin,
 setGuidePerfil,
 toggleApuSettings: Apu.toggleApuSettings,
 // (26/11) cambió el nivel de la Calculadora (simple / completa): se vuelve a dibujar
 refrescarCalculadora: () => { Apu.olvidarRendimientosMercado(); Apu.updateApuBudgetUI(); Apu.cargarRendimientosMercado(); },
 openCostoM2InCalculator: Modo.conCuenta(CostoM2.openCostoM2InCalculator, 'abrirlo en la Calculadora'),
 changeMaterialPageQty: Catalog.changeMaterialPageQty,
 addMaterialPageToBudget: Modo.conCuenta(Catalog.addMaterialPageToBudget, 'sumarlo a tu presupuesto'),
 whatsappMaterialOffer: Catalog.whatsappMaterialOffer,
addToComputo: Modo.conCuenta(Computo.addToComputo, 'sumarlo a tu presupuesto'), // (17/11) ahora suma a la Calculadora, ver computo.js
changeCardQty: Computo.changeCardQty,
updateItemQtyInCart: Computo.updateItemQtyInCart,
removeCartItem: Computo.removeCartItem,
clearCatalogSearch: Catalog.clearCatalogSearch,
addLaborToComputo: Modo.conCuenta(Computo.addLaborToComputo, 'sumarlo a tu presupuesto'),
changeLaborQty: Catalog.changeLaborQty,
openComputation: Computo.openComputation,
duplicateComputation: Computo.duplicateComputation,
deleteComputation: Computo.deleteComputation,
addOfferFromSearch: Provider.addOfferFromSearch,
updateOfferPrice: Provider.updateOfferPrice,
updateOfferStock: Provider.updateOfferStock,
deleteOffer: Provider.deleteOffer,
openOfferPicker: MapModule.openOfferPicker,
chooseProviderOffer: MapModule.chooseProviderOffer,
toggleFavorite: MapModule.toggleFavorite,
removeFavorite: MapModule.removeFavorite,
toggleOfferSubscription: MapModule.toggleOfferSubscription,
removeOfferSubscription: MapModule.removeOfferSubscription,
toggleCompareOffer: MapModule.toggleCompareOffer,
openCompareModal: MapModule.openCompareModal,
closeCompareModal: MapModule.closeCompareModal,
goToProviderInDirectory: MapModule.goToProviderInDirectory,
sendProviderOfferBroadcast: Provider.sendProviderOfferBroadcast,
addProviderKeyword: Provider.addProviderKeyword,
removeProviderKeyword: Provider.removeProviderKeyword,
toggleMaterialAlert: MapModule.toggleMaterialAlert,
 removeAlert: MapModule.removeAlert,
 toggleCategoryAlert: MapModule.toggleCategoryAlert,
 removeCategoryAlert: MapModule.removeCategoryAlert,
 openMaterialEditor: adm('openMaterialEditor'),
 approveProvider: adm('approveProvider'),
 rejectProvider: adm('rejectProvider'),
 approveOffer: adm('approveOffer'),
 rejectOffer: adm('rejectOffer'),
 openProviderReview: adm('openProviderReview'),
 closeProviderReview: adm('closeProviderReview'),
 openNewMaterialForm: Provider.openNewMaterialForm,
 selectMaterialOnMap: MapModule.selectMaterialOnMap,
 buscarEnCatalogo,
 goToProvidersDirectoryWithCategory: MapModule.goToProvidersDirectoryWithCategory,
 reportReview: MapModule.reportReview,
 denunciarFoto: MapModule.denunciarFoto, // (02/12) U02
 adminBajarFoto: adm('adminBajarFoto'),
 adminDescartarFoto: adm('adminDescartarFoto'),
 replyToReview: Provider.replyToReview,
 deleteReportedReview: adm('deleteReportedReview'),
 dismissReviewReport: adm('dismissReviewReport'),
 openMaterialHistoryChart: Pricing.openMaterialHistoryChart,
 loadBranchReviews: MapModule.loadBranchReviews,
 setReviewStars: MapModule.setReviewStars,
 submitReview: MapModule.submitReview,
 showToast: ST.showToast,
 logProviderInteraction: ST.logProviderInteraction,
logEvent: ST.logEvent,
 unshareComputation: Computo.unshareComputation,
 approveTechSuggestion: adm('approveTechSuggestion'),
 rejectTechSuggestion: adm('rejectTechSuggestion'),
 suggestTechnicalData: Provider.suggestTechnicalData,
 downloadProviderMonthlyReport: Provider.downloadProviderMonthlyReport,
 deleteIndexValue: adm('deleteIndexValue'),
 unassignProvider: Computo.unassignProvider,
 openAdminProviderEditor: adm('openAdminProviderEditor'),
 toggleAdminProviderPublicado: adm('toggleAdminProviderPublicado'),
 addAdminOfferFromSearch: adm('addAdminOfferFromSearch'),
 updateAdminOfferPrice: adm('updateAdminOfferPrice'),
 updateAdminOfferStock: adm('updateAdminOfferStock'),
 deleteAdminOffer: adm('deleteAdminOffer'),
 removeAdminProviderKeyword: adm('removeAdminProviderKeyword'),
 deleteAdminProviderAnnouncement: adm('deleteAdminProviderAnnouncement'),
 deleteAdminProviderBranchPhoto: adm('deleteAdminProviderBranchPhoto'),
 deleteProviderAnnouncement: Provider.deleteProviderAnnouncement,
 deleteProviderBranchPhoto: Provider.deleteProviderBranchPhoto,
 deleteAdminApuTask: adm('deleteAdminApuTask'),
 editAdminApuTask: adm('editAdminApuTask'),
toggleAdminApuHabilitada: adm('toggleAdminApuHabilitada'),
updateAdminApuDraftRend: adm('updateAdminApuDraftRend'),
 addAdminApuMaterialDraft: adm('addAdminApuMaterialDraft'),
 removeAdminApuComponentDraft: adm('removeAdminApuComponentDraft'),
 addApuTaskToBudget: Apu.addApuTaskToBudget,
 removeApuBudgetItem: Apu.removeApuBudgetItem,
 registerApuPurchase: Apu.registerApuPurchase,
 deleteApuPurchase: Apu.deleteApuPurchase,
 toggleApuDimensionPanel: Apu.toggleApuDimensionPanel,
 applyApuDimensions: Apu.applyApuDimensions,
 updateApuItemQuantity: Apu.updateApuItemQuantity,
 updateApuComponentRendimiento: Apu.updateApuComponentRendimiento,
 updateApuItemDesperdicio: Apu.updateApuItemDesperdicio,
 resetApuComponentRendimiento: Apu.resetApuComponentRendimiento,
 setApuComponentMotivo: Apu.setApuComponentMotivo,
 abrirPdfComitente: () => import('./pdf-presupuesto.js').then(m => m.abrirDialogo()).catch(err => { console.error(err); ST.showToast('No se pudo abrir el armado del PDF.'); }),
 changeApuComponentMaterial: Apu.changeApuComponentMaterial,
 renderApuItemMaterialResults: Apu.renderApuItemMaterialResults,
 addApuItemMaterialComponentUI: Apu.addApuItemMaterialComponentUI,
 addApuItemLaborComponentUI: Apu.addApuItemLaborComponentUI,
 addApuItemEquipmentComponentUI: Apu.addApuItemEquipmentComponentUI,
 removeApuItemComponent: Apu.removeApuItemComponent,
 exportApuItem: Apu.exportApuItem,
 openApuBudget: Apu.openApuBudget,
 duplicateApuBudget: Apu.duplicateApuBudget,
 deleteApuBudget: Apu.deleteApuBudget,
 unshareApuBudget: Apu.unshareApuBudget,
 toggleApuProviderPickerSelection: Apu.toggleApuProviderPickerSelection,
 sendApuListToSelectedProviders: Apu.sendApuListToSelectedProviders,
 sendApuProviderOrder: Apu.sendApuProviderOrder,
 copyApuQuickList: Apu.copyApuQuickList,
 openApuProviderPicker: Apu.openApuProviderPicker,
 startProviderSignup: Auth.startProviderSignup,
 openProviderClaim: MapModule.openProviderClaim,
 resolveProviderClaim: adm('resolveProviderClaim'),
 removeSurveyItem: adm('removeSurveyItem'),
 addSurveyItem: adm('addSurveyItem'),
 closeProviderClaim: MapModule.closeProviderClaim,
 claimGoToAuth: MapModule.claimGoToAuth,
 addProviderPublicOfferToBudget: MapModule.addProviderPublicOfferToBudget,
 shareProviderPublicPage: MapModule.shareProviderPublicPage,
 openApuRegisterPrompt: Apu.openApuRegisterPrompt,
 addApuCustomComponentDraft: Apu.addApuCustomComponentDraft,
 removeApuCustomComponentDraft: Apu.removeApuCustomComponentDraft,
 openApuMaterialProviderPicker: Apu.openApuMaterialProviderPicker,
 closeApuMaterialProviderPicker: Apu.closeApuMaterialProviderPicker,
 chooseApuMaterialOffer: Apu.chooseApuMaterialOffer,
 clearApuMaterialProviderOffer: Apu.clearApuMaterialProviderOffer,
 toggleApuAddPanel: Apu.toggleApuAddPanel,
 toggleApuItemExpanded: Apu.toggleApuItemExpanded,
 addApuDirectMaterial: Apu.addApuDirectMaterial,
 toggleApuRubroGroup: Apu.toggleApuRubroGroup,
 addApuPhase: Apu.addApuPhase,
 removeApuPhase: Apu.removeApuPhase,
 updateApuPhaseNombre: Apu.updateApuPhaseNombre,
 updateApuPhaseFecha: Apu.updateApuPhaseFecha,
 updateApuPhaseEstado: Apu.updateApuPhaseEstado,
 setApuItemPhase: Apu.setApuItemPhase
 };


document.addEventListener('DOMContentLoaded', init);

// --- MODO OFFLINE / PWA -----------------------------------------------
// Registra el service worker (sw.js) que deja instalar NEXOBRA como app y
// cachea lo necesario para que abra sin conexión. Si algo falla acá (ej.
// un navegador viejo sin soporte), no debe romper el resto de la app --
// por eso todo queda envuelto en el if de arriba y en try/catch.
function actualizarBannerConexion() {
 const banner = document.getElementById('offline-banner');
 if (!banner) return;
 banner.hidden = navigator.onLine;
}
window.addEventListener('online', actualizarBannerConexion);
window.addEventListener('offline', actualizarBannerConexion);
document.addEventListener('DOMContentLoaded', actualizarBannerConexion);

if ('serviceWorker' in navigator) {
 window.addEventListener('load', () => {
 navigator.serviceWorker.register('/sw.js').then((reg) => {
 // Si ya había un service worker activo y se instaló uno nuevo
 // (subiste una versión nueva de sw.js), avisamos con un toast en
 // vez de recargar solos -- para no interrumpir a alguien que está
 // en medio de un cómputo.
 reg.addEventListener('updatefound', () => {
 const nuevoWorker = reg.installing;
 if (!nuevoWorker) return;
 nuevoWorker.addEventListener('statechange', () => {
 if (nuevoWorker.state === 'activated' && navigator.serviceWorker.controller) {
 ST.showToast('Hay una versión nueva de NEXOBRA.', { actionLabel: 'Actualizar', onAction: () => location.reload() });
 }
 });
 });
 // (09/12) La app instalada suele quedar abierta días: al volver a ella, buscar si hay versión nueva.
 document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
 }).catch((err) => {
 console.warn('No se pudo registrar el service worker (modo offline no disponible):', err);
 });
 });
}
