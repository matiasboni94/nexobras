// =========================================================
// aportes.js — (01/12) "Aportá un precio": precios informados por la comunidad
// =========================================================
// Migración 055 + Worker /api/leer-ticket.
//  · abrirAportar(): diálogo para contar un precio que viste. Hay dos caminos:
//    a mano, o con una foto del ticket, presupuesto o góndola. La IA lee la
//    foto y propone los renglones; la persona confirma cada uno (material y
//    precio) antes de publicar. La foto va a un bucket privado.
//  · pintarEnMaterial(): "Informado por la comunidad" en la ficha del material,
//    con "Ya no está así".
//  · pintarEnPerfil(): tarjeta "Tus aportes" en Mi perfil.
//  · pintarEnProveedor(): en Mi Proveedor, lo que informaron de tu local, con
//    "Era una oferta" / "Ya cambió".
// La base decide qué se publica (rango de la zona, reputación, tope por día).
// =========================================================
import * as ST from './state.js';
import * as Pricing from './pricing.js';
import * as Ver from './verificacion.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const DATA = () => (window.NEXOBRA_DATA || []);
const material = (id) => DATA().find(m => m.id === id) || null;
const PAGO = { contado: 'Contado / efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta', otro: 'Otro' };
const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const haceDias = (iso) => {
  const d = Math.round((new Date(hoyISO()) - new Date(iso)) / 86400000);
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
};
const fechaCorta = (iso) => iso ? new Date(iso + (iso.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) : '';

// ---------------------------------------------------------------------------
// Buscar materiales a partir de un renglón de ticket ("CEM PORT LOMA 50K")
// ---------------------------------------------------------------------------
const ABREV = {
  cem: 'cemento', ceme: 'cemento', port: 'portland', ptland: 'portland', lad: 'ladrillo', ladr: 'ladrillo', ladrill: 'ladrillo',
  hie: 'hierro', hier: 'hierro', hierr: 'hierro', fe: 'hierro', are: 'arena', aren: 'arena', pied: 'piedra', ceram: 'ceramico',
  ceramica: 'ceramico', porcel: 'porcelanato', plac: 'placa', yeso: 'yeso', durlock: 'placa yeso', alamb: 'alambre', clav: 'clavo',
  mem: 'membrana', membr: 'membrana', imperm: 'impermeabilizante', hidrof: 'hidrofugo', vig: 'vigueta', pegam: 'adhesivo',
  adh: 'adhesivo', cano: 'caño', canio: 'caño', tub: 'caño', cab: 'cable', chap: 'chapa', torn: 'tornillo', tab: 'tabla',
};
function tokensDe(texto) {
  return ST.normalizeText(String(texto || '').replace(/(\d)\s*(k|kg|kgs|kilos?)\b/gi, '$1kg').replace(/[x×*]/g, ' '))
    .split(/[^a-z0-9ñ]+/).filter(t => t.length >= 2 || /^\d+$/.test(t))
    .map(t => ABREV[t] || t).join(' ').split(' ').filter(Boolean);
}
export function buscarMateriales(texto, limite = 6) {
  const toks = tokensDe(texto);
  if (!toks.length) return [];
  const res = [];
  for (const m of DATA()) {
    const nom = ST.normalizeText(m.denominacion || '').replace(/(\d)\s*kg/g, '$1kg');
    const hay = nom + ' ' + ST.normalizeText([m.rubro, m.categoria, ...(m.tags || [])].join(' '));
    let p = 0, n = 0;
    toks.forEach((t, i) => {
      const s = ST.singularize ? ST.singularize(t) : t;
      if (nom.startsWith(t) || nom.startsWith(s)) { p += i === 0 ? 5 : 3; n++; }
      else if (nom.includes(' ' + t) || nom.includes(' ' + s)) { p += 3; n++; }
      else if (hay.includes(t) || hay.includes(s)) { p += 1.5; n++; }
    });
    if (n) res.push({ m, p: p + n / toks.length * 2 });
  }
  return res.sort((a, b) => b.p - a.p).slice(0, limite).map(x => x.m);
}

// ---------------------------------------------------------------------------
// Comercios (sucursales activas)
// ---------------------------------------------------------------------------
let comercios = null;
async function cargarComercios() {
  if (comercios) return comercios;
  const { data, error } = await ST.supabaseClient
    .from('provider_branches')
    .select('id, name, locality, slug, providers!inner(business_name, active)')
    .eq('active', true)
    .limit(500);
  comercios = error ? [] : (data || []).filter(b => b.providers?.active !== false).map(b => ({
    id: b.id, nombre: b.providers?.business_name || b.name, sucursal: b.name, localidad: b.locality || '', slug: b.slug
  }));
  return comercios;
}
function buscarComercio(texto) {
  const toks = ST.normalizeText(texto).split(' ').filter(t => t.length >= 2);
  if (!toks.length || !comercios) return [];
  return comercios.map(c => {
    const h = ST.normalizeText(`${c.nombre} ${c.sucursal} ${c.localidad}`);
    return { c, n: toks.filter(t => h.includes(t)).length };
  }).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 6).map(x => x.c);
}

// ---------------------------------------------------------------------------
// Diálogo "Aportá un precio"
// ---------------------------------------------------------------------------
let S = null; // estado del diálogo
let idRenglon = 0;
const nuevoRenglon = (o = {}) => ({ key: ++idRenglon, material_id: null, precio: '', renglon: null, leido: false, sugerencias: [], buscar: '', ...o });

export async function abrirAportar({ materialId = null, branchId = null } = {}) {
  if (!ST.authState.user) {
    ST.showToast('Iniciá sesión para aportar precios.');
    import('./auth.js').then(m => m.openAuthModal()).catch(() => {});
    return;
  }
  if (!(await Ver.exigirVerificado('aportar precios'))) return;
  await cargarComercios();
  S = {
    paso: 'form', comercio: null, otro: false, otroNombre: '', otroLocalidad: 'Oberá', buscarComercio: '',
    fecha: hoyISO(), pago: 'contado', foto: null, fotoUrl: null, leyendo: false, enviando: false, resultado: null, aviso: null,
    renglones: [nuevoRenglon({ material_id: materialId })],
  };
  if (branchId) S.comercio = comercios.find(c => c.id === branchId) || null;
  let d = document.getElementById('aporte-dialog');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'aporte-dialog';
    d.className = 'aporte-dialog';
    d.setAttribute('aria-labelledby', 'aporte-titulo');
    document.body.appendChild(d);
    d.addEventListener('click', onClick);
    d.addEventListener('input', onInput);
    d.addEventListener('change', onChange);
    d.addEventListener('close', () => { if (S?.fotoUrl) URL.revokeObjectURL(S.fotoUrl); S = null; });
  }
  render();
  if (!d.open) d.showModal();
  d.querySelector(S.comercio ? '#aporte-foto-btn' : '#aporte-comercio-buscar')?.focus();
  ST.logEvent?.('aporte_abrir', materialId || '');
}

function render() {
  const d = document.getElementById('aporte-dialog');
  if (!d || !S) return;
  if (S.paso === 'listo') { d.innerHTML = htmlResultado(); return; }
  const foco = document.activeElement && d.contains(document.activeElement) ? document.activeElement.id : null;
  const caret = foco ? document.activeElement.selectionStart : null;
  d.innerHTML = `
    <div class="aporte-cab">
      <h2 id="aporte-titulo">Aportá un precio</h2>
      <button type="button" class="aporte-x" data-ap="cerrar" aria-label="Cerrar">×</button>
    </div>
    <p class="aporte-intro">Contanos un precio que viste en un corralón o comercio. Con una foto del ticket, presupuesto o góndola lo cargamos más rápido.</p>
    ${S.aviso ? `<p class="aporte-aviso" role="status">${esc(S.aviso)}</p>` : ''}
    <fieldset class="aporte-bloque"><legend>1. ¿Dónde lo viste?</legend>${htmlComercio()}</fieldset>
    <fieldset class="aporte-bloque"><legend>2. Foto <span class="aporte-opc">(opcional)</span></legend>${htmlFoto()}</fieldset>
    <fieldset class="aporte-bloque"><legend>3. Precios</legend>
      ${S.renglones.map(htmlRenglon).join('')}
      <button type="button" class="casa-link" data-ap="mas">+ Agregar otro material</button>
    </fieldset>
    <fieldset class="aporte-bloque aporte-fila"><legend>4. Cuándo y cómo</legend>
      <label for="aporte-fecha">Fecha<input type="date" id="aporte-fecha" value="${esc(S.fecha)}" max="${hoyISO()}" min="${(() => { const x = new Date(); x.setDate(x.getDate() - 60); return x.toISOString().slice(0, 10); })()}"></label>
      <label for="aporte-pago">Forma de pago<select id="aporte-pago">${Object.entries(PAGO).map(([k, t]) => `<option value="${k}"${S.pago === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    </fieldset>
    <p class="aporte-nota">Se publica con tu aporte, sin tu nombre. Si el precio se sale mucho de lo normal en la zona, lo revisamos antes. La foto no se muestra nunca en público.</p>
    <div class="aporte-botones">
      <button type="button" class="casa-link" data-ap="cerrar">Cancelar</button>
      <button type="button" class="btn-computo" data-ap="enviar"${S.enviando ? ' disabled' : ''}>${S.enviando ? 'Publicando…' : 'Publicar precios'}</button>
    </div>`;
  if (foco) {
    const el = document.getElementById(foco);
    if (el) { el.focus({ preventScroll: true }); try { if (caret != null && el.setSelectionRange) el.setSelectionRange(caret, caret); } catch (e) { /* type=number */ } }
  }
}

function htmlComercio() {
  if (S.comercio) {
    return `<div class="aporte-elegido"><span><b>${esc(S.comercio.nombre)}</b>${S.comercio.sucursal && S.comercio.sucursal !== S.comercio.nombre ? ' · ' + esc(S.comercio.sucursal) : ''}${S.comercio.localidad ? ' · ' + esc(S.comercio.localidad) : ''}</span>
      <button type="button" class="casa-link" data-ap="comercio-cambiar">Cambiar</button></div>`;
  }
  if (S.otro) {
    return `<div class="aporte-fila">
      <label for="aporte-otro-nombre">Nombre del comercio<input id="aporte-otro-nombre" maxlength="120" value="${esc(S.otroNombre)}" placeholder="Ej: Corralón El Progreso"></label>
      <label for="aporte-otro-loc">Localidad<input id="aporte-otro-loc" maxlength="80" value="${esc(S.otroLocalidad)}"></label></div>
      <button type="button" class="casa-link" data-ap="comercio-lista">Buscar en la lista</button>`;
  }
  const res = S.buscarComercio.trim().length >= 2 ? buscarComercio(S.buscarComercio) : [];
  return `<label for="aporte-comercio-buscar" class="aporte-label">Comercio</label>
    <input id="aporte-comercio-buscar" type="search" autocomplete="off" value="${esc(S.buscarComercio)}" placeholder="Escribí el nombre del corralón">
    ${res.length ? `<ul class="aporte-opciones">${res.map(c => `<li><button type="button" data-ap="comercio" data-id="${esc(c.id)}"><b>${esc(c.nombre)}</b>${c.localidad ? ' · ' + esc(c.localidad) : ''}</button></li>`).join('')}</ul>` : ''}
    <button type="button" class="casa-link" data-ap="comercio-otro">No está en la lista</button>`;
}

function htmlFoto() {
  if (S.fotoUrl) {
    return `<div class="aporte-foto"><img src="${S.fotoUrl}" alt="Foto que vas a aportar">
      <div>
        <button type="button" class="btn-computo" data-ap="leer"${S.leyendo ? ' disabled' : ''}>${S.leyendo ? 'Leyendo la foto…' : 'Leer los precios de la foto'}</button>
        <button type="button" class="casa-link" data-ap="foto-quitar">Quitar foto</button>
        <p class="aporte-nota">La IA propone los renglones y vos confirmás cada uno. Puede equivocarse: revisá material y precio.</p>
      </div></div>`;
  }
  return `<button type="button" class="aporte-foto-btn" id="aporte-foto-btn" data-ap="foto-elegir"><span aria-hidden="true">📷</span> Sacar o elegir una foto</button>
    <input type="file" id="aporte-foto-input" accept="image/*" hidden>`;
}

function htmlRenglon(r, i) {
  const m = r.material_id ? material(r.material_id) : null;
  const unidad = m?.unidadVenta || 'unidad';
  const ref = m ? Pricing.getReferencePrice(m, 'venta')?.currentPrice : NaN;
  let matHtml;
  if (m) {
    matHtml = `<div class="aporte-elegido"><span><b>${esc(m.denominacion)}</b> <small>${esc(m.id)}</small></span>
      <button type="button" class="casa-link" data-ap="mat-cambiar" data-k="${r.key}">Cambiar</button></div>`;
  } else {
    const res = r.buscar.trim().length >= 2 ? buscarMateriales(r.buscar) : r.sugerencias;
    matHtml = `<input id="aporte-mat-${r.key}" type="search" autocomplete="off" data-k="${r.key}" data-campo="buscar" value="${esc(r.buscar)}" placeholder="Buscá el material (ej: cemento portland)" aria-label="Material del renglón ${i + 1}">
      ${res.length ? `<ul class="aporte-opciones">${res.map(x => `<li><button type="button" data-ap="mat" data-k="${r.key}" data-id="${esc(x.id)}">${esc(x.denominacion)} <small>· ${esc(x.unidadVenta || '')}</small></button></li>`).join('')}</ul>` : ''}`;
  }
  const fuera = esFuera(r);
  return `<div class="aporte-renglon">
    ${r.renglon ? `<p class="aporte-leido">Leído en la foto: <b>${esc(r.renglon)}</b></p>` : ''}
    ${matHtml}
    <div class="aporte-fila">
      <label for="aporte-precio-${r.key}">Precio por ${esc(unidad.toLowerCase())}<input id="aporte-precio-${r.key}" type="number" inputmode="decimal" min="0" step="0.01" data-k="${r.key}" data-campo="precio" value="${esc(r.precio)}" placeholder="$"></label>
      ${S.renglones.length > 1 ? `<button type="button" class="casa-link aporte-quitar" data-ap="quitar" data-k="${r.key}">Quitar</button>` : ''}
    </div>
    ${m && Number.isFinite(ref) && ref > 0 ? `<p class="aporte-ref${fuera ? ' fuera' : ''}" id="aporte-ref-${r.key}">${textoRef(ref, unidad, fuera)}</p>` : ''}
  </div>`;
}

function refDe(r) {
  const m = r.material_id ? material(r.material_id) : null;
  const ref = m ? Pricing.getReferencePrice(m, 'venta')?.currentPrice : NaN;
  return { m, ref, unidad: (m?.unidadVenta || 'unidad').toLowerCase() };
}
function esFuera(r) {
  const { m, ref } = refDe(r);
  const precio = Number(String(r.precio).replace(',', '.'));
  return !!(m && Number.isFinite(ref) && ref > 0 && precio > 0 && (precio < ref * 0.6 || precio > ref * 1.6));
}
function textoRef(ref, unidad, fuera) {
  const u = esc(String(unidad).toLowerCase());
  return `Referencia NEXOBRA: ${ST.formatMoney(ref)} por ${u}${fuera ? `. Fijate que sea por ${u} y no por otra cantidad.` : ''}`;
}

function htmlResultado() {
  const r = S.resultado || {};
  const det = (r.detalle || []);
  const nombre = (id) => esc(material(id)?.denominacion || id);
  const pend = det.filter(x => x.estado === 'pendiente');
  return `<div class="aporte-cab"><h2 id="aporte-titulo">¡Gracias por aportar!</h2>
      <button type="button" class="aporte-x" data-ap="cerrar" aria-label="Cerrar">×</button></div>
    ${r.publicados ? `<p class="aporte-ok">✔ ${r.publicados === 1 ? 'Se publicó 1 precio' : `Se publicaron ${r.publicados} precios`}. Ya los ve toda la comunidad.</p>` : ''}
    ${pend.length ? `<p>${pend.length === 1 ? '1 precio queda' : pend.length + ' precios quedan'} en revisión antes de publicarse:</p>
      <ul class="aporte-lista">${pend.map(x => `<li>${nombre(x.material_id)}: <span class="aporte-muted">${esc(x.motivo || 'revisión')}</span></li>`).join('')}</ul>` : ''}
    ${r.repetidos ? `<p class="aporte-muted">${r.repetidos} ya lo habías informado para ese comercio y esa fecha.</p>` : ''}
    ${r.premios ? '<p class="aporte-premio">🎁 ¡Sumaste 30 días de plan Pro por tus aportes!</p>' : ''}
    <div class="aporte-botones">
      <button type="button" class="casa-link" data-ap="otro-mas">Aportar otro</button>
      <button type="button" class="btn-computo" data-ap="cerrar">Listo</button>
    </div>`;
}

function renglon(key) { return S?.renglones.find(r => r.key === Number(key)); }

function onInput(e) {
  if (!S) return;
  const t = e.target;
  if (t.id === 'aporte-comercio-buscar') { S.buscarComercio = t.value; render(); return; }
  if (t.id === 'aporte-otro-nombre') { S.otroNombre = t.value; return; }
  if (t.id === 'aporte-otro-loc') { S.otroLocalidad = t.value; return; }
  const r = renglon(t.dataset.k);
  if (!r) return;
  if (t.dataset.campo === 'buscar') { r.buscar = t.value; render(); }
  if (t.dataset.campo === 'precio') {
    // Sin volver a dibujar (si no, el clic en "Publicar" se pierde al salir del campo): solo el aviso de referencia
    r.precio = t.value;
    const el = document.getElementById(`aporte-ref-${r.key}`);
    if (el) { const { ref, unidad } = refDe(r); const f = esFuera(r); el.classList.toggle('fuera', f); el.innerHTML = textoRef(ref, unidad, f); }
  }
}

async function onChange(e) {
  if (!S) return;
  const t = e.target;
  if (t.id === 'aporte-fecha') S.fecha = t.value;
  else if (t.id === 'aporte-pago') S.pago = t.value;
  else if (t.id === 'aporte-foto-input' && t.files?.[0]) {
    try {
      S.foto = await achicarFoto(t.files[0]);
      if (S.fotoUrl) URL.revokeObjectURL(S.fotoUrl);
      S.fotoUrl = URL.createObjectURL(S.foto);
      S.aviso = null;
    } catch (err) { S.aviso = 'No pudimos abrir esa imagen. Probá con otra.'; }
    render();
  }
}

async function onClick(e) {
  const d = document.getElementById('aporte-dialog');
  if (e.target === d) { d.close(); return; }
  const b = e.target.closest('[data-ap]');
  if (!b || !S) return;
  const a = b.dataset.ap;
  const r = renglon(b.dataset.k);
  switch (a) {
    case 'cerrar': d.close(); return;
    case 'comercio': S.comercio = comercios.find(c => c.id === b.dataset.id) || null; S.buscarComercio = ''; break;
    case 'comercio-cambiar': S.comercio = null; break;
    case 'comercio-otro': S.otro = true; S.comercio = null; break;
    case 'comercio-lista': S.otro = false; break;
    case 'foto-quitar': if (S.fotoUrl) URL.revokeObjectURL(S.fotoUrl); S.foto = null; S.fotoUrl = null; break;
    case 'leer': await leerFoto(); return;
    case 'foto-elegir': document.getElementById('aporte-foto-input')?.click(); return;
    case 'mas': S.renglones.push(nuevoRenglon()); render(); document.getElementById(`aporte-mat-${S.renglones[S.renglones.length - 1].key}`)?.focus(); return;
    case 'quitar': S.renglones = S.renglones.filter(x => x !== r); break;
    case 'mat': if (r) { r.material_id = b.dataset.id; r.buscar = ''; } render(); document.getElementById(`aporte-precio-${r?.key}`)?.focus(); return;
    case 'mat-cambiar': if (r) { r.material_id = null; r.buscar = ''; } break;
    case 'enviar': await enviar(); return;
    case 'otro-mas': { const c = S.comercio; await abrirAportar({ branchId: c?.id || null }); return; }
    default: return;
  }
  render();
}

// Achica la foto a JPEG (lado mayor 1600 px, < 1,4 MB) — bucket y Worker tienen límite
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
  if (!blob) throw new Error('foto');
  return blob;
}
const aBase64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });

async function leerFoto() {
  if (!S?.foto) return;
  S.leyendo = true; S.aviso = null; render();
  try {
    const { data: ses } = await ST.supabaseClient.auth.getSession();
    const token = ses?.session?.access_token;
    const resp = await fetch('/api/leer-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ imagen: await aBase64(S.foto) })
    });
    const j = await resp.json().catch(() => ({}));
    if (!S) return;
    if (!resp.ok) {
      if (j.verificar) { S.leyendo = false; document.getElementById('aporte-dialog')?.close(); Ver.avisarVerificar('leer fotos de tickets'); return; }
      S.aviso = j.error || 'No pudimos leer la foto. Cargá los precios a mano.';
    } else aplicarLectura(j);
  } catch (err) {
    if (S) S.aviso = 'No pudimos leer la foto (sin conexión). Cargá los precios a mano.';
  }
  if (S) { S.leyendo = false; render(); }
}

function aplicarLectura(j) {
  const items = j.items || [];
  if (!items.length) { S.aviso = 'No encontramos precios en la foto. Probá con una más nítida o cargalos a mano.'; return; }
  // Comercio: si todavía no eligió, se intenta reconocer por el nombre
  if (!S.comercio && !S.otro && j.comercio) {
    const c = buscarComercio(j.comercio)[0];
    if (c) S.comercio = c; else { S.otro = true; S.otroNombre = j.comercio; }
  }
  if (j.fecha && j.fecha <= hoyISO()) { const lim = new Date(); lim.setDate(lim.getDate() - 60); if (j.fecha >= lim.toISOString().slice(0, 10)) S.fecha = j.fecha; }
  const vacios = S.renglones.filter(r => !r.precio); // los que no tienen precio se reemplazan por lo leído
  S.renglones = S.renglones.filter(r => !vacios.includes(r));
  for (const it of items) {
    const sug = buscarMateriales(it.texto, 5);
    S.renglones.push(nuevoRenglon({
      renglon: `${it.texto}${it.cantidad && it.cantidad !== 1 ? ` · ${it.cantidad} u.` : ''}`, leido: true,
      sugerencias: sug, material_id: null, precio: it.precio_unitario ? String(it.precio_unitario) : ''
    }));
  }
  S.aviso = `Leímos ${items.length} ${items.length === 1 ? 'renglón' : 'renglones'}. Elegí el material de cada uno y revisá el precio.${j.quedan != null ? ` (Te quedan ${j.quedan} lecturas hoy.)` : ''}`;
}

async function enviar() {
  const listos = S.renglones.filter(r => r.material_id && Number(String(r.precio).replace(',', '.')) > 0);
  const incompletos = S.renglones.filter(r => (r.material_id || r.precio) && !listos.includes(r));
  if (!S.comercio && !(S.otro && S.otroNombre.trim().length >= 3)) { S.aviso = 'Decinos en qué comercio viste el precio.'; render(); return; }
  if (!listos.length) { S.aviso = 'Elegí al menos un material y su precio.'; render(); return; }
  if (incompletos.length) { S.aviso = 'Hay renglones sin material o sin precio. Completalos o quitalos.'; render(); return; }
  S.enviando = true; S.aviso = null; render();
  let fotoPath = null;
  if (S.foto) {
    const uid = ST.authState.user.id;
    fotoPath = `${uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error: upErr } = await ST.supabaseClient.storage.from('aportes').upload(fotoPath, S.foto, { contentType: 'image/jpeg', upsert: false });
    if (upErr) fotoPath = null; // sin foto igual se puede aportar
  }
  const items = listos.map(r => {
    const m = material(r.material_id);
    const ref = m ? Pricing.getReferencePrice(m, 'venta')?.currentPrice : null;
    return { material_id: r.material_id, precio: Number(String(r.precio).replace(',', '.')), renglon: r.renglon, leido: r.leido, ref: Number.isFinite(ref) && ref > 0 ? Math.round(ref * 100) / 100 : null };
  });
  const { data, error } = await ST.supabaseClient.rpc('aportar_precios', {
    p_branch: S.comercio?.id || null, p_comercio: S.comercio ? null : S.otroNombre.trim(), p_localidad: S.comercio ? null : S.otroLocalidad.trim(),
    p_fecha: S.fecha, p_forma_pago: S.pago, p_foto_path: fotoPath, p_items: items
  });
  if (!S) return;
  S.enviando = false;
  if (error) {
    if (fotoPath) ST.supabaseClient.storage.from('aportes').remove([fotoPath]).catch(() => {});
    if (Ver.manejarError(error)) { document.getElementById('aporte-dialog')?.close(); return; }
    S.aviso = /aportar_precios|function|schema cache/i.test(error.message || '') ? 'Esta función todavía no está activada (falta la migración 055).' : (error.message || 'No se pudo publicar.');
    render(); return;
  }
  ST.logEvent?.('aporte_publicado', String(items.length));
  S.resultado = data; S.paso = 'listo'; render();
  const abierto = document.getElementById('material-comunidad');
  if (abierto?.dataset.material) pintarEnMaterial(abierto.dataset.material);
  if (document.getElementById('aportes-root')) pintarEnPerfil();
}

// ---------------------------------------------------------------------------
// (08/12, X01) En la Calculadora ("Elegir proveedor"): debajo de las ofertas de los
// comercios, lo que vieron los vecinos. Es informativo: no se puede "elegir" porque
// no es una oferta del comercio. Mismo RPC que la ficha (aportes_de_material).
// ---------------------------------------------------------------------------
export async function pintarVecinosEn(el, materialId) {
  if (!el || !ST.supabaseClient || !materialId) return;
  el.querySelector('.vecinos-bloque')?.remove();
  el.dataset.vecinosDe = materialId;
  const { data, error } = await ST.supabaseClient.rpc('aportes_de_material', { p_material: materialId });
  if (error || !data?.length || el.dataset.vecinosDe !== materialId) return;
  const m = material(materialId);
  const unidad = esc((m?.unidadVenta || '').toLowerCase());
  const lista = [...data].sort((a, b) => Number(a.precio) - Number(b.precio)).slice(0, 5);
  const div = document.createElement('div');
  div.className = 'vecinos-bloque';
  div.innerHTML = `<h5 class="vecinos-titulo">Visto por vecinos <small>${data.length} ${data.length === 1 ? 'precio' : 'precios'} de los últimos días</small></h5>
    <ul class="vecinos-lista">${lista.map(a => `<li><span>${esc(a.comercio)}${a.localidad ? ` · ${esc(a.localidad)}` : ''} · ${esc(haceDias(a.fecha))}</span><b>${ST.formatMoney(Number(a.precio))}${unidad ? `<small> / ${unidad}</small>` : ''}</b></li>`).join('')}</ul>
    <p class="vecinos-nota">Lo que pagó la gente en esos comercios. Sirve para comparar: confirmá el precio antes de comprar.</p>`;
  el.appendChild(div);
}

// ---------------------------------------------------------------------------
// Ficha del material: "Informado por la comunidad"
// ---------------------------------------------------------------------------
export async function pintarEnMaterial(materialId) {
  const box = document.getElementById('material-comunidad');
  if (!box || !ST.supabaseClient) return;
  box.dataset.material = materialId;
  if (!box.dataset.listo) { box.dataset.listo = '1'; box.addEventListener('click', onClickMaterial); }
  const { data, error } = await ST.supabaseClient.rpc('aportes_de_material', { p_material: materialId });
  if (box.dataset.material !== materialId) return;
  const m = material(materialId);
  const unidad = esc((m?.unidadVenta || '').toLowerCase());
  const lista = error ? [] : (data || []);
  const barato = lista.reduce((b, a) => (!b || Number(a.precio) < Number(b.precio) ? a : b), null);
  box.innerHTML = `
    <h3 class="comunidad-titulo">Informado por la comunidad</h3>
    ${barato ? `<p class="vecinos-linea"><span class="vecinos-tag">Visto por vecinos</span> <b>${ST.formatMoney(Number(barato.precio))}</b>${unidad ? ` / ${unidad}` : ''} en ${esc(barato.comercio)}, ${esc(haceDias(barato.fecha))}${lista.length > 1 ? ` <small>(lo más barato de ${lista.length} precios)</small>` : ''}</p>` : ''}
    ${lista.length ? `<ul class="comunidad-lista">${lista.map(a => `<li class="comunidad-item">
      <div class="material-offer-top"><strong class="material-offer-name">${a.branch_slug ? `<a href="/proveedor/${encodeURIComponent(a.branch_slug)}" onclick='event.preventDefault(); window.nexoBraApp.goToProviderPublicPage(${ST.escAttr(a.branch_slug)})'>${esc(a.comercio)}</a>` : esc(a.comercio)}</strong>
        <span class="material-offer-price">${ST.formatMoney(Number(a.precio))}${unidad ? `<small> / ${unidad}</small>` : ''}</span></div>
      <div class="comunidad-det">${[a.localidad, haceDias(a.fecha), PAGO[a.forma_pago] || ''].filter(Boolean).map(esc).join(' · ')}
        ${a.con_foto ? '<span class="comunidad-tag">con ticket</span>' : ''}${a.confirmado ? '<span class="comunidad-tag ok">✔ confirmado</span>' : ''}</div>
      <button type="button" class="comunidad-reportar" data-rep="${esc(a.id)}">Ya no está así</button>
    </li>`).join('')}</ul>`
    : `<p class="material-muted">${error ? 'No se pudieron cargar.' : 'Todavía nadie informó un precio para este material.'}</p>`}
    <button type="button" class="btn-action-drawer comunidad-aportar" data-aportar="1">¿Viste otro precio? Contanos</button>
    <p class="material-muted comunidad-nota">Precios que vio la gente en los comercios, con fecha. Pueden cambiar: confirmalos antes de comprar.</p>`;
}

async function onClickMaterial(e) {
  const box = document.getElementById('material-comunidad');
  if (e.target.closest('[data-aportar]')) { abrirAportar({ materialId: box?.dataset.material || null }); return; }
  const b = e.target.closest('[data-rep]');
  if (!b) return;
  if (!ST.authState.user) { ST.showToast('Iniciá sesión para avisar que un precio cambió.'); return; }
  b.disabled = true;
  const { data, error } = await ST.supabaseClient.rpc('aporte_reportar', { p_id: Number(b.dataset.rep) });
  if (error) { b.disabled = false; ST.showToast(error.message || 'No se pudo avisar.'); return; }
  b.textContent = 'Gracias por avisar';
  ST.showToast(data?.oculto ? 'Gracias. Lo sacamos hasta revisarlo.' : 'Gracias. Si alguien más lo confirma, lo sacamos.');
  if (data?.oculto && box?.dataset.material) pintarEnMaterial(box.dataset.material);
}

// ---------------------------------------------------------------------------
// Mi perfil: "Tus aportes"
// ---------------------------------------------------------------------------
export async function pintarEnPerfil() {
  const root = document.getElementById('aportes-root');
  if (!root || !ST.supabaseClient || !ST.authState.user) return;
  if (!root.dataset.listo) { root.dataset.listo = '1'; root.addEventListener('click', (e) => { if (e.target.closest('[data-aportar]')) abrirAportar(); }); }
  const { data: r, error } = await ST.supabaseClient.rpc('mis_aportes');
  if (error || !r) { root.innerHTML = ''; return; }
  const est = { publicado: 'Publicado', pendiente: 'En revisión', rechazado: 'No publicado', objetado: 'En revisión (lo objetó el comercio)' };
  const progreso = r.premio_cada > 0
    ? `<p class="trb-muted">Cada ${esc(r.premio_cada)} precios publicados ganás <b>30 días de plan Pro</b>. Te ${r.faltan === 1 ? 'falta 1' : `faltan ${esc(r.faltan)}`} para el próximo.${r.premios ? ` Ya ganaste ${esc(r.premios)}.` : ''}</p>
       <div class="aporte-barra" role="progressbar" aria-label="Avance al próximo premio" aria-valuemin="0" aria-valuemax="${esc(r.premio_cada)}" aria-valuenow="${esc(r.premio_cada - r.faltan)}"><span style="width:${Math.round((r.premio_cada - r.faltan) / r.premio_cada * 100)}%"></span></div>` : '';
  root.innerHTML = `<section class="cta-card ver-card" aria-labelledby="aportes-titulo">
    <h3 id="aportes-titulo">Tus aportes de precios</h3>
    <p><b>${esc(r.publicados)}</b> publicados${r.confirmados ? ` (${esc(r.confirmados)} confirmados por otra persona)` : ''}${r.pendientes ? ` · ${esc(r.pendientes)} en revisión` : ''}${r.rechazados ? ` · ${esc(r.rechazados)} no publicados` : ''}.</p>
    ${progreso}
    ${(r.ultimos || []).length ? `<ul class="plan-uso">${r.ultimos.slice(0, 5).map(a => `<li><span>${esc(material(a.material_id)?.denominacion || a.material_id)} · ${esc(a.comercio || '')}<br><small class="trb-muted">${ST.formatMoney(Number(a.precio))} · ${esc(fechaCorta(a.fecha))}${a.estado === 'rechazado' && a.nota_admin ? ' · ' + esc(a.nota_admin) : ''}</small></span><b>${esc(est[a.estado] || a.estado)}</b></li>`).join('')}</ul>` : ''}
    <button type="button" class="btn-computo" data-aportar="1">Aportar un precio</button>
  </section>`;
}

// ---------------------------------------------------------------------------
// Mi Proveedor: lo que informó la comunidad de tu local
// ---------------------------------------------------------------------------
export async function pintarEnProveedor() {
  const root = document.getElementById('prov-aportes-root');
  if (!root || !ST.supabaseClient) return;
  if (!root.dataset.listo) { root.dataset.listo = '1'; root.addEventListener('click', onClickProveedor); }
  const { data, error } = await ST.supabaseClient.rpc('aportes_de_mi_comercio');
  if (error) { root.innerHTML = /aportes_de_mi_comercio|function|schema cache/i.test(error.message || '') ? '' : `<p class="material-muted">${esc(error.message)}</p>`; return; }
  const lista = data || [];
  root.innerHTML = `<p class="material-muted">Precios que clientes vieron en tu local y contaron en NEXOBRA (últimos 45 días). Si uno era una oferta o ya cambió, marcalo y lo revisamos. Lo mejor: cargá tus precios vos, que siempre tienen prioridad.</p>
    ${lista.length ? `<ul class="comunidad-lista">${lista.map(a => `<li class="comunidad-item">
      <div class="material-offer-top"><strong>${esc(material(a.material_id)?.denominacion || a.material_id)}</strong><span class="material-offer-price">${ST.formatMoney(Number(a.precio))}</span></div>
      <div class="comunidad-det">${[a.sucursal, fechaCorta(a.fecha), PAGO[a.forma_pago] || ''].filter(Boolean).map(esc).join(' · ')}${a.confirmado ? '<span class="comunidad-tag ok">✔ confirmado</span>' : ''}</div>
      ${a.estado === 'objetado'
        ? `<p class="comunidad-det">En revisión: ${esc(a.nota_comercio || '')}</p>`
        : `<div class="ver-botones"><button type="button" class="casa-link" data-obj="oferta" data-id="${esc(a.id)}">Era una oferta</button><button type="button" class="casa-link" data-obj="cambio" data-id="${esc(a.id)}">Ya cambió</button><button type="button" class="casa-link" data-obj="error" data-id="${esc(a.id)}">Está mal</button></div>`}
    </li>`).join('')}</ul>` : '<p class="material-muted">Todavía nadie informó precios de tu local.</p>'}`;
}

async function onClickProveedor(e) {
  const b = e.target.closest('[data-obj]');
  if (!b) return;
  b.disabled = true;
  const { error } = await ST.supabaseClient.rpc('aporte_objetar', { p_id: Number(b.dataset.id), p_motivo: b.dataset.obj, p_nota: null });
  if (error) { b.disabled = false; ST.showToast(error.message || 'No se pudo marcar.'); return; }
  ST.showToast('Listo: lo sacamos hasta revisarlo.');
  pintarEnProveedor();
}
