// =========================================================
// sobrantes.js — (17/12) Sobrantes de obra (migración 080)
// =========================================================
// Muro libre para vender o regalar lo que sobró de una obra:
//  · se ve sin cuenta; para publicar hace falta cuenta;
//  · hasta 4 fotos (se convierten a WebP en el navegador);
//  · dura 7 días y se puede renovar; vendido o vencido no se muestra;
//  · se ve el barrio, nunca la dirección; contacto por WhatsApp;
//  · Reportar: con 3 reportes se pausa hasta que lo revise el admin.
// =========================================================
import * as ST from './state.js';
import * as Img from './imagenes.js';
import * as Modo from './modo.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const ESTADOS = { sin_usar: 'Sin usar', usado_bien: 'Usado, en buen estado', con_detalles: 'Con detalles' };
const MAX_FOTOS = 4;

let items = [];
let mios = [];
let filtro = 'todo';
let texto = '';
let editando = null;   // sobrante que se edita (o {} para uno nuevo)
let fotosNuevas = [];  // { file, url }
let fotosQuedan = [];  // paths que ya estaban

function urlFoto(path) {
  if (!path || !ST.supabaseClient) return '';
  return ST.supabaseClient.storage.from('sobrantes').getPublicUrl(path).data.publicUrl;
}
function falta080(error) {
  return /sobrantes|schema cache|does not exist/i.test(error?.message || '');
}
function haceCuanto(fecha) {
  const d = (Date.now() - new Date(fecha).getTime()) / 86400000;
  if (d < 1 / 24) return 'recién';
  if (d < 1) return `hace ${Math.max(1, Math.round(d * 24))} h`;
  return `hace ${Math.round(d)} ${Math.round(d) === 1 ? 'día' : 'días'}`;
}
function quedan(vence) {
  const d = Math.ceil((new Date(vence).getTime() - Date.now()) / 86400000);
  return d <= 0 ? 'vencido' : d === 1 ? 'vence mañana' : `vence en ${d} días`;
}
function precioHtml(s) {
  if (s.precio_tipo === 'regalo') return '<span class="sob-precio sob-regalo">Lo regalo</span>';
  if (s.precio_tipo === 'convenir') return '<span class="sob-precio">A convenir</span>';
  return `<span class="sob-precio">${ST.formatMoney(s.precio)}</span>`;
}
function waLink(s) {
  let d = String(s.whatsapp || '').replace(/\D/g, '');
  if (!d) return '';
  if (!d.startsWith('54')) d = '549' + d.replace(/^0/, '');
  const msg = `Hola, vi en NEXOBRA tu publicación "${s.titulo}". ¿Sigue disponible?`;
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
}

export async function loadSobrantesView() {
  const root = document.getElementById('sobrantes-root');
  if (!root) return;
  if (!root.dataset.listo) {
    root.dataset.listo = '1';
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    root.addEventListener('submit', onSubmit);
  }
  root.innerHTML = '<p class="sob-cargando">Cargando sobrantes…</p>';
  if (!ST.supabaseClient) { root.innerHTML = '<p>No se pudo conectar.</p>'; return; }
  const { data, error } = await ST.supabaseClient.from('sobrantes')
    .select('*').eq('situacion', 'activo').gt('vence', new Date().toISOString())
    .order('created_at', { ascending: false }).limit(200);
  if (error) {
    root.innerHTML = `<p class="sob-error">${falta080(error) ? 'Sobrantes todavía no está habilitado (falta la migración 080).' : esc(ST.friendlyError(error, 'cargar los sobrantes'))}</p>`;
    return;
  }
  items = data || [];
  mios = [];
  const uid = ST.authState.user?.id;
  if (uid) {
    const { data: m } = await ST.supabaseClient.from('sobrantes').select('*').eq('user_id', uid).order('created_at', { ascending: false });
    mios = m || [];
  }
  pintar();
}

function filtrados() {
  const t = ST.normalizeText(texto).split(' ').filter(Boolean);
  return items.filter(s => {
    if (filtro === 'regalo' && s.precio_tipo !== 'regalo') return false;
    if (filtro === 'flete' && !s.con_flete) return false;
    if (!t.length) return true;
    const h = ST.normalizeText(`${s.titulo} ${s.texto || ''} ${s.cantidad || ''} ${s.barrio || ''} ${s.localidad}`);
    return t.every(w => h.includes(w));
  });
}

function tarjeta(s, propia = false) {
  const foto = s.fotos && s.fotos[0];
  const vencido = new Date(s.vence) <= new Date();
  const estadoMio = propia ? (s.situacion === 'pausado' ? 'En revisión' : s.situacion === 'vendido' ? 'Vendido / entregado' : vencido ? 'Vencido' : 'Publicado') : '';
  return `<article class="sob-card${propia ? ' sob-card-mia' : ''}">
    <div class="sob-foto">${foto ? `<img src="${esc(urlFoto(foto))}" alt="Foto de ${esc(s.titulo)}" loading="lazy">` : '<span class="sob-sin-foto" aria-hidden="true">Sin foto</span>'}${s.fotos && s.fotos.length > 1 ? `<span class="sob-nfotos">${s.fotos.length} fotos</span>` : ''}</div>
    <div class="sob-cuerpo">
      <h3 class="sob-titulo">${esc(s.titulo)}</h3>
      <div class="sob-fila">${precioHtml(s)}${s.cantidad ? `<span class="sob-cant">${esc(s.cantidad)}</span>` : ''}</div>
      <div class="sob-chips"><span>${esc(ESTADOS[s.estado] || s.estado)}</span>${s.con_flete ? '<span>Puede llevarlo</span>' : ''}</div>
      ${s.texto ? `<p class="sob-texto">${esc(s.texto)}</p>` : ''}
      ${s.fotos && s.fotos.length > 1 ? `<div class="sob-mas-fotos">${s.fotos.slice(1).map((p, i) => `<a href="${esc(urlFoto(p))}" target="_blank" rel="noopener"><img src="${esc(urlFoto(p))}" alt="Foto ${i + 2} de ${esc(s.titulo)}" loading="lazy"></a>`).join('')}</div>` : ''}
      <p class="sob-lugar">${esc(s.barrio ? `${s.barrio} · ${s.localidad}` : s.localidad)} · ${haceCuanto(s.created_at)} · ${quedan(s.vence)}</p>
      ${propia ? `<p class="sob-estado-mio">${estadoMio}${s.situacion === 'pausado' ? ' · la revisamos y te avisamos' : ''}</p>
        <div class="sob-acc">
          ${s.situacion !== 'pausado' ? `<button type="button" class="btn-computo" data-sob="renovar" data-id="${esc(s.id)}">Renovar 7 días</button>` : ''}
          ${s.situacion === 'activo' ? `<button type="button" class="btn-action-drawer btn-copy" data-sob="vendido" data-id="${esc(s.id)}">Ya lo vendí / regalé</button>` : ''}
          ${s.situacion !== 'pausado' ? `<button type="button" class="btn-action-drawer btn-copy" data-sob="editar" data-id="${esc(s.id)}">Editar</button>` : ''}
          <button type="button" class="btn-action-drawer btn-copy" data-sob="borrar" data-id="${esc(s.id)}">Borrar</button>
        </div>`
      : `<div class="sob-acc">
          <a class="btn-computo sob-wa" href="${esc(waLink(s))}" target="_blank" rel="noopener">Escribir por WhatsApp</a>
          ${ST.authState.user && ST.authState.user.id !== s.user_id ? `<button type="button" class="link-button sob-reportar" data-sob="reportar" data-id="${esc(s.id)}">Reportar</button>` : ''}
        </div>`}
    </div>
  </article>`;
}

function pintar() {
  const root = document.getElementById('sobrantes-root');
  if (!root) return;
  const lista = filtrados();
  const chip = (k, t) => `<button type="button" class="rs-chip${filtro === k ? ' on' : ''}" aria-pressed="${filtro === k}" data-sob-filtro="${k}">${t}</button>`;
  root.innerHTML = `
    <div class="sob-cab">
      <div>
        <h1 class="catalog-title">Sobrantes de obra</h1>
        <p class="catalog-subtitle">¿Te sobró material? Vendelo o regalalo a alguien de la zona. ¿Te falta poco? Fijate acá antes de comprar.</p>
      </div>
      <button type="button" class="btn-computo" data-sob="nuevo">Publicar un sobrante</button>
    </div>
    <div id="sob-form-box"></div>
    <div class="sob-filtros">
      <label class="sr-only" for="sob-buscar">Buscar en sobrantes</label>
      <input type="search" id="sob-buscar" class="form-select" placeholder="Buscar: cerámicos, cemento, chapa…" value="${esc(texto)}" maxlength="60">
      <div class="rs-filtros" role="group" aria-label="Filtrar sobrantes">${chip('todo', `Todo (${items.length})`)}${chip('regalo', 'Regalos')}${chip('flete', 'Lo llevan')}</div>
    </div>
    <h2 class="sr-only">Publicaciones</h2>
    <div class="sob-grid" aria-live="polite">${lista.length ? lista.map(s => tarjeta(s)).join('') : `<p class="sob-vacio">${items.length ? 'No hay sobrantes con ese filtro.' : 'Todavía no hay sobrantes publicados. ¡Publicá el primero!'}</p>`}</div>
    <p class="sob-aviso">NEXOBRA no interviene en la venta: arreglás directamente con quien publica. Encontrate en un lugar público y revisá el material antes de pagar.</p>
    ${mios.length ? `<section class="sob-mios" aria-labelledby="sob-mios-tit"><h2 id="sob-mios-tit">Mis publicaciones</h2><div class="sob-grid">${mios.map(s => tarjeta(s, true)).join('')}</div></section>` : ''}`;
  if (editando) pintarForm();
}

function pintarForm() {
  const box = document.getElementById('sob-form-box');
  if (!box) return;
  if (!editando) { box.innerHTML = ''; return; }
  const s = editando;
  const fotos = fotosQuedan.map((p, i) => ({ url: urlFoto(p), key: `q${i}` })).concat(fotosNuevas.map((f, i) => ({ url: f.url, key: `n${i}` })));
  box.innerHTML = `<form class="sob-form" id="sob-form" novalidate>
    <h2>${s.id ? 'Editar publicación' : 'Publicar un sobrante'}</h2>
    <div class="excel-config-grid">
      <div class="config-field" style="grid-column:1/-1"><label for="sob-titulo">¿Qué es? (título)</label><input id="sob-titulo" class="form-select" maxlength="80" required value="${esc(s.titulo || '')}" placeholder="Ej: 12 m² de cerámico 45x45 gris"></div>
      <div class="config-field" style="grid-column:1/-1"><label for="sob-texto">Contá un poco más (opcional)</label><textarea id="sob-texto" class="form-select" rows="3" maxlength="600" placeholder="Marca, medida, cómo está guardado…">${esc(s.texto || '')}</textarea></div>
      <div class="config-field"><label for="sob-estado">Estado</label><select id="sob-estado" class="form-select">${Object.entries(ESTADOS).map(([k, t]) => `<option value="${k}"${(s.estado || 'sin_usar') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="config-field"><label for="sob-cantidad">Cantidad</label><input id="sob-cantidad" class="form-select" maxlength="60" value="${esc(s.cantidad || '')}" placeholder="Ej: 4 bolsas, 12 m²"></div>
    </div>
    <fieldset class="sob-precio-tipo"><legend>Precio</legend>
      <label><input type="radio" name="sob-pt" value="precio"${(s.precio_tipo || 'precio') === 'precio' ? ' checked' : ''}> Pongo un precio</label>
      <label><input type="radio" name="sob-pt" value="convenir"${s.precio_tipo === 'convenir' ? ' checked' : ''}> A convenir</label>
      <label><input type="radio" name="sob-pt" value="regalo"${s.precio_tipo === 'regalo' ? ' checked' : ''}> Lo regalo</label>
      <div class="config-field sob-monto"${(s.precio_tipo || 'precio') === 'precio' ? '' : ' hidden'}><label for="sob-precio">Precio total ($)</label><input id="sob-precio" type="number" class="form-select" min="1" step="1" inputmode="numeric" value="${esc(s.precio || '')}"></div>
    </fieldset>
    <label class="adm-img-check"><input type="checkbox" id="sob-flete"${s.con_flete ? ' checked' : ''}> Puedo llevarlo (o conozco quien lo lleve)</label>
    <div class="excel-config-grid">
      <div class="config-field"><label for="sob-localidad">Localidad</label><input id="sob-localidad" class="form-select" maxlength="60" value="${esc(s.localidad || 'Oberá')}"></div>
      <div class="config-field"><label for="sob-barrio">Barrio (nunca la dirección)</label><input id="sob-barrio" class="form-select" maxlength="60" value="${esc(s.barrio || '')}"></div>
      <div class="config-field"><label for="sob-wa">WhatsApp para que te escriban</label><input id="sob-wa" class="form-select" inputmode="tel" maxlength="25" value="${esc(s.whatsapp || '')}" placeholder="3755 123456"></div>
    </div>
    <div class="config-field">
      <span class="anu-etq">Fotos (hasta ${MAX_FOTOS})</span>
      <div class="sob-fotos-prev">${fotos.map(f => `<span class="sob-foto-prev"><img src="${esc(f.url)}" alt=""><button type="button" data-sob-quitar="${f.key}" aria-label="Quitar esta foto">×</button></span>`).join('')}
        ${fotos.length < MAX_FOTOS ? `<label class="btn-action-drawer btn-copy sob-foto-agregar">+ Agregar fotos<input type="file" id="sob-fotos" accept="image/*" multiple hidden></label>` : ''}</div>
    </div>
    <p class="adm-img-msg" id="sob-msg" role="status" aria-live="polite"></p>
    <div class="anu-botones"><button type="submit" class="btn-computo" id="sob-enviar">${s.id ? 'Guardar cambios' : 'Publicar por 7 días'}</button><button type="button" class="btn-action-drawer btn-copy" data-sob="cancelar">Cancelar</button></div>
  </form>`;
}

function leerForm() {
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  const pt = document.querySelector('input[name="sob-pt"]:checked')?.value || 'precio';
  return {
    titulo: v('sob-titulo'), texto: v('sob-texto') || null, estado: v('sob-estado'), cantidad: v('sob-cantidad') || null,
    precio_tipo: pt, precio: pt === 'precio' ? (parseFloat(v('sob-precio')) || null) : null,
    con_flete: document.getElementById('sob-flete')?.checked || false,
    localidad: v('sob-localidad') || 'Oberá', barrio: v('sob-barrio') || null, whatsapp: v('sob-wa'),
  };
}

async function subirFotos(uid) {
  const paths = [];
  for (const f of fotosNuevas) {
    const b = await Img.convertir(f.file, [Img.TAM.grande]);
    const path = `${uid}/${(crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2))}.webp`;
    const { error } = await ST.supabaseClient.storage.from('sobrantes').upload(path, b[Img.TAM.grande], { contentType: 'image/webp', cacheControl: '31536000' });
    if (error) throw new Error('No se pudo subir una foto: ' + error.message);
    paths.push(path);
  }
  return paths;
}

const abrirNuevo = Modo.conCuenta(() => {
  const ult = mios.find(m => m.whatsapp);
  editando = { localidad: ult?.localidad || 'Oberá', whatsapp: ult?.whatsapp || '', barrio: ult?.barrio || '' };
  fotosNuevas = []; fotosQuedan = [];
  pintarForm();
  document.getElementById('sob-titulo')?.focus();
}, 'publicar un sobrante');

async function onSubmit(e) {
  if (e.target.id !== 'sob-form') return;
  e.preventDefault();
  const msg = document.getElementById('sob-msg');
  const d = leerForm();
  if (d.titulo.length < 3) { msg.textContent = 'Poné qué es (al menos 3 letras).'; document.getElementById('sob-titulo').focus(); return; }
  if (d.precio_tipo === 'precio' && !d.precio) { msg.textContent = 'Poné el precio, o elegí "A convenir" o "Lo regalo".'; document.getElementById('sob-precio').focus(); return; }
  if (!/^[0-9 +()-]{8,25}$/.test(d.whatsapp)) { msg.textContent = 'Poné un WhatsApp válido (con código de área).'; document.getElementById('sob-wa').focus(); return; }
  const btn = document.getElementById('sob-enviar');
  btn.disabled = true; msg.textContent = 'Guardando…';
  try {
    const uid = ST.authState.user.id;
    const nuevas = await subirFotos(uid);
    const fila = { ...d, fotos: fotosQuedan.concat(nuevas).slice(0, MAX_FOTOS) };
    const q = editando.id
      ? ST.supabaseClient.from('sobrantes').update(fila).eq('id', editando.id)
      : ST.supabaseClient.from('sobrantes').insert(fila);
    const { error } = await q;
    if (error) throw error;
    const sacadas = (editando.fotos || []).filter(p => !fotosQuedan.includes(p));
    if (sacadas.length) ST.supabaseClient.storage.from('sobrantes').remove(sacadas).then(() => {}, () => {});
    ST.showToast(editando.id ? 'Publicación actualizada.' : 'Listo: tu sobrante quedó publicado por 7 días.');
    editando = null; fotosNuevas = []; fotosQuedan = [];
    await loadSobrantesView();
  } catch (err) {
    btn.disabled = false;
    msg.textContent = falta080(err) ? 'Sobrantes todavía no está habilitado.' : (err.message || 'No se pudo guardar.');
  }
}

async function onClick(e) {
  const fil = e.target.closest('[data-sob-filtro]');
  if (fil) { filtro = fil.dataset.sobFiltro; pintar(); document.querySelector(`[data-sob-filtro="${filtro}"]`)?.focus(); return; }
  const q = e.target.closest('[data-sob-quitar]');
  if (q) {
    const k = q.dataset.sobQuitar;
    if (k[0] === 'q') fotosQuedan.splice(Number(k.slice(1)), 1);
    else { const [f] = fotosNuevas.splice(Number(k.slice(1)), 1); if (f) URL.revokeObjectURL(f.url); }
    const datos = leerForm(); editando = { ...editando, ...datos }; pintarForm(); return;
  }
  const b = e.target.closest('[data-sob]');
  if (!b) return;
  const accion = b.dataset.sob, id = b.dataset.id;
  const s = mios.find(x => x.id === id) || items.find(x => x.id === id);
  if (accion === 'nuevo') { abrirNuevo(); return; }
  if (accion === 'cancelar') { fotosNuevas.forEach(f => URL.revokeObjectURL(f.url)); editando = null; fotosNuevas = []; fotosQuedan = []; pintarForm(); return; }
  if (accion === 'editar' && s) {
    editando = { ...s }; fotosQuedan = [...(s.fotos || [])]; fotosNuevas = [];
    pintarForm(); document.getElementById('sob-form-box').scrollIntoView({ behavior: 'smooth', block: 'start' }); document.getElementById('sob-titulo')?.focus(); return;
  }
  if (accion === 'renovar') {
    const { error } = await ST.supabaseClient.rpc('sobrante_renovar', { p_id: id });
    if (error) { ST.showToast(ST.friendlyError(error, 'renovar')); return; }
    ST.showToast('Renovado por 7 días más.'); loadSobrantesView(); return;
  }
  if (accion === 'vendido') {
    const { error } = await ST.supabaseClient.from('sobrantes').update({ situacion: 'vendido' }).eq('id', id);
    if (error) { ST.showToast(ST.friendlyError(error, 'guardar')); return; }
    ST.showToast('¡Bien! Ya no se muestra en Sobrantes.'); loadSobrantesView(); return;
  }
  if (accion === 'borrar' && s) {
    if (!confirm(`¿Borrar "${s.titulo}"? No se puede deshacer.`)) return;
    const { error } = await ST.supabaseClient.from('sobrantes').delete().eq('id', id);
    if (error) { ST.showToast(ST.friendlyError(error, 'borrar')); return; }
    if (s.fotos && s.fotos.length) ST.supabaseClient.storage.from('sobrantes').remove(s.fotos).then(() => {}, () => {});
    loadSobrantesView(); return;
  }
  if (accion === 'reportar') {
    const motivo = prompt('¿Qué tiene de malo esta publicación? (opcional)');
    if (motivo === null) return;
    const { error } = await ST.supabaseClient.rpc('sobrante_reportar', { p_id: id, p_motivo: motivo || null });
    ST.showToast(error ? ST.friendlyError(error, 'reportar') : 'Gracias, lo vamos a revisar.');
  }
}

function onInput(e) {
  if (e.target.id === 'sob-buscar') {
    texto = e.target.value;
    const grid = document.querySelector('#sobrantes-root > .sob-grid');
    const lista = filtrados();
    if (grid) grid.innerHTML = lista.length ? lista.map(s => tarjeta(s)).join('') : '<p class="sob-vacio">No hay sobrantes con esa búsqueda.</p>';
  }
}

function onChange(e) {
  if (e.target.name === 'sob-pt') {
    const m = document.querySelector('.sob-monto');
    if (m) m.hidden = e.target.value !== 'precio';
  }
  if (e.target.id === 'sob-fotos') {
    const lugar = MAX_FOTOS - fotosQuedan.length - fotosNuevas.length;
    const files = [...(e.target.files || [])].filter(f => /^image\//.test(f.type)).slice(0, Math.max(0, lugar));
    if ((e.target.files || []).length > files.length) ST.showToast(`Podés subir hasta ${MAX_FOTOS} fotos.`);
    files.forEach(file => fotosNuevas.push({ file, url: URL.createObjectURL(file) }));
    const datos = leerForm(); editando = { ...editando, ...datos }; pintarForm();
  }
}
