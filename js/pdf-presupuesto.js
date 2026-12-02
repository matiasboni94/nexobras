// js/pdf-presupuesto.js — Presupuesto para el comitente en PDF (02/12)
// Se configura antes de bajarlo: encabezado con el logo y el nombre del emprendimiento,
// datos de la obra, planilla resumen (sin desglosar), plan por etapas, dibujos de
// Armá tu casa (planta, fachada y 3D) y, si se quiere, los análisis de precios (APU).
// Al final, notas y la firma del profesional. NEXOBRA va chico, en gris, al pie.
import * as ST from './state.js';
import * as Apu from './apu.js';

const CLAVE = 'nexobra_pdf_pref';
const DEF = {
  emprendimiento: '', logo: '', firmaNombre: '', firmaTitulo: '', firmaMatricula: '',
  notas: 'Precios válidos por 15 días. No incluye: proyecto, dirección de obra, permisos ni conexiones de servicios, salvo que se indique. Los plazos son estimados.',
  datosObra: true, incidencia: true, plan: true, apus: false, planta: true, fachada: true, vista3d: true
};
function leerPref() { try { return { ...DEF, ...(JSON.parse(localStorage.getItem(CLAVE) || '{}')) }; } catch (e) { return { ...DEF }; } }
function guardarPref(p) { try { localStorage.setItem(CLAVE, JSON.stringify(p)); } catch (e) { ST.showToast('El logo es muy pesado para guardarlo en este navegador: se usa solo esta vez.'); } }
const esc = (s) => ST.escapeHtml(String(s ?? ''));

// ---------------------------------------------------------------------------
// Diálogo de configuración
// ---------------------------------------------------------------------------
export function abrirDialogo() {
  if (!ST.authState.user) { ST.showToast('El PDF para el comitente es para cuentas registradas.'); return; }
  if (!ST.state.apuBudgetItems.length) { ST.showToast('Agregá tareas al presupuesto primero.'); return; }
  const pref = leerPref();
  const prof = ST.authState.profile || {};
  if (!pref.firmaNombre) pref.firmaNombre = prof.full_name || '';
  if (!pref.firmaMatricula && prof.matricula) pref.firmaMatricula = prof.matricula;
  if (!pref.firmaTitulo && prof.rubro_habitual) pref.firmaTitulo = prof.rubro_habitual;
  const d = Apu.datosParaPdf();
  const hayCasa = !!d.casa, hayPlan = d.plan.acts.length >= 2;
  document.getElementById('pdf-comitente-dialog')?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = 'pdf-comitente-dialog';
  dlg.className = 'pdfc-dialog';
  dlg.setAttribute('aria-labelledby', 'pdfc-tit');
  const chk = (k, txt, extra = '') => `<label class="pdfc-chk"><input type="checkbox" name="${k}"${pref[k] ? ' checked' : ''}${extra}> ${txt}</label>`;
  dlg.innerHTML = `
    <form method="dialog" class="pdfc-form">
      <div class="pdfc-head"><h2 id="pdfc-tit">Presupuesto para el comitente (PDF)</h2><button type="button" class="pdfc-x" value="cancel" aria-label="Cerrar">×</button></div>
      <fieldset><legend>Encabezado</legend>
        <label class="pdfc-campo">Nombre del emprendimiento o estudio<input name="emprendimiento" maxlength="80" value="${esc(pref.emprendimiento)}" placeholder="Ej.: Estudio Benítez · Construcciones"></label>
        <div class="pdfc-logo">
          <span class="pdfc-logo-prev">${pref.logo ? `<img src="${esc(pref.logo)}" alt="Tu logo">` : 'Sin logo'}</span>
          <label class="btn-action-drawer btn-copy">Elegir logo<input type="file" accept="image/png,image/jpeg,image/webp" name="logoFile" hidden></label>
          ${pref.logo ? '<button type="button" class="apu-link-btn" data-pdfc="sinlogo">Quitar</button>' : ''}
        </div>
      </fieldset>
      <fieldset><legend>Qué incluir</legend>
        ${chk('datosObra', 'Datos de la obra (nombre, ubicación, comitente, referencia)')}
        <label class="pdfc-chk"><input type="checkbox" checked disabled> Planilla resumen: rubro, unidad, cantidad, precio unitario y total</label>
        ${chk('incidencia', 'Incidencia de cada rubro (%)')}
        ${chk('plan', `Plan por etapas con el plazo estimado${hayPlan ? ` (${d.plan.fin} días hábiles)` : ' (hacen falta al menos 2 etapas)'}`, hayPlan ? '' : ' disabled')}
        ${chk('apus', 'Análisis de precios de cada tarea (APU), como anexo')}
        ${hayCasa ? `<div class="pdfc-sub">Dibujos de Armá tu casa (orientativos):</div>
          ${chk('planta', 'Planta')} ${chk('fachada', 'Fachada')} ${chk('vista3d', 'Vista 3D')}` : '<p class="pdfc-nota">Si el presupuesto sale de "Armá tu casa", también podés sumar la planta, la fachada y la vista 3D.</p>'}
      </fieldset>
      <fieldset><legend>Notas y firma</legend>
        <label class="pdfc-campo">Notas para el comitente<textarea name="notas" rows="3" maxlength="900">${esc(pref.notas)}</textarea></label>
        <div class="pdfc-grid">
          <label class="pdfc-campo">Firma: nombre y apellido<input name="firmaNombre" maxlength="80" value="${esc(pref.firmaNombre)}"></label>
          <label class="pdfc-campo">Título o profesión<input name="firmaTitulo" maxlength="80" value="${esc(pref.firmaTitulo)}" placeholder="Ej.: Ingeniero civil · MMO"></label>
          <label class="pdfc-campo">Matrícula<input name="firmaMatricula" maxlength="40" value="${esc(pref.firmaMatricula)}"></label>
        </div>
      </fieldset>
      <div class="pdfc-pie">
        <button type="button" class="btn-action-drawer btn-copy" value="cancel">Cancelar</button>
        <button type="submit" class="btn-computo" value="ok">Descargar PDF</button>
      </div>
    </form>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector('form');
  const leer = () => {
    const f = new FormData(form);
    const out = { ...pref };
    ['emprendimiento', 'notas', 'firmaNombre', 'firmaTitulo', 'firmaMatricula'].forEach(k => { out[k] = String(f.get(k) || '').trim(); });
    ['datosObra', 'incidencia', 'plan', 'apus', 'planta', 'fachada', 'vista3d'].forEach(k => { const el = form.elements[k]; if (el && !el.disabled) out[k] = el.checked; });
    return out;
  };
  form.addEventListener('change', async (e) => {
    if (e.target.name !== 'logoFile' || !e.target.files[0]) return;
    try {
      pref.logo = await achicarLogo(e.target.files[0]);
      dlg.querySelector('.pdfc-logo-prev').innerHTML = `<img src="${esc(pref.logo)}" alt="Tu logo">`;
    } catch (err) { ST.showToast(err.message || 'No se pudo leer la imagen.'); }
  });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-pdfc="sinlogo"]')) { pref.logo = ''; dlg.querySelector('.pdfc-logo-prev').textContent = 'Sin logo'; e.target.remove(); }
    if (e.target.closest('[value="cancel"]')) dlg.close();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const p = leer();
    guardarPref(p);
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true; btn.textContent = 'Armando el PDF…';
    try { await generar(p); dlg.close(); } catch (err) { console.error(err); ST.showToast(err.message || 'No se pudo armar el PDF.'); }
    finally { btn.disabled = false; btn.textContent = 'Descargar PDF'; }
  });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

function achicarLogo(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Elegí una imagen PNG, JPG o WEBP.'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('La imagen es muy pesada (más de 8 MB).'));
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 480 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    img.src = URL.createObjectURL(file);
  });
}

// ---------------------------------------------------------------------------
// Imágenes auxiliares: SVG → PNG y vista 3D
// ---------------------------------------------------------------------------
function svgAPng(html, escala = 2) {
  return new Promise((resolve) => {
    const m = String(html || '').match(/<svg[\s\S]*<\/svg>/);
    if (!m) return resolve(null);
    let svg = m[0];
    if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    const vb = (svg.match(/viewBox="([^"]+)"/) || [])[1];
    let w = Number((svg.match(/\swidth="([\d.]+)"/) || [])[1]), h = Number((svg.match(/\sheight="([\d.]+)"/) || [])[1]);
    if ((!w || !h) && vb) { const p = vb.split(/[\s,]+/).map(Number); w = p[2]; h = p[3]; svg = svg.replace('<svg', `<svg width="${w}" height="${h}"`); }
    if (!w || !h) return resolve(null);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.round(w * escala); c.height = Math.round(h * escala);
      const cx = c.getContext('2d'); cx.fillStyle = '#FFFFFF'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(img, 0, 0, c.width, c.height);
      resolve({ data: c.toDataURL('image/png'), w, h });
    };
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
// Los dibujos de Armá tu casa son HTML con CSS (no SVG): se dibujan fuera de la pantalla, se copian
// los estilos calculados a cada elemento y se pasan a imagen con un SVG foreignObject.
async function htmlAPng(html, escala = 2) {
  const cont = document.createElement('div');
  cont.style.cssText = 'position:fixed;left:-10000px;top:0;width:1100px;background:#fff';
  cont.innerHTML = html;
  // sin los controles de edición (tiradores del lote y lápices de las cotas)
  cont.querySelectorAll('.casa-tirador, [data-lote-drag]').forEach(e => e.remove());
  cont.querySelectorAll('.casa-cota-btn span[aria-hidden="true"]').forEach(e => e.remove());
  document.body.appendChild(cont);
  try {
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const src = cont.firstElementChild;
    if (!src) return null;
    const rect = src.getBoundingClientRect();
    const w = Math.ceil(rect.width), h = Math.ceil(rect.height);
    if (w < 10 || h < 10) return null;
    const clon = src.cloneNode(true);
    const copiar = (a, b) => {
      if (a.nodeType !== 1) return;
      const cs = getComputedStyle(a);
      let t = '';
      for (let i = 0; i < cs.length; i++) { const pr = cs[i]; t += `${pr}:${cs.getPropertyValue(pr)};`; }
      b.setAttribute('style', t);
      for (let i = 0; i < a.children.length; i++) copiar(a.children[i], b.children[i]);
    };
    copiar(src, clon);
    clon.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    const xml = new XMLSerializer().serializeToString(clon);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="100%" height="100%">${xml}</foreignObject></svg>`;
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const c = document.createElement('canvas'); c.width = w * escala; c.height = h * escala;
    const cx = c.getContext('2d'); cx.fillStyle = '#FFFFFF'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/png'), w, h };
  } catch (e) { console.warn('No se pudo pasar el dibujo a imagen', e); return null; }
  finally { cont.remove(); }
}
async function foto3d(geo) {
  try {
    const M = await import('./casa-3d.js');
    if (!M.hayWebGL()) return null;
    const cont = document.createElement('div');
    cont.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:720px';
    document.body.appendChild(cont);
    const v = await M.crearVisor(cont, geo);
    await new Promise(r => setTimeout(r, 400));
    v.medir(); v.dibujar();
    const data = v.renderer.domElement.toDataURL('image/jpeg', 0.86);
    v.destruir(); cont.remove();
    return { data, w: 1200, h: 720 };
  } catch (e) { return null; }
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
const money = (n) => ST.formatMoney(n);
const qty = (n) => ST.formatQty(n);

async function generar(p) {
  await ST.ensurePdfLibsLoaded();
  const { jsPDF } = window.jspdf;
  const d = Apu.datosParaPdf();
  const meta = d.meta;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const limpio = (t) => String(t ?? '').replace(/²/g, '2').replace(/³/g, '3').replace(/→/g, '->').replace(/≈/g, '~').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/[^\x00-\xFF·–—€•]/g, '');
  const _text = doc.text.bind(doc), _split = doc.splitTextToSize.bind(doc);
  doc.text = (t, ...a) => _text(Array.isArray(t) ? t.map(limpio) : limpio(t), ...a);
  doc.splitTextToSize = (t, ...a) => _split(limpio(t), ...a);
  const W = 210, H = 297, M = 15, ANCHO = W - 2 * M;
  const TOP = 38, BOTTOM = H - 16;
  let y = TOP;
  const fecha = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
  const logo = p.logo ? await medirImagen(p.logo) : null;

  const encabezado = () => {
    let x = M;
    if (logo) { const e = Math.min(36 / logo.w, 16 / logo.h), w = logo.w * e, h = logo.h * e; doc.addImage(p.logo, 'PNG', M, 9 + (16 - h) / 2, w, h); x = M + w + 4; }
    doc.setTextColor(25, 30, 36);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
    doc.text(p.emprendimiento || p.firmaNombre || 'Presupuesto de obra', x, 15, { maxWidth: 95 });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(94, 105, 119);
    const sub = [p.firmaNombre, p.firmaTitulo, p.firmaMatricula ? 'Mat. ' + p.firmaMatricula : ''].filter(Boolean).join(' · ');
    if (sub) doc.text(sub, x, 20, { maxWidth: 95 });
    // a la derecha: la obra
    doc.setTextColor(25, 30, 36); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('PRESUPUESTO', W - M, 13, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(63, 71, 82);
    const obra = [meta.obraNombre || meta.name, meta.obraComitente ? 'Comitente: ' + meta.obraComitente : '', meta.obraUbicacion, fecha].filter(Boolean);
    obra.slice(0, 4).forEach((t, i) => doc.text(String(t), W - M, 18 + i * 4, { align: 'right', maxWidth: 80 }));
    doc.setDrawColor(226, 230, 236); doc.setLineWidth(0.4); doc.line(M, 33, W - M, 33);
  };
  const pie = (n, total) => {
    doc.setDrawColor(226, 230, 236); doc.setLineWidth(0.3); doc.line(M, H - 12, W - M, H - 12);
    logoNexobra(doc, M, H - 9.6, 3.6);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(150, 156, 165);
    doc.text('Hecho con NEXOBRA · nexobra.com.ar', M + 5, H - 7.2);
    doc.text(`Página ${n} de ${total}`, W - M, H - 7.2, { align: 'right' });
  };
  const nuevaPagina = () => { doc.addPage(); y = TOP; };
  const espacio = (h) => { if (y + h > BOTTOM) nuevaPagina(); };
  const titulo = (t) => {
    espacio(12);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(25, 30, 36);
    doc.text(t, M, y + 4); y += 8;
  };
  const parrafo = (t, size = 8.5, color = [63, 71, 82]) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(size); doc.setTextColor(...color);
    const lineas = doc.splitTextToSize(String(t), ANCHO);
    lineas.forEach(l => { espacio(4.2); doc.text(l, M, y + 3); y += 4.2; });
  };

  // ---- 1. Datos de la obra
  if (p.datosObra) {
    titulo('Datos de la obra');
    const filas = [['Obra', meta.obraNombre || meta.name], ['Ubicación', meta.obraUbicacion], ['Comitente', meta.obraComitente], ['Referencia', meta.obraReferencia], ['Fecha', fecha]].filter(([, v]) => v);
    doc.setFontSize(8.5);
    filas.forEach(([k, v]) => {
      espacio(5);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(94, 105, 119); doc.text(k, M, y + 3);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(25, 30, 36); doc.text(String(v), M + 28, y + 3, { maxWidth: ANCHO - 28 });
      y += 5;
    });
    y += 3;
  }

  // ---- 2. Planilla resumen
  titulo('Planilla resumen de cómputo y presupuesto');
  const cols = p.incidencia
    ? [['Ítem', 12], ['Rubro / tarea', 72], ['Un.', 12], ['Cantidad', 18], ['P. unitario', 24], ['Total', 26], ['Inc.', 16]]
    : [['Ítem', 12], ['Rubro / tarea', 82], ['Un.', 14], ['Cantidad', 20], ['P. unitario', 26], ['Total', 26]];
  const xs = []; cols.reduce((x, [, w]) => { xs.push(x); return x + w; }, M);
  const derecha = (i) => i >= 3;
  const cabecera = () => {
    espacio(7);
    doc.setFillColor(30, 34, 41); doc.rect(M, y, ANCHO, 6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(255, 255, 255);
    cols.forEach(([t, w], i) => doc.text(t, derecha(i) ? xs[i] + w - 1.5 : xs[i] + 1.5, y + 4, derecha(i) ? { align: 'right' } : {}));
    y += 6;
  };
  const fila = (vals, { negrita = false, fondo = null } = {}) => {
    doc.setFont('helvetica', negrita ? 'bold' : 'normal'); doc.setFontSize(7.5);
    const nom = doc.splitTextToSize(String(vals[1] || ''), cols[1][1] - 3);
    const h = Math.max(5, nom.length * 3.4 + 1.6);
    if (y + h > BOTTOM) { nuevaPagina(); cabecera(); }
    if (fondo) { doc.setFillColor(...fondo); doc.rect(M, y, ANCHO, h, 'F'); }
    doc.setTextColor(25, 30, 36);
    vals.forEach((v, i) => {
      if (i === 1) doc.text(nom, xs[1] + 1.5, y + 3.5);
      else if (v !== '' && v != null) doc.text(String(v), derecha(i) ? xs[i] + cols[i][1] - 1.5 : xs[i] + 1.5, y + 3.5, derecha(i) ? { align: 'right' } : {});
    });
    doc.setDrawColor(236, 239, 244); doc.setLineWidth(0.2); doc.line(M, y + h, W - M, y + h);
    y += h;
  };
  cabecera();
  const per = d.breakdown.perItem, total = d.breakdown.total || 0;
  const grupos = new Map();
  per.forEach(e => { const k = e.item.task_rubro_snapshot || 'Sin rubro'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(e); });
  let r = 0;
  grupos.forEach((entries, rubro) => {
    r++;
    const sub = entries.reduce((s, e) => s + e.total, 0);
    const v = [String(r), rubro.toUpperCase(), '', '', '', money(sub)];
    if (p.incidencia) v.push(total ? (sub / total * 100).toFixed(1).replace('.', ',') + ' %' : '');
    fila(v, { negrita: true, fondo: [241, 243, 247] });
    entries.forEach((e, j) => {
      const it = e.item, pu = it.quantity > 0 ? e.total / it.quantity : 0;
      const v2 = [`${r}.${j + 1}`, it.task_nombre_snapshot, it.task_unidad_snapshot || '', qty(it.quantity), money(pu), money(e.total)];
      if (p.incidencia) v2.push('');
      fila(v2);
    });
  });
  const vt = ['', 'TOTAL DEL PRESUPUESTO', '', '', '', money(total)]; if (p.incidencia) vt.push('100 %');
  fila(vt, { negrita: true, fondo: [255, 248, 231] });
  y += 2;
  const k = Number(meta.kFactor) || 0;
  parrafo(k && k !== 1
    ? `Los precios incluyen materiales, mano de obra, equipos, gastos generales, beneficio e impuestos (coeficiente de pase ${k.toFixed(3).replace('.', ',')}).`
    : 'Los precios corresponden a costo directo (materiales, mano de obra y equipos).', 7.5, [94, 105, 119]);
  y += 3;

  // ---- 3. Plan por etapas
  if (p.plan && d.plan.acts.length >= 2) {
    const P = d.plan;
    titulo('Plan de obra por etapas');
    parrafo(`Plazo estimado: ${P.fin} días hábiles (unas ${P.semanas} semanas), del ${P.inicio.toLocaleDateString('es-AR')} al ${P.finFecha.toLocaleDateString('es-AR')}.`, 8.5, [25, 30, 36]);
    y += 1;
    const xn = M, wn = 58, xb = M + wn + 2, wb = ANCHO - wn - 2 - 14;
    // escala de semanas
    espacio(6);
    doc.setFontSize(6.5); doc.setTextColor(150, 156, 165);
    const paso = P.semanas <= 12 ? 1 : P.semanas <= 24 ? 2 : 4;
    for (let s = 0; s < P.semanas; s += paso) doc.text('S' + (s + 1), xb + (s * 5 / P.fin) * wb, y + 3);
    y += 4.5;
    P.acts.forEach(a => {
      espacio(6);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(25, 30, 36);
      doc.text(doc.splitTextToSize(a.n, wn)[0], xn, y + 3.6);
      doc.setFillColor(241, 243, 247); doc.rect(xb, y + 1, wb, 3.6, 'F');
      if (a.crit) doc.setFillColor(220, 38, 38); else doc.setFillColor(59, 130, 246);
      doc.rect(xb + (a.es / P.fin) * wb, y + 1, Math.max(0.8, (a.d / P.fin) * wb), 3.6, 'F');
      doc.setTextColor(94, 105, 119); doc.text(`${a.d} d`, W - M, y + 3.6, { align: 'right' });
      y += 5.6;
    });
    parrafo('En rojo, las etapas que si se demoran atrasan la obra. Plazos orientativos, calculados con los rendimientos de mano de obra.', 7, [94, 105, 119]);
    y += 3;
  }

  // ---- 4. Dibujos de Armá tu casa
  if (d.casa && (p.planta || p.fachada || p.vista3d)) {
    let dib = null;
    try { const C = await import('./casa.js'); dib = C.dibujosDe(d.casa); } catch (e) { dib = null; }
    if (dib) {
      const imgs = [];
      if (p.planta) { const i = (await svgAPng(dib.planta)) || (await htmlAPng(dib.planta)); if (i) imgs.push(['Planta en el lote (esquema orientativo)', i, 'PNG']); }
      if (p.fachada) { const i = (await svgAPng(dib.fachada)) || (await htmlAPng(dib.fachada)); if (i) imgs.push(['Fachada principal (esquema orientativo)', i, 'PNG']); }
      if (p.vista3d) { const i = await foto3d(dib.geo); if (i) imgs.push(['Vista 3D (orientativa)', i, 'JPEG']); }
      if (imgs.length) {
        nuevaPagina();
        titulo('La casa');
        imgs.forEach(([t, i, fmt]) => {
          const w = ANCHO, h = Math.min(110, w * i.h / i.w), ww = h * i.w / i.h;
          espacio(h + 8);
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(63, 71, 82); doc.text(t, M, y + 3); y += 5;
          doc.addImage(i.data, fmt, M + (ANCHO - ww) / 2, y, ww, h); y += h + 5;
        });
        parrafo('Dibujos esquemáticos: no son planos de obra.', 7, [94, 105, 119]);
      }
    }
  }

  // ---- 5. Anexo: análisis de precios
  if (p.apus) {
    nuevaPagina();
    titulo('Anexo: análisis de precios por tarea');
    let n = 0;
    grupos.forEach((entries) => {
      n++;
      entries.forEach((e, j) => {
        const it = e.item, q = Number(it.quantity) || 0;
        const lineas = [...(e.lineas || []), ...(e.herramientas && e.herramientas.costo ? [e.herramientas] : [])];
        espacio(12 + Math.min(lineas.length, 4) * 4.4);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(25, 30, 36);
        doc.text(doc.splitTextToSize(`${n}.${j + 1}  ${it.task_nombre_snapshot}  (por ${it.task_unidad_snapshot || 'unidad'})`, ANCHO), M, y + 3.5); y += 6;
        const grupo = { material: 'Materiales', mano_obra: 'Mano de obra', equipo: 'Equipos y herramientas' };
        ['material', 'mano_obra', 'equipo'].forEach(tipo => {
          const ls = lineas.filter(l => (l.tipo || 'equipo') === tipo);
          if (!ls.length) return;
          espacio(5);
          doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(94, 105, 119); doc.text(grupo[tipo].toUpperCase(), M + 2, y + 3); y += 4;
          ls.forEach(l => {
            espacio(4.4);
            const porU = q > 0 ? (l.costo || 0) / q : 0, rend = q > 0 ? (l.cantidadNecesaria || 0) / q : (l.rendimiento || 0);
            doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3); doc.setTextColor(25, 30, 36);
            doc.text(doc.splitTextToSize(String(l.descripcion_snapshot || l.denomination_snapshot || ''), 82)[0], M + 2, y + 3);
            doc.text(`${qty(rend)} ${l.unidad_snapshot || ''}`, M + 112, y + 3, { align: 'right' });
            doc.text(money(l.unitPriceConK || 0), M + 145, y + 3, { align: 'right' });
            doc.text(money(porU), W - M, y + 3, { align: 'right' });
            y += 4.4;
          });
        });
        espacio(6);
        doc.setDrawColor(226, 230, 236); doc.line(M + 100, y + 0.5, W - M, y + 0.5);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.8);
        doc.text(`Precio unitario: ${money(q > 0 ? e.total / q : 0)} por ${it.task_unidad_snapshot || 'unidad'}`, W - M, y + 4.4, { align: 'right' });
        y += 9;
      });
    });
    parrafo('Columnas: rendimiento por unidad de tarea · precio unitario del insumo · costo por unidad de tarea.', 7, [94, 105, 119]);
  }

  // ---- 6. Notas y firma
  espacio(40);
  y += 4;
  if (p.notas) { titulo('Notas'); parrafo(p.notas); y += 4; }
  espacio(26);
  const xf = W - M - 70;
  y += 12;
  doc.setDrawColor(63, 71, 82); doc.setLineWidth(0.3); doc.line(xf, y, W - M, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(25, 30, 36);
  doc.text(p.firmaNombre || '', xf + 35, y + 5, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(94, 105, 119);
  if (p.firmaTitulo) doc.text(p.firmaTitulo, xf + 35, y + 9.5, { align: 'center' });
  if (p.firmaMatricula) doc.text('Matrícula ' + p.firmaMatricula, xf + 35, y + 13.5, { align: 'center' });

  // encabezado y pie en todas las páginas
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); encabezado(); pie(i, n); }
  const nombre = (meta.obraNombre || meta.name || 'presupuesto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'presupuesto';
  doc.save(`Presupuesto-${nombre}.pdf`);
  ST.logEvent?.('export', 'pdf comitente');
}

function medirImagen(src) {
  return new Promise((resolve) => { const i = new Image(); i.onload = () => resolve({ w: i.width, h: i.height }); i.onerror = () => resolve(null); i.src = src; });
}
// El logo de NEXOBRA (las dos flechas) en gris, del alto pedido
function logoNexobra(doc, x, y, alto) {
  const k = alto / 416;
  const poly = (pts, gris) => {
    const P = pts.map(([a, b]) => [x + a * k, y + b * k]);
    doc.setFillColor(gris, gris, gris);
    const seg = P.slice(1).map((p, i) => [p[0] - P[i][0], p[1] - P[i][1]]);
    doc.lines(seg, P[0][0], P[0][1], [1, 1], 'F', true);
  };
  poly([[32, 6], [449, 208], [32, 409], [32, 342], [309, 208], [32, 74]], 175);
  poly([[433, 7], [16, 208], [433, 409], [433, 342], [155, 208], [433, 74]], 120);
}
