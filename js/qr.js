// =========================================================
// qr.js — (01/12) QR dinámicos propios de NEXOBRA y carteles para el local
// =========================================================
// Cada cartel impreso lleva un link fijo: <sitio>/q/<código>. El Worker
// (worker.js) pregunta a Supabase adónde va (qr_resolver, migración 051):
//  · si el código ya está asignado, redirige a la ficha del comercio;
//  · si no, la app abre esta página: "Este comercio todavía no activó su
//    página en NEXOBRA" y, si entra el administrador, la asigna ahí mismo.
// Admin → "QR y carteles": generar una tanda, bajar el PDF (4 carteles A6
// por hoja A4), ver escaneos, reasignar o liberar.
// Mi Proveedor → "Cartel con QR": el comercio baja su propio cartel.
// El QR se arma en el navegador con qrcode-generator (MIT, copia local en
// js/vendor/qrcode.js) y el PDF con jsPDF (ya se usa en el reporte).
// =========================================================
import * as ST from './state.js';

const ALFABETO_RE = /^[A-HJKMNP-Z2-9]{5}$/;
const SITIO = 'nexobra.com.ar';

// (01/12) La librería de QR va como módulo en js/qrcode-lib.js (antes en js/vendor/, que no se publicó).
let qrLibPromise = null;
function ensureQrLib() {
  if (window.qrcode) return Promise.resolve();
  if (!qrLibPromise) qrLibPromise = import('./qrcode-lib.js').then(m => { window.qrcode = m.default; }).catch(e => { qrLibPromise = null; throw new Error('No se pudo cargar el generador de QR.'); });
  return qrLibPromise;
}

/** Link que va impreso en el cartel. Siempre el dominio de producción (el cartel dura años). */
export function linkDeCodigo(codigo) {
  return `https://${SITIO}/q/${codigo}`;
}

/** Matriz del QR (true = módulo negro). Corrección de errores M: aguanta un cartel algo gastado. */
async function matrizQr(texto) {
  await ensureQrLib();
  const qr = window.qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  const m = [];
  for (let r = 0; r < n; r++) { const fila = []; for (let c = 0; c < n; c++) fila.push(qr.isDark(r, c)); m.push(fila); }
  return m;
}

/** SVG del QR, para mostrarlo en pantalla. */
async function svgQr(texto, px = 180) {
  const m = await matrizQr(texto);
  const n = m.length, borde = 4, total = n + borde * 2;
  let d = '';
  m.forEach((fila, r) => fila.forEach((on, c) => { if (on) d += `M${c + borde} ${r + borde}h1v1h-1z`; }));
  return `<svg class="qr-svg" viewBox="0 0 ${total} ${total}" width="${px}" height="${px}" role="img" aria-label="Código QR" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
}

// ---------------------------------------------------------
// Cartel en PDF (jsPDF): A6 vertical, 105 × 148 mm
// ---------------------------------------------------------
// Logo de NEXOBRA: los dos chevrones cruzados del ícono del sitio (viewBox 459 × 416 de index.html).
const LOGO_ACENTO = [[32, 6], [449, 208], [32, 409], [32, 342], [309, 208], [32, 74]];
const LOGO_BASE = [[433, 7], [16, 208], [433, 409], [433, 342], [155, 208], [433, 74]];
function poligono(doc, puntos, x, y, k, color) {
  const p = puntos.map(([a, b]) => [x + a * k, y + b * k]);
  const tramos = p.slice(1).map((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]);
  doc.setFillColor(...color);
  doc.lines(tramos, p[0][0], p[0][1], [1, 1], 'F', true);
}
function dibujarLogo(doc, x, y, alto) {
  const k = alto / 416;
  poligono(doc, LOGO_ACENTO, x, y, k, [255, 208, 3]);
  poligono(doc, LOGO_BASE, x, y, k, [47, 47, 47]);
}

async function dibujarCartel(doc, x0, y0, { codigo, comercio = '', destino = 'ficha' }) {
  const W = 105, H = 148;
  const amarillo = [245, 176, 0], oscuro = [30, 34, 41], claro = [246, 245, 240], oroTexto = [224, 160, 0];
  // marco de corte
  doc.setDrawColor(200); doc.setLineWidth(0.2); doc.setLineDashPattern([1.5, 1.5], 0);
  doc.rect(x0, y0, W, H);
  doc.setLineDashPattern([], 0);
  // franja superior con la marca: el logo oficial (el mismo del encabezado y de og-nexobra.png),
  // sobre fondo claro para que se vean los dos chevrones (el oscuro se pierde sobre fondo oscuro)
  doc.setFillColor(...claro); doc.rect(x0, y0, W, 22, 'F');
  doc.setFillColor(...amarillo); doc.rect(x0, y0 + 22, W, 1.6, 'F');
  dibujarLogo(doc, x0 + 8, y0 + 5, 12);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(19);
  doc.setTextColor(...oscuro); doc.text('NEX', x0 + 25.5, y0 + 13.6);
  const wNex = doc.getTextWidth('NEX');
  doc.setTextColor(...oroTexto); doc.text('OBRA', x0 + 25.5 + wNex, y0 + 13.6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(95, 105, 119);
  doc.text('Cuánto vale, quién lo hace, dónde conviene comprar.', x0 + 25.5, y0 + 18.4);

  // nombre del comercio (o renglón en blanco)
  doc.setTextColor(...oscuro);
  if (comercio) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(comercio.length > 26 ? 13 : 16);
    const lineas = doc.splitTextToSize(comercio, W - 16).slice(0, 2);
    doc.text(lineas, x0 + W / 2, y0 + 33, { align: 'center' });
  } else {
    doc.setDrawColor(150); doc.setLineWidth(0.3); doc.line(x0 + 14, y0 + 35, x0 + W - 14, y0 + 35);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(140);
    doc.text('Nombre del comercio', x0 + W / 2, y0 + 38.5, { align: 'center' });
  }

  // QR
  const m = await matrizQr(linkDeCodigo(codigo));
  const n = m.length, lado = 64, mod = lado / n;
  const qx = x0 + (W - lado) / 2, qy = y0 + 44;
  doc.setFillColor(255, 255, 255); doc.rect(qx - 3, qy - 3, lado + 6, lado + 6, 'F');
  doc.setFillColor(17, 17, 17);
  m.forEach((fila, r) => {
    let c = 0;
    while (c < n) {
      if (!fila[c]) { c++; continue; }
      let fin = c; while (fin + 1 < n && fila[fin + 1]) fin++;
      doc.rect(qx + c * mod, qy + r * mod, (fin - c + 1) * mod + 0.02, mod + 0.02, 'F');
      c = fin + 1;
    }
  });

  // texto
  doc.setTextColor(...oscuro); doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5);
  const frase = destino === 'resenas' ? ['¿Te atendimos bien?', 'Dejanos tu reseña en NEXOBRA'] : ['Encontrá nuestros precios', 'y dejanos tu reseña en NEXOBRA'];
  doc.text(frase, x0 + W / 2, y0 + 120, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(95, 105, 119);
  doc.text('Escaneá el código con la cámara del celular', x0 + W / 2, y0 + 133, { align: 'center' });
  // (01/12) Pedido de Matías: sin el link con el código (/q/XXXXX) a la vista; solo el sitio
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(60);
  doc.text(SITIO, x0 + W / 2, y0 + 141, { align: 'center' });
}

async function pdfCarteles(lista, nombreArchivo) {
  await ST.ensurePdfLibsLoaded();
  const { jsPDF } = window.jspdf;
  const unSolo = lista.length === 1;
  const doc = unSolo ? new jsPDF({ unit: 'mm', format: 'a6' }) : new jsPDF({ unit: 'mm', format: 'a4' });
  if (unSolo) {
    await dibujarCartel(doc, 0, 0, lista[0]);
  } else {
    // 4 por hoja A4 (210 × 297): 2 × 2 de 105 × 148
    for (let i = 0; i < lista.length; i++) {
      if (i > 0 && i % 4 === 0) doc.addPage();
      const k = i % 4;
      await dibujarCartel(doc, (k % 2) * 105, Math.floor(k / 2) * 148.5, lista[i]);
    }
  }
  doc.save(nombreArchivo);
}

// ---------------------------------------------------------
// Página /q/<código> (solo llega acá si el código no está asignado)
// ---------------------------------------------------------
export async function abrirPaginaQr(codigoCrudo) {
  const root = document.getElementById('qr-root');
  if (!root) return;
  const codigo = String(codigoCrudo || '').toUpperCase();
  document.title = 'Código QR de NEXOBRA | NEXOBRA';
  if (!ALFABETO_RE.test(codigo)) {
    root.innerHTML = paginaSimple('Ese código no es válido', 'Revisá que el link esté completo.');
    return;
  }
  root.innerHTML = '<p class="qr-cargando">Buscando el código…</p>';
  let info = null;
  try {
    const { data, error } = await ST.supabaseClient.rpc('qr_estado', { p_codigo: codigo });
    if (error) throw error;
    info = data;
  } catch (e) {
    root.innerHTML = paginaSimple('No pudimos leer el código', 'Probá de nuevo en un rato.');
    return;
  }
  if (!info || info.estado === 'inexistente') {
    root.innerHTML = paginaSimple('Este código no existe', 'Puede que el cartel sea de una prueba. Mirá los comercios que ya están en NEXOBRA.');
    return;
  }
  if (info.estado === 'asignado' && info.slug) {
    // Pasa si el Worker no redirigió (p. ej. en local): se va a la ficha igual.
    window.location.replace(`/proveedor/${encodeURIComponent(info.slug)}?utm_source=qr&qr=${codigo}`);
    return;
  }
  root.innerHTML = `
    <div class="qr-pagina">
      <div class="qr-icono" aria-hidden="true">▦</div>
      <h1>Este comercio todavía no activó su página en NEXOBRA</h1>
      <p>Mientras tanto, podés ver los precios de referencia de materiales y los comercios de la zona que ya están en NEXOBRA.</p>
      <div class="qr-acciones">
        <button type="button" class="btn-computo" onclick="window.nexoBraApp.switchView('providers-directory')">Ver comercios de la zona</button>
        <button type="button" class="qr-btn-sec" onclick="window.nexoBraApp.switchView('catalog')">Ver precios de materiales</button>
      </div>
      <p class="qr-codigo-chico">Código del cartel: <strong>${codigo}</strong></p>
      <div id="qr-admin-asignar"></div>
    </div>`;
  // La sesión y el perfil pueden terminar de cargar después que la página: se espera un poco.
  for (let i = 0; i < 20; i++) {
    if (ST.authState.profile?.role === 'admin') { pintarAsignador(codigo); return; }
    if (i > 4 && !ST.authState.user) return;
    await new Promise(r => setTimeout(r, 250));
  }
}

function paginaSimple(titulo, texto) {
  return `<div class="qr-pagina"><div class="qr-icono" aria-hidden="true">▦</div><h1>${ST.escapeHtml(titulo)}</h1><p>${ST.escapeHtml(texto)}</p>
    <div class="qr-acciones"><button type="button" class="btn-computo" onclick="window.nexoBraApp.switchView('providers-directory')">Ver comercios de la zona</button></div></div>`;
}

/** Solo el admin: buscador de fichas para asignar este código ahí mismo (en el local, con el celular). */
function pintarAsignador(codigo) {
  const cont = document.getElementById('qr-admin-asignar');
  if (!cont) return;
  cont.innerHTML = `
    <div class="qr-asignar">
      <h2>Asignar a un comercio <span class="qr-solo-admin">solo vos lo ves</span></h2>
      <label for="qr-buscar-ficha">Buscá la ficha por nombre o localidad</label>
      <input type="search" id="qr-buscar-ficha" class="form-input" placeholder="Ej.: Corralón San Martín" autocomplete="off">
      <label class="qr-check"><input type="checkbox" id="qr-destino-resenas"> Que abra directo en las reseñas</label>
      <div id="qr-fichas" class="qr-fichas" aria-live="polite"></div>
    </div>`;
  const input = document.getElementById('qr-buscar-ficha');
  let t = null;
  const buscar = async () => {
    const lista = document.getElementById('qr-fichas');
    const { data, error } = await ST.supabaseClient.rpc('admin_qr_buscar_fichas', { p_texto: input.value.trim() });
    if (error) { lista.innerHTML = `<p class="qr-error">${ST.escapeHtml(error.message)}</p>`; return; }
    if (!data || !data.length) { lista.innerHTML = '<p class="qr-vacio">No encontramos fichas con ese nombre.</p>'; return; }
    lista.innerHTML = data.map(f => `
      <button type="button" class="qr-ficha" data-branch="${ST.escapeHtml(f.branch_id)}">
        <strong>${ST.escapeHtml(f.comercio || f.sucursal)}</strong>
        <span>${ST.escapeHtml([f.sucursal !== f.comercio ? f.sucursal : '', f.localidad].filter(Boolean).join(' · '))}</span>
      </button>`).join('');
    lista.querySelectorAll('.qr-ficha').forEach(b => b.addEventListener('click', () => asignar(codigo, b.dataset.branch, b.querySelector('strong').textContent)));
  };
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(buscar, 250); });
  buscar();
}

async function asignar(codigo, branchId, nombre) {
  if (!confirm(`¿Asignar el cartel ${codigo} a ${nombre}?`)) return;
  const resenas = document.getElementById('qr-destino-resenas')?.checked;
  const { data, error } = await ST.supabaseClient.rpc('admin_qr_asignar', { p_codigo: codigo, p_branch_id: branchId, p_destino: resenas ? 'resenas' : 'ficha' });
  if (error) { ST.showToast('No se pudo asignar: ' + error.message); return; }
  const cont = document.getElementById('qr-admin-asignar');
  if (cont) cont.innerHTML = `<div class="qr-ok">Listo: el cartel <strong>${codigo}</strong> ya lleva a <a href="/proveedor/${encodeURIComponent(data.slug)}">${ST.escapeHtml(nombre)}</a>. Probalo escaneando de nuevo.</div>`;
  ST.showToast('QR asignado');
}

// ---------------------------------------------------------
// Admin → QR y carteles
// ---------------------------------------------------------
let adminQrCache = [];

export async function cargarAdminQr() {
  const root = document.getElementById('admin-qr-root');
  if (!root) return;
  root.innerHTML = `
    <div class="qr-admin-generar">
      <p>Generá una tanda de carteles <strong>sin asignar</strong>, imprimilos y llevalos a los locales. Cuando un comercio acepte, escaneá el cartel con tu celular (con tu sesión abierta) y asignalo a su ficha. Se puede reasignar sin reimprimir.</p>
      <div class="qr-admin-form">
        <label>Cantidad <input type="number" id="qr-gen-cant" class="form-input" min="1" max="200" value="8"></label>
        <label>Al escanear abre
          <select id="qr-gen-destino" class="form-select"><option value="ficha">la ficha del comercio</option><option value="resenas">las reseñas</option></select>
        </label>
        <label>Nota (opcional) <input type="text" id="qr-gen-nota" class="form-input" maxlength="200" placeholder="Ej.: tanda para Oberá centro"></label>
        <button type="button" class="btn-computo" id="qr-gen-btn">Generar y bajar PDF</button>
      </div>
    </div>
    <div class="qr-admin-lista-head">
      <h3>Códigos</h3>
      <select id="qr-filtro" class="form-select" aria-label="Filtrar códigos">
        <option value="">Todos</option><option value="libres">Sin asignar</option><option value="asignados">Asignados</option>
      </select>
    </div>
    <div id="qr-admin-lista" class="table-view-container"><p class="qr-cargando">Cargando…</p></div>`;
  document.getElementById('qr-gen-btn').addEventListener('click', generarTanda);
  document.getElementById('qr-filtro').addEventListener('change', pintarListaAdmin);
  await recargarListaAdmin();
}

async function recargarListaAdmin() {
  const cont = document.getElementById('qr-admin-lista');
  const { data, error } = await ST.supabaseClient.rpc('admin_qr_listar');
  if (error) {
    const falta = /admin_qr_listar|function|schema cache/i.test(error.message || '');
    if (cont) cont.innerHTML = `<p class="qr-error">${falta ? 'Falta correr la migración 051 (QR dinámicos) en Supabase.' : ST.escapeHtml(error.message)}</p>`;
    return;
  }
  adminQrCache = data || [];
  pintarListaAdmin();
}

function pintarListaAdmin() {
  const cont = document.getElementById('qr-admin-lista');
  if (!cont) return;
  const f = document.getElementById('qr-filtro')?.value || '';
  const filas = adminQrCache.filter(q => !f || (f === 'libres' ? !q.branch_id : !!q.branch_id));
  if (!filas.length) { cont.innerHTML = '<p class="qr-vacio" style="padding:12px;">Todavía no hay códigos. Generá la primera tanda arriba.</p>'; return; }
  const fecha = v => v ? new Date(v).toLocaleDateString('es-AR') : '—';
  cont.innerHTML = `<table class="materials-table qr-tabla">
    <thead><tr><th>Código</th><th>Comercio</th><th>Abre</th><th>Escaneos</th><th>Último</th><th>Tanda</th><th></th></tr></thead>
    <tbody>${filas.map(q => `<tr>
      <td><code>${q.codigo}</code></td>
      <td>${q.branch_id ? `<a href="/proveedor/${encodeURIComponent(q.slug || '')}">${ST.escapeHtml(q.comercio || q.sucursal || '')}</a><br><small>${ST.escapeHtml(q.localidad || '')}</small>` : '<span class="qr-libre">sin asignar</span>'}</td>
      <td>${q.destino === 'resenas' ? 'reseñas' : 'ficha'}</td>
      <td>${q.escaneos || 0}</td>
      <td>${fecha(q.ultimo_escaneo)}</td>
      <td>${q.tanda ?? '—'}${q.nota ? `<br><small>${ST.escapeHtml(q.nota)}</small>` : ''}</td>
      <td class="qr-tabla-acciones">
        <button type="button" class="qr-link" data-qr-pdf="${q.codigo}">Cartel</button>
        <a class="qr-link" href="/q/${q.codigo}" target="_blank" rel="noopener">${q.branch_id ? 'Probar' : 'Asignar'}</a>
        ${q.branch_id ? `<button type="button" class="qr-link" data-qr-liberar="${q.codigo}">Liberar</button>` : ''}
      </td></tr>`).join('')}</tbody></table>`;
  cont.querySelectorAll('[data-qr-pdf]').forEach(b => b.addEventListener('click', () => {
    const q = adminQrCache.find(x => x.codigo === b.dataset.qrPdf);
    pdfCarteles([{ codigo: q.codigo, comercio: q.comercio || '', destino: q.destino }], `nexobra-cartel-${q.codigo}.pdf`).catch(e => ST.showToast(e.message));
  }));
  cont.querySelectorAll('[data-qr-liberar]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm(`¿Liberar el código ${b.dataset.qrLiberar}? El cartel va a mostrar "todavía no activó su página" hasta que lo asignes de nuevo.`)) return;
    const { error } = await ST.supabaseClient.rpc('admin_qr_liberar', { p_codigo: b.dataset.qrLiberar });
    if (error) { ST.showToast('No se pudo liberar: ' + error.message); return; }
    ST.showToast('Código liberado'); recargarListaAdmin();
  }));
}

async function generarTanda() {
  const btn = document.getElementById('qr-gen-btn');
  const cant = Math.max(1, Math.min(200, parseInt(document.getElementById('qr-gen-cant').value, 10) || 0));
  const destino = document.getElementById('qr-gen-destino').value;
  const nota = document.getElementById('qr-gen-nota').value.trim();
  btn.disabled = true; btn.textContent = 'Generando…';
  try {
    const { data, error } = await ST.supabaseClient.rpc('admin_qr_generar', { p_cantidad: cant, p_destino: destino, p_nota: nota || null });
    if (error) throw error;
    const lista = (data || []).map(r => ({ codigo: r.codigo, comercio: '', destino }));
    await pdfCarteles(lista, `nexobra-carteles-tanda-${data?.[0]?.tanda ?? ''}.pdf`);
    ST.showToast(`Listo: ${lista.length} carteles nuevos`);
    await recargarListaAdmin();
  } catch (e) {
    ST.showToast('No se pudo generar: ' + (e.message || e));
  } finally {
    btn.disabled = false; btn.textContent = 'Generar y bajar PDF';
  }
}

// ---------------------------------------------------------
// Mi Proveedor → cartel del propio comercio
// ---------------------------------------------------------
export async function prepararCartelProveedor() {
  const cont = document.getElementById('provider-qr-preview');
  const branch = ST.providerState && ST.providerState.branch;
  if (!cont) return;
  if (!branch || !branch.id) { cont.innerHTML = '<p class="qr-vacio">Guardá primero los datos de tu local para tener tu cartel.</p>'; return; }
  const { data, error } = await ST.supabaseClient.rpc('mi_qr_cartel', { p_branch_id: branch.id });
  if (error) {
    cont.innerHTML = `<p class="qr-error">${/mi_qr_cartel|function|schema cache/i.test(error.message || '') ? 'El cartel todavía no está disponible.' : ST.escapeHtml(error.message)}</p>`;
    return;
  }
  const comercio = (ST.providerState.provider && ST.providerState.provider.business_name) || branch.name || '';
  cont.innerHTML = `<div class="qr-proveedor">
      ${await svgQr(linkDeCodigo(data.codigo), 150)}
      <div>
        <p>Tu código: <strong>${data.codigo}</strong> · lleva a tu ficha de NEXOBRA.</p>
        <p class="qr-escaneos">Escaneos hasta hoy: <strong>${data.escaneos || 0}</strong> (también aparecen en tu reporte mensual).</p>
        <button type="button" class="btn-computo" id="btn-cartel-qr-pdf">Descargar cartel (PDF A6)</button>
      </div>
    </div>`;
  document.getElementById('btn-cartel-qr-pdf').addEventListener('click', () =>
    pdfCarteles([{ codigo: data.codigo, comercio, destino: 'ficha' }], `nexobra-cartel-${data.codigo}.pdf`).catch(e => ST.showToast(e.message)));
}
