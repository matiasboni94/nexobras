// NEXOBRA - pricing.js

import * as Catalog from './catalog.js';
import * as Computo from './computo.js';
import * as ST from './state.js';

 export let sharedMonths = [];
 export async function loadIndexSeries() {
 if (!ST.supabaseClient) return;
 const { data, error } = await ST.supabaseClient
 .from('index_values')
 .select('reference_month, value, index_series!inner(code)')
 .eq('index_series.code', ST.indexState.seriesCode)
 .eq('is_published', true)
 .order('reference_month');

 if (error || !data || data.length === 0) {
 console.warn('No se pudo cargar la serie de IPC desde Supabase. Se usa el factor estático de respaldo.', error?.message);
 return;
 }

 ST.indexState.values = {};
 data.forEach(row => { ST.indexState.values[row.reference_month] = Number(row.value); });
 ST.indexState.months = data.map(row => row.reference_month);
 ST.indexState.loaded = true;
 }

 export function populateMonthSelect() {
 ST.wireYearMonthPicker(
 document.getElementById('price-year-select'),
 document.getElementById('price-month-select'),
 sharedMonths,
 ST.state.priceMonth,
 (value) => setPriceMonth(value)
 );
 }

 // --- MANO DE OBRA (UOCRA Zona A) ---
 // Cada rol es una index_series con applies_to = 'labor'. El valor ya está en
 // pesos (no es un índice base-100 como el IPC), así que no hace falta calcular
 // factor: el jornal del mes elegido se busca directo en la serie.
 export async function loadLaborSeries() {
 if (!ST.supabaseClient) return;
 const { data, error } = await ST.supabaseClient
 .from('index_values')
 .select('reference_month, value, index_series!inner(code, name, unit, applies_to)')
 .eq('index_series.applies_to', 'labor')
 .eq('is_published', true)
 .order('reference_month');

 if (error || !data || data.length === 0) {
 console.warn('No se pudo cargar la serie de mano de obra (UOCRA).', error?.message);
 return;
 }

 const porRol = {};
 data.forEach(row => {
 const code = row.index_series.code;
 if (!porRol[code]) {
 porRol[code] = { code, name: row.index_series.name, unit: row.index_series.unit, values: {} };
 }
 porRol[code].values[row.reference_month] = Number(row.value);
 });
 ST.laborState.roles = Object.values(porRol);
 // Solo cuentan los meses en los que TODOS los roles tienen dato (no solo alguno).
 const mesesConTodosLosRoles = [...new Set(data.map(r => r.reference_month))]
 .filter(m =>ST.laborState.roles.every(r => r.values[m] !== undefined))
 .sort();
 ST.laborState.months = mesesConTodosLosRoles;
 ST.laborState.loaded = true;
 }

 /**
 * Se llama una vez que IPC y UOCRA terminaron de cargar. Calcula la intersección
 * de meses disponibles en ambas series y fija ahí el único período del presupuesto,
 * para que materiales y mano de obra nunca queden con fechas distintas.
 */
 export async function reconcilePriceMonth() {
 if (!ST.indexState.loaded && !ST.laborState.loaded) return;

 if (ST.indexState.loaded && ST.laborState.loaded) {
 const interseccion = ST.indexState.months.filter(m =>ST.laborState.months.includes(m));
 sharedMonths = interseccion.length > 0 ? interseccion : ST.indexState.months;
 if (interseccion.length === 0) {
 console.warn('IPC y UOCRA no tienen ningún mes en común todavía; se usa solo la serie de IPC hasta que se actualice UOCRA (o viceversa).');
 }
 } else {
 // Todavía falta que termine de cargar una de las dos series; usamos la que ya está.
 sharedMonths = ST.indexState.loaded ? ST.indexState.months : ST.laborState.months;
 }

 // El mes calendario ACTUAL siempre queda seleccionable, aunque el IPC o
 // UOCRA todavía no lo hayan publicado (el IPC sale recién a mitad del mes
 // siguiente) -- así, si 3+ proveedores ya cargaron precios de ese mes,
 // se puede ver el precio de mercado real sin esperar la publicación oficial.
 const now = new Date();
 const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
 if (!sharedMonths.includes(currentMonthKey)) {
 sharedMonths = [...sharedMonths, currentMonthKey].sort();
 }

 setPriceMonth(sharedMonths[sharedMonths.length - 1], { silent: true });
 if (!ST.state.computoMonth) {
 // Solo la primera vez: "Mi Cómputo" arranca siempre en el mes más actual disponible.
 ST.state.computoMonth = sharedMonths[sharedMonths.length - 1];
 }
 await loadMarketAnchors(ST.state.priceMonth); // ancla de mercado ANTES de renderizar, si no la primera pasada queda con el respaldo viejo
 populateMonthSelect();
 populateLaborMonthSelect();
 populateComputoMonthSelect();
 renderIpcChart();
 updateReferenceStatus();
 Catalog.renderProducts();
 Catalog.renderLabor();
 Computo.updateCartUI();
 }

 export function populateComputoMonthSelect() {
 ST.wireYearMonthPicker(
 document.getElementById('computo-year-select'),
 document.getElementById('computo-month-select'),
 sharedMonths,
 ST.state.computoMonth,
 (value) => {
 ST.state.computoMonth = value;
 Computo.updateCartUI();
 }
 );
 }

 export async function setPriceMonth(value, { silent = false } = {}) {
 ST.state.priceMonth = value;
 ST.REFERENCE_PRICE_INFO.period = ST.monthLabel(ST.state.priceMonth);
 ST.REFERENCE_PRICE_INFO.updatedAt = new Date(`${ST.state.priceMonth}T00:00:00`).toLocaleDateString('es-AR');
 ST.REFERENCE_PRICE_INFO.source = 'INDEC (IPC) y UOCRA · único período para todo el presupuesto';
 if (silent) return;
 await loadMarketAnchors(value);
 populateMonthSelect();
 populateLaborMonthSelect();
 updateReferenceStatus();
 Catalog.renderProducts();
 Catalog.renderLabor();
 renderIpcChart();
 }

 export function populateLaborMonthSelect() {
 ST.wireYearMonthPicker(
 document.getElementById('labor-year-select'),
 document.getElementById('labor-month-select'),
 sharedMonths,
 ST.state.priceMonth,
 (value) => setPriceMonth(value)
 );
 }

 export let ipcChartInstance = null;
 let materialHistoryChartInstance = null;

 /**
 * Evolución histórica de precio para UN material puntual (a diferencia del
 * gráfico de IPC, que es el índice general). Lee directo de la tabla-caché
 * material_reference_anchors_cache -- ya tiene el precio mes a mes
 * calculado, no hace falta recalcular nada acá.
 */
 export async function openMaterialHistoryChart(materialId, materialName) {
 ST.materialHistorySubtitle.textContent = materialName;
 ST.materialHistoryStatus.textContent = 'Cargando...';
 ST.materialHistoryStatus.style.display = 'block';
 ST.materialHistoryChart.style.display = 'none';
 ST.materialHistoryModal.classList.add('open');
 ST.materialHistoryModalBackdrop.classList.add('open');
 document.body.style.overflow = 'hidden';

 const { data, error } = await ST.supabaseClient
 .from('material_reference_anchors_cache')
 .select('target_month, anchor_price, is_market_sourced')
 .eq('material_id', materialId)
 .eq('price_kind', 'sale')
 .not('anchor_price', 'is', null)
 .order('target_month');

 if (error) {
 ST.materialHistoryStatus.textContent = 'No se pudo cargar el historial: ' + error.message;
 return;
 }
 if (!data || data.length < 2) {
 ST.materialHistoryStatus.textContent = 'Todavía no hay suficiente historial de precios para este material.';
 return;
 }

 try {
 await ST.ensureChartJsLoaded();
 } catch (err) {
 ST.materialHistoryStatus.textContent = err.message;
 return;
 }

 ST.materialHistoryStatus.style.display = 'none';
 ST.materialHistoryChart.style.display = 'block';

 const labels = data.map(row =>ST.monthLabel(row.target_month));
 const values = data.map(row => row.anchor_price);
 const colors = data.map(row => row.is_market_sourced ? '#22c55e' : '#F5B000');

 if (materialHistoryChartInstance) {
 materialHistoryChartInstance.destroy();
 }
 materialHistoryChartInstance = new Chart(ST.materialHistoryChart.getContext('2d'), {
 type: 'line',
 data: {
 labels,
 datasets: [{
 label: 'Precio de referencia',
 data: values,
 borderColor: '#F5B000',
 backgroundColor: 'rgba(245,176,0,0.1)',
 pointBackgroundColor: colors,
 pointRadius: 4,
 tension: 0.2,
 fill: true
 }]
 },
 options: {
 responsive: true,
 plugins: {
 legend: { display: false },
 tooltip: {
 callbacks: {
 afterLabel: (ctx) => data[ctx.dataIndex].is_market_sourced ? ' Precio de mercado real' : ' Proyectado por IPC'
 }
 }
 },
 scales: {
 y: { ticks: { callback: (v) =>ST.formatMoney(v) } }
 }
 }
 });
 }

 export function closeMaterialHistoryModal() {
 ST.materialHistoryModal.classList.remove('open');
 ST.materialHistoryModalBackdrop.classList.remove('open');
 document.body.style.overflow = '';
 }


 export async function renderIpcChart() {
 // (26/11, velocidad) El gráfico solo está en "Quiénes Somos": no se baja Chart.js (~200 KB) en las demás vistas.
 if (ST.state.currentView !== 'about') return;
 const canvas = document.getElementById('ipc-evolution-chart');
 if (!canvas || ST.indexState.months.length === 0) return;

 try {
 await ST.ensureChartJsLoaded();
 } catch (err) {
 console.warn(err.message);
 return;
 }

 const labels = ST.indexState.months.map(ST.monthLabel);
 const data = ST.indexState.months.map(m =>ST.indexState.values[m]);
 const selectedIdx = ST.indexState.months.indexOf(ST.state.priceMonth);

 if (ipcChartInstance) {
 ipcChartInstance.data.labels = labels;
 ipcChartInstance.data.datasets[0].data = data;
 ipcChartInstance.data.datasets[0].pointBackgroundColor = ST.indexState.months.map((_, i) =>
 i === selectedIdx ? '#d97757' : 'rgba(217,119,87,0.25)');
 ipcChartInstance.data.datasets[0].pointRadius = ST.indexState.months.map((_, i) => i === selectedIdx ? 6 : 0);
 ipcChartInstance.resize(); // el canvas pudo haber estado oculto (display:none) cuando se creó
 ipcChartInstance.update();
 return;
 }

 ipcChartInstance = new Chart(canvas.getContext('2d'), {
 type: 'line',
 data: {
 labels,
 datasets: [{
 label: 'Índice IPC (dic-16 = 100)',
 data,
 borderColor: '#d97757',
 backgroundColor: 'rgba(217,119,87,0.08)',
 borderWidth: 2,
 fill: true,
 tension: 0.15,
 pointRadius: ST.indexState.months.map((_, i) => i === selectedIdx ? 6 : 0),
 pointBackgroundColor: ST.indexState.months.map((_, i) => i === selectedIdx ? '#d97757' : 'rgba(217,119,87,0.25)')
 }]
 },
 options: {
 responsive: true,
 maintainAspectRatio: false,
 plugins: { legend: { display: false } },
 scales: {
 x: { ticks: { maxTicksLimit: 8 } },
 y: { ticks: { callback: v => v.toLocaleString('es-AR') } }
 },
 onClick: (evt, elements) => {
 if (!elements.length) return;
 const idx = elements[0].index;
 const month = ST.indexState.months[idx];
 ST.state.priceMonth = month;
 const select = document.getElementById('price-month-select');
 if (select) select.value = month;
 ST.REFERENCE_PRICE_INFO.period = ST.monthLabel(month);
 ST.REFERENCE_PRICE_INFO.updatedAt = new Date(`${month}T00:00:00`).toLocaleDateString('es-AR');
 updateReferenceStatus();
 Catalog.renderProducts();
 renderIpcChart();
 }
 }
 });
 }

 /**
 * Caché de "anclas" de precio de mercado (Fase G1): para cada material,
 * desde qué mes/precio hay que proyectar por IPC. Se recalcula server-side
 * (ver 025_precio_referencia_mercado.sql) cada vez que cambia el mes
 * elegido, y se guarda acá para no tener que consultar Supabase en cada
 * renderizado de cada una de las 943 tarjetas del catálogo.
 */
 export const marketAnchorsState = {
 sale: { forMonth: null, byMaterial: {}, loaded: false },
 measurement: { forMonth: null, byMaterial: {}, loaded: false }
 };

 export async function loadMarketAnchors(targetMonth) {
 if (!ST.supabaseClient || !targetMonth) return;
 // Antes esto llamaba a una función que recalculaba los 943 materiales EN
 // VIVO en cada visita. Ahora simplemente lee de una tabla-caché que se
 // mantiene actualizada sola (un trigger la refresca al instante cuando
 // se aprueba una oferta, y un job nocturno la refresca completa como
 // red de seguridad) -- una consulta simple, no un cálculo pesado.
 await Promise.all(['sale', 'measurement'].map(async (kind) => {
 const { data, error } = await ST.traerTodo(() => ST.supabaseClient
 .from('material_reference_anchors_cache')
 .select('material_id, anchor_month, anchor_price, is_market_sourced')
 .eq('price_kind', kind)
 .eq('target_month', targetMonth)
 .order('material_id')); // (01/12) de a 1000 filas
 if (error) {
 console.warn(`No se pudieron cargar las anclas de mercado (${kind}): ${error.message}`);
 return;
 }
 const byMaterial = {};
 (data || []).forEach(row => { byMaterial[row.material_id] = row; });
 marketAnchorsState[kind] = { forMonth: targetMonth, byMaterial, loaded: true };
 }));
 }

 export function getReferencePrice(item, mode = ST.state.pricingMode, targetMonthOverride = null) {
 const targetDate = targetMonthOverride || ST.state.priceMonth;
 const kind = mode === 'venta' ? 'sale' : 'measurement';
 const cache = marketAnchorsState[kind];
 const anchor = (cache.loaded && cache.forMonth === targetDate) ? cache.byMaterial[item.id] : null;

 let baseDate, basePrice, isMarketSourced, basePeriodLabel;

 if (anchor && anchor.anchor_price != null) {
 // Camino nuevo: el ancla ya viene resuelta desde el server (mercado real
 // con 3+ proveedores ese mes, o el precio base de siempre si no había).
 baseDate = anchor.anchor_month; // ya viene como "YYYY-MM-01", coincide con las claves de indexState
 basePrice = Number(anchor.anchor_price);
 isMarketSourced = anchor.is_market_sourced;
 basePeriodLabel = ST.monthLabel(baseDate);
 } else {
 // Respaldo: todavía no cargaron las anclas (recién se abrió la página) o
 // no hay dato para este material puntual. Mismo cálculo de siempre.
 baseDate = ST.baseLabelToDate(item.mesBase);
 const ventaBase = Number(item.precioBase);
 basePrice = mode === 'venta' ? ventaBase : ventaBase * (Number(item.precioComputo) / Number(item.precioVenta || 1));
 isMarketSourced = false;
 basePeriodLabel = item.mesBase || 'período base no informado';
 }

 const indiceBase = baseDate ? ST.indexState.values[baseDate] : undefined;
 let indiceDestino = targetDate ? ST.indexState.values[targetDate] : undefined;
 let projectedFromEarlierMonth = null;

 if (indiceDestino === undefined && baseDate !== targetDate && ST.indexState.loaded && ST.indexState.months.length > 0) {
 // No hay IPC publicado todavía para el mes exacto elegido (típico: el
 // mes actual, ya que el IPC sale recién a mitad del mes siguiente).
 // En vez de dejar el precio completamente congelado en el valor base
 // sin ningún ajuste, usamos el último mes de IPC disponible <= el
 // elegido -- así se sigue proyectando con la mejor info que hay.
 const mesesDisponibles = ST.indexState.months.filter(m => m <= targetDate);
 if (mesesDisponibles.length > 0) {
 const sustituto = mesesDisponibles[mesesDisponibles.length - 1];
 if (sustituto !== targetDate) {
 indiceDestino = ST.indexState.values[sustituto];
 projectedFromEarlierMonth = sustituto;
 }
 }
 }

 let factor = 1;
 let dynamic = false;
 if (ST.indexState.loaded && indiceBase && indiceDestino) {
 factor = indiceDestino / indiceBase;
 dynamic = true;
 } else if (!anchor) {
 // Mismo respaldo estático de siempre, solo aplica si tampoco hay ancla.
 const ventaCurrent = Number(item.precioVenta);
 const ventaBase = Number(item.precioBase);
 factor = ventaBase > 0 && ventaCurrent > 0 ? ventaCurrent / ventaBase : 1;
 }

 const currentPrice = basePrice * factor;

 return {
 currentPrice,
 basePrice,
 factor,
 dynamic,
 isMarketSourced,
 projectedFromEarlierMonth, // null, o el mes real usado porque el elegido todavía no tiene IPC
 basePeriod: basePeriodLabel,
 targetPeriod: targetDate ? ST.monthLabel(targetDate) : ST.REFERENCE_PRICE_INFO.period,
 targetMonth: targetDate,
 unit: mode === 'venta' ? item.unidadVenta : item.unidadComputo
 };
 }

 /**
 * Resuelve el precio "en vivo" de un ítem del carrito contra un mes puntual
 * (normalmente ST.state.computoMonth). No depende de nada que se haya guardado
 * al momento de agregar el ítem: siempre vuelve a calcular desde el catálogo
 * base (materiales) o desde la serie de UOCRA (mano de obra). Así, cambiar el
 * mes en "Mi Cómputo" recalcula TODO el presupuesto de una sola vez.
 */
 export function resolveItemPricing(cartItem, targetMonth) {
 if (cartItem.type === 'labor') {
 const role = ST.laborState.roles.find(r => r.code === cartItem.id);
 let valor = role ? role.values[targetMonth] : undefined;
 let projectedFromEarlierMonth = null;

 if (valor === undefined && role && ST.laborState.loaded) {
 // UOCRA todavía no publicó este mes (recién sale a mitad del mes
 // siguiente) -- usamos el último mes disponible en vez de dejar
 // "sin dato" directamente.
 const mesesDisponibles = ST.laborState.months.filter(m => m <= targetMonth && role.values[m] !== undefined);
 if (mesesDisponibles.length > 0) {
 const sustituto = mesesDisponibles[mesesDisponibles.length - 1];
 valor = role.values[sustituto];
 projectedFromEarlierMonth = sustituto;
 }
 }

 return {
 unitPrice: valor !== undefined ? valor : 0,
 basePrice: null,
 factor: null,
 basePeriod: null,
 disponible: valor !== undefined,
 projectedFromEarlierMonth
 };
 }

 // Ítem elegido de un proveedor puntual: precio fijo tal cual se cargó al
 // elegirlo, no se recalcula contra ningún mes (no hay un "índice" de un
 // proveedor individual, solo lo que tiene puesto ahora mismo).
 if (cartItem.providerOfferId) {
 return {
 unitPrice: cartItem.providerPrice,
 basePrice: null,
 factor: null,
 basePeriod: null,
 disponible: true,
 isProviderSourced: true
 };
 }

 const material = NEXOBRA_DATA.find(m => m.id === cartItem.id);
 if (!material) {
 return { unitPrice: 0, basePrice: null, factor: null, basePeriod: null, disponible: false };
 }
 const trace = getReferencePrice(material, cartItem.mode || 'venta', targetMonth);
 return {
 unitPrice: trace.currentPrice,
 basePrice: trace.basePrice,
 factor: trace.factor,
 basePeriod: trace.basePeriod,
 disponible: true,
 isMarketSourced: trace.isMarketSourced,
 projectedFromEarlierMonth: trace.projectedFromEarlierMonth
 };
 }

 export function renderPriceTrace(item, mode = ST.state.pricingMode) {
 const trace = getReferencePrice(item, mode);
 const metodo = trace.dynamic
 ? `Índice IPC (INDEC): ${trace.basePeriod} → ${trace.targetPeriod}`
 : `Factor de referencia fijo (serie de IPC no disponible)`;
 return `
 <details class="price-trace">
 <summary>Ver cálculo y fuente</summary>
 <div class="price-trace-content">
 <div><span>Base:</span> <strong>${ST.formatMoney(trace.basePrice)} · ${trace.basePeriod}</strong></div>
 <div><span>Factor:</span> <strong>× ${ST.formatFactor(trace.factor)}</strong></div>
 <div><span>Fórmula:</span> ${ST.formatMoney(trace.basePrice)} × ${ST.formatFactor(trace.factor)} = <strong>${ST.formatMoney(trace.currentPrice)}</strong></div>
 <div><span>Método:</span> ${metodo}</div>
 <div><span>Fuente:</span> ${ST.REFERENCE_PRICE_INFO.source}</div>
 <p>Valor orientativo, sin impuestos ni flete incluidos. Confirmá precio final, disponibilidad, entrega y pago con el proveedor.</p>
 </div>
 </details>
 `;
 }

 export function updateReferenceStatus() {
 if (!ST.referencePriceStatus) return;
 // (18/11) Texto corto, en una línea debajo de los controles del catálogo.
 ST.referencePriceStatus.innerHTML = ST.state.priceMonth
 ? `Precios de referencia de <strong>${ST.escapeHtml(ST.REFERENCE_PRICE_INFO.period)}</strong>`
 : 'Precios de referencia NEXOBRA';
 ST.referencePriceStatus.title = `Fuente: ${ST.REFERENCE_PRICE_INFO.source} · Actualizado: ${ST.REFERENCE_PRICE_INFO.updatedAt}`;
 }

 export function toBaseMonthLabel(value) {
 if (!value) return 'período base no informado';
 const date = new Date(`${value}T00:00:00`);
 if (Number.isNaN(date.getTime())) return value;
 const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
 return `${months[date.getMonth()]}-${String(date.getFullYear()).slice(-2)}`;
 }

 export function newestPrice(prices, kind, dateField) {
 return (prices || [])
 .filter(price => price.price_kind === kind)
 .sort((a, b) =>String(b[dateField]).localeCompare(String(a[dateField])))[0];
 }

 export function mapRemoteMaterial(row) {
 const baseSale = newestPrice(row.material_price_bases, 'sale', 'base_month');
 const baseMeasurement = newestPrice(row.material_price_bases, 'measurement', 'base_month');
 const envase = Number(row.package_quantity) || 1;
 // Respaldo: si un material nunca tuvo un precio de "cómputo" cargado a
 // mano en la base (price_kind='measurement'), lo derivamos de venta ÷
 // envase -- la misma fórmula que ya usa el botón "Calcular" del editor
 // de materiales -- en vez de dejarlo en $0.
 const precioComputoCalculado = baseMeasurement?.amount
 ? Number(baseMeasurement.amount)
 : (baseSale?.amount ? Number(baseSale.amount) / envase : 0);

 return {
 id: row.id,
 rubro: row.rubro,
 categoria: row.category || '',
 subcategoria: row.subcategory || '',
 denominacion: row.denomination,
 tags: (row.material_aliases || []).map(alias => alias.alias),
 unidadVenta: row.sale_unit || '',
 unidadComputo: row.measurement_unit || '',
 envase,
 precioBase: Number(baseSale?.amount || 0),
 precioVenta: Number(baseSale?.amount || 0),
 precioComputo: precioComputoCalculado,
 mesBase: toBaseMonthLabel(baseSale?.base_month),
 // Repositorio técnico (marca, descripción, rendimiento): antes se
 // buscaban aparte, por tarjeta, en cada render del catálogo. Ahora
 // vienen ya incluidos acá, sincronizados junto con todo lo demás.
 brand: row.brand || null,
 technical_description: row.technical_description || null,
 yield_value: row.yield_value || null,
 yield_unit: row.yield_unit || null,
 // Agrupador de "necesidad genérica" (ej. "Cemento Portland x 50kg"),
 // cargado en la migración 020/021 -- lo usa la Calculadora de Obra
 // (js/apu.js) para ofrecer todas las marcas/presentaciones que cubren
 // el mismo insumo de un APU. null = material sin variantes (singleton).
 genericName: row.generic_name || null,
 // (14/12, Ronda 1) Versión de la imagen del material (migración 073). null = sin imagen.
 imagenV: row.imagen_v || null,
 grupoCat: row.grupo_catalogo || null, rubroCat: row.rubro_catalogo || null, generico: row.generico || null, // (17/12) migración 079
 // Cómo tratar este material dentro de su generic_name al ofrecer el
 // selector de "cambiar presentación" (migración 027) -- 'none'
 // (default en la base) = no ofrecer el selector, la mayoría de los
 // grupos son variantes dimensionales/estructurales no intercambiables.
 // Ver comentario largo en 027_apu_material_variant_mode.sql.
 variantGroupMode: row.variant_group_mode || 'none',
 packageNetQty: row.package_net_qty != null ? Number(row.package_net_qty) : null,
 // (01/12) Precio sacado de internet solo para poder calcular: se muestra
 // como "precio estimado, a confirmar" (migración 050).
 precioEstimado: Boolean(row.precio_estimado),
 precioFuente: row.precio_fuente || null
 };
 }

 /**
 * Sincroniza el catálogo en memoria (NEXOBRA_DATA) con la base de datos,
 * en segundo plano, apenas termina de cargar la página. NEXOBRA_DATA sigue
 * siendo lo que todos los módulos leen (nada de eso cambia) -- lo que
 * cambia es que, unos segundos después de abrir el sitio, ese contenido
 * se actualiza solo con lo último de la base: materiales nuevos que se
 * hayan aprobado, precios actualizados (a mano o por carga masiva), y
 * ficha técnica. Así "el archivo estático" deja de ser una foto vieja que
 * hay que acordarse de regenerar a mano.
 */
 export async function loadCatalogFromSupabase() {
 if (!ST.supabaseClient) return;

 // (01/12) precio_estimado / precio_fuente vienen de la migración 050. Si
 // todavía no se corrió, se pide de nuevo sin esas columnas para no
 // quedarse sin catálogo.
 const columnas = `
 id, rubro, category, subcategory, denomination, sale_unit, measurement_unit, package_quantity,
 brand, technical_description, yield_value, yield_unit, generic_name,
 variant_group_mode, package_net_qty,
 material_aliases(alias),
 material_price_bases(amount, price_kind, base_month, is_active)`;
 // (01/12) De a 1000 filas: hay más de 1000 materiales y Supabase corta ahí.
 // (14/12) imagen_v viene de la migración 073: si no se corrió, se pide sin esa columna.
 // (17/12) grupo_catalogo, rubro_catalogo y generico vienen de la 079
 let { data, error } = await ST.traerTodo(() => ST.supabaseClient
 .from('materials')
 .select(columnas + ', precio_estimado, precio_fuente, imagen_v, grupo_catalogo, rubro_catalogo, generico')
 .eq('active', true)
 .order('id'));
 if (error) {
 ({ data, error } = await ST.traerTodo(() => ST.supabaseClient.from('materials').select(columnas + ', precio_estimado, precio_fuente, imagen_v').eq('active', true).order('id')));
 }
 if (error) {
 ({ data, error } = await ST.traerTodo(() => ST.supabaseClient.from('materials').select(columnas + ', precio_estimado, precio_fuente').eq('active', true).order('id')));
 }
 if (error) {
 ({ data, error } = await ST.traerTodo(() => ST.supabaseClient.from('materials').select(columnas).eq('active', true).order('id')));
 }

 if (error) {
 console.warn('No se pudo sincronizar el catálogo con la base. Se conserva la copia local.', error.message);
 return;
 }
 if (!data || data.length === 0) return;

 // Antes de mapear: nos quedamos solo con los precios base ACTIVOS de
 // cada material (is_active=true) -- si alguna vez llegan varias filas
 // por material_id/price_kind (historial de precios viejos), no
 // queremos mezclar un precio ya reemplazado con el vigente.
 data.forEach(row => {
 row.material_price_bases = (row.material_price_bases || []).filter(p => p.is_active);
 });

 const remoteMaterials = data.map(mapRemoteMaterial).filter(item => item.precioVenta > 0);
 if (remoteMaterials.length === 0) return;

 NEXOBRA_DATA.splice(0, NEXOBRA_DATA.length, ...remoteMaterials);
 ST.REFERENCE_PRICE_INFO.source = 'Base de datos NEXOBRA';

 Catalog.renderHomeSubareas();
 Catalog.renderRubroPills();
 Catalog.renderProducts();
 Catalog.updateCatalogHeader();
 updateReferenceStatus();
 }

