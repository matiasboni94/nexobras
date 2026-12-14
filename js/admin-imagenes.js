// =========================================================
// admin-imagenes.js — (14/12, Ronda 1) Imágenes de los materiales (admin)
// =========================================================
// Migración 073. Dos lugares:
//  · En el editor de un material: ver, subir/reemplazar o quitar su imagen.
//  · Página "Imágenes de materiales": carga masiva de una carpeta. Cada archivo
//    se reconoce por el ID en el nombre (NX-017.jpg, RMP-004.png...), se convierte
//    a WebP en este navegador (800 y 240 px, fondo blanco) y se sube a Storage.
// Se carga solo al abrir esas partes (import dinámico desde admin.js).
// =========================================================
import * as ST from './state.js';
import * as Img from './imagenes.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const TIPOS_OK = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const TANDA_MARCAR = 25;

function falta073(error) {
  return /admin_material_imagen|imagen_v|bucket|schema cache|does not exist|not found/i.test(error?.message || String(error || ''));
}
function textoError(error) {
  return falta073(error) ? 'Falta correr la migración 073 (imágenes y franja) en Supabase.' : (error?.message || String(error));
}

/** Actualiza el catálogo en memoria para que la imagen se vea sin recargar. */
function marcarEnMemoria(ids, version) {
  try {
    if (typeof NEXOBRA_DATA === 'undefined') return;
    const set = new Set(ids);
    NEXOBRA_DATA.forEach(m => { if (set.has(m.id)) m.imagenV = version === null ? null : (version || (m.imagenV || 0) + 1); });
  } catch (e) { /* sin catálogo en memoria */ }
}

// ---------------------------------------------------------------------------
// 1) Bloque dentro del editor de un material
// ---------------------------------------------------------------------------
export function bloqueEditor(material) {
  const root = document.getElementById('admin-edit-imagen');
  if (!root || !material) return;
  root.dataset.id = material.id;
  root.dataset.v = material.imagen_v || '';
  pintarEditor(root, material.id, material.imagen_v || null, material.denomination || '');
}

function pintarEditor(root, id, v, nombre) {
  const item = { id, imagenV: v };
  root.innerHTML = `
    <div class="adm-img-editor">
      <div class="adm-img-prev">${Img.imgMaterialHtml(item, 'mat-img-admin', Img.TAM.chica, v ? `Imagen actual de ${nombre}` : '')}</div>
      <div class="adm-img-acciones">
        <p class="adm-img-estado">${v ? 'Tiene imagen.' : 'Todavía no tiene imagen.'}</p>
        <label class="btn-action-drawer adm-img-elegir">
          ${v ? 'Reemplazar imagen' : 'Subir imagen'}
          <input type="file" accept="image/*" class="adm-img-input" hidden>
        </label>
        ${v ? '<button type="button" class="btn-action-drawer adm-img-quitar">Quitar imagen</button>' : ''}
        <p class="adm-img-ayuda">JPG, PNG o WebP. Se guarda cuadrada, sobre fondo blanco, sin recortar. Usá Chrome o Edge.</p>
        <p class="adm-img-msg" role="status" aria-live="polite"></p>
      </div>
    </div>`;
  const msg = root.querySelector('.adm-img-msg');
  root.querySelector('.adm-img-input').addEventListener('change', async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    msg.textContent = 'Convirtiendo y subiendo…';
    try {
      await Img.subirMaterial(id, file);
      await Img.marcarMateriales([id], true);
      const nueva = (Number(v) || 0) + 1;
      marcarEnMemoria([id], nueva);
      pintarEditor(root, id, nueva, nombre);
      root.querySelector('.adm-img-msg').textContent = 'Listo: imagen guardada.';
    } catch (e) {
      msg.textContent = 'No se pudo: ' + textoError(e);
    }
  });
  const quitar = root.querySelector('.adm-img-quitar');
  if (quitar) quitar.addEventListener('click', async () => {
    msg.textContent = 'Quitando…';
    try {
      await Img.quitarMaterial(id);
      marcarEnMemoria([id], null);
      pintarEditor(root, id, null, nombre);
      root.querySelector('.adm-img-msg').textContent = 'Imagen quitada.';
    } catch (e) {
      msg.textContent = 'No se pudo: ' + textoError(e);
    }
  });
}

// ---------------------------------------------------------------------------
// 2) Página "Imágenes de materiales": carga masiva
// ---------------------------------------------------------------------------
let materiales = new Map();   // id → { id, denomination, imagen_v, active }
let plan = null;              // { nuevas:[], reemplazos:[], sinId:[], sinMaterial:[], repetidos:[] }
let cancelar = false;

async function traerMateriales() {
  const out = new Map();
  let desde = 0;
  for (;;) {
    const { data, error } = await ST.supabaseClient.from('materials')
      .select('id,denomination,imagen_v,active').order('id').range(desde, desde + 999);
    if (error) throw error;
    (data || []).forEach(m => out.set(m.id, m));
    if (!data || data.length < 1000) break;
    desde += 1000;
  }
  return out;
}

export async function cargarImagenesMasivas() {
  const root = document.getElementById('admin-img-root');
  if (!root) return;
  root.innerHTML = '<p class="qr-cargando">Cargando materiales…</p>';
  try {
    materiales = await traerMateriales();
  } catch (e) {
    root.innerHTML = `<p class="qr-error">${esc(textoError(e))}</p>`;
    return;
  }
  const lista = [...materiales.values()].filter(m => m.active !== false);
  const con = lista.filter(m => m.imagen_v).length;
  root.innerHTML = `
    <div class="adm-img-resumen">
      <p><strong>${con}</strong> de <strong>${lista.length}</strong> materiales activos tienen imagen. Faltan <strong>${lista.length - con}</strong>.</p>
    </div>
    <ol class="adm-img-pasos">
      <li>Elegí la carpeta con las imágenes (o varios archivos). El nombre de cada archivo tiene que ser el ID del material: <code>NX-017.jpg</code>, <code>RMP-004.png</code>.</li>
      <li>Revisá el resumen: cuáles coinciden, cuáles ya tenían imagen y cuáles no se reconocen.</li>
      <li>Tocá <strong>Subir</strong>. Se convierten a WebP en esta compu y se suben de a una. No cierres la pestaña hasta que termine.</li>
    </ol>
    <div class="adm-img-elegir-fila">
      <label class="btn-computo adm-img-elegir">Elegir carpeta<input type="file" id="adm-img-carpeta" accept="image/*" webkitdirectory multiple hidden></label>
      <label class="btn-action-drawer adm-img-elegir">Elegir archivos<input type="file" id="adm-img-archivos" accept="image/*" multiple hidden></label>
    </div>
    <div id="adm-img-plan" aria-live="polite"></div>
    <details class="adm-img-faltan">
      <summary>Materiales activos sin imagen (${lista.length - con})</summary>
      <div id="adm-img-faltan-lista"></div>
    </details>`;
  const onFiles = (ev) => { armarPlan([...(ev.target.files || [])]); ev.target.value = ''; };
  root.querySelector('#adm-img-carpeta').addEventListener('change', onFiles);
  root.querySelector('#adm-img-archivos').addEventListener('change', onFiles);
  pintarFaltantes(lista.filter(m => !m.imagen_v));
}

function pintarFaltantes(faltan) {
  const cont = document.getElementById('adm-img-faltan-lista');
  if (!cont) return;
  if (!faltan.length) { cont.innerHTML = '<p>Todos los materiales activos tienen imagen.</p>'; return; }
  const ids = faltan.map(m => m.id).join(', ');
  cont.innerHTML = `
    <button type="button" class="btn-action-drawer" id="adm-img-copiar">Copiar los IDs</button>
    <ul class="adm-img-lista">${faltan.slice(0, 600).map(m => `<li><code>${esc(m.id)}</code> ${esc(m.denomination)}</li>`).join('')}</ul>
    ${faltan.length > 600 ? `<p>… y ${faltan.length - 600} más (están en "Copiar los IDs").</p>` : ''}`;
  cont.querySelector('#adm-img-copiar').addEventListener('click', () => {
    navigator.clipboard?.writeText(ids).then(() => ST.showToast('IDs copiados'), () => ST.showToast('No se pudo copiar'));
  });
}

function armarPlan(files) {
  const imgs = files.filter(f => TIPOS_OK.test(f.name) || /^image\//.test(f.type));
  const vistos = new Map();
  const p = { nuevas: [], reemplazos: [], sinId: [], sinMaterial: [], repetidos: [] };
  for (const f of imgs) {
    const id = Img.idDeArchivo(f.name);
    if (!id) { p.sinId.push(f.name); continue; }
    if (vistos.has(id)) { p.repetidos.push(`${f.name} (ya estaba ${vistos.get(id).name})`); continue; }
    vistos.set(id, f);
    const m = materiales.get(id);
    if (!m) { p.sinMaterial.push(f.name); continue; }
    (m.imagen_v ? p.reemplazos : p.nuevas).push({ id, file: f, nombre: m.denomination });
  }
  plan = p;
  pintarPlan(imgs.length, files.length - imgs.length);
}

function lista(titulo, items, abierta = false) {
  if (!items.length) return '';
  return `<details class="adm-img-detalle"${abierta ? ' open' : ''}><summary>${titulo} (${items.length})</summary><ul class="adm-img-lista">${items.slice(0, 300).map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>`;
}

function pintarPlan(nImgs, nOtros) {
  const box = document.getElementById('adm-img-plan');
  if (!box || !plan) return;
  const p = plan;
  box.innerHTML = `
    <div class="adm-img-cuadro">
      <p><strong>${nImgs}</strong> imágenes elegidas${nOtros ? ` (y ${nOtros} archivos que no son imágenes, se ignoran)` : ''}.</p>
      <ul class="adm-img-cuentas">
        <li class="ok"><strong>${p.nuevas.length}</strong> nuevas para materiales sin imagen</li>
        <li><strong>${p.reemplazos.length}</strong> de materiales que ya tienen imagen</li>
        <li class="${p.sinId.length + p.sinMaterial.length + p.repetidos.length ? 'mal' : ''}"><strong>${p.sinId.length + p.sinMaterial.length + p.repetidos.length}</strong> que no se van a subir</li>
      </ul>
      ${p.reemplazos.length ? `<label class="adm-img-check"><input type="checkbox" id="adm-img-reemplazar"> Reemplazar también las ${p.reemplazos.length} que ya tienen imagen</label>` : ''}
      ${lista('El nombre no es un ID (ej. NX-017)', p.sinId, true)}
      ${lista('El ID no existe en el catálogo', p.sinMaterial, true)}
      ${lista('Repetidos (se sube solo el primero)', p.repetidos)}
      <div class="adm-img-elegir-fila">
        <button type="button" class="btn-computo" id="adm-img-subir"${p.nuevas.length + p.reemplazos.length ? '' : ' disabled'}>Subir ${p.nuevas.length} imágenes</button>
        <button type="button" class="btn-action-drawer" id="adm-img-cancelar" hidden>Detener</button>
      </div>
      <div class="adm-img-progreso" hidden>
        <progress id="adm-img-barra" max="1" value="0"></progress>
        <p id="adm-img-estado" role="status" aria-live="polite"></p>
      </div>
      <div id="adm-img-errores"></div>
    </div>`;
  const chk = box.querySelector('#adm-img-reemplazar');
  const btn = box.querySelector('#adm-img-subir');
  if (chk) chk.addEventListener('change', () => {
    const n = p.nuevas.length + (chk.checked ? p.reemplazos.length : 0);
    btn.textContent = `Subir ${n} imágenes`;
    btn.disabled = !n;
  });
  btn.addEventListener('click', () => subirTodo(chk && chk.checked));
  box.querySelector('#adm-img-cancelar').addEventListener('click', () => { cancelar = true; });
}

async function subirTodo(conReemplazos) {
  const p = plan; if (!p) return;
  const cola = [...p.nuevas, ...(conReemplazos ? p.reemplazos : [])];
  if (!cola.length) return;
  const btn = document.getElementById('adm-img-subir');
  const stop = document.getElementById('adm-img-cancelar');
  const prog = document.querySelector('.adm-img-progreso');
  const barra = document.getElementById('adm-img-barra');
  const estado = document.getElementById('adm-img-estado');
  const errores = [];
  let pendientesMarcar = [];
  let hechas = 0;
  cancelar = false;
  btn.disabled = true; stop.hidden = false; prog.hidden = false;
  barra.max = cola.length; barra.value = 0;

  const marcar = async () => {
    if (!pendientesMarcar.length) return;
    const ids = pendientesMarcar; pendientesMarcar = [];
    try {
      await Img.marcarMateriales(ids, true);
      ids.forEach(id => { const m = materiales.get(id); if (m) m.imagen_v = (m.imagen_v || 0) + 1; });
      marcarEnMemoria(ids);
    } catch (e) {
      ids.forEach(id => errores.push(`${id}: subida, pero no se pudo marcar (${textoError(e)})`));
    }
  };

  // Dos a la vez: rinde bien sin trabar la compu
  let i = 0;
  const trabajador = async () => {
    while (i < cola.length && !cancelar) {
      const t = cola[i++];
      try {
        await Img.subirMaterial(t.id, t.file);
        pendientesMarcar.push(t.id);
        if (pendientesMarcar.length >= TANDA_MARCAR) await marcar();
      } catch (e) {
        errores.push(`${t.file.name}: ${textoError(e)}`);
      }
      hechas++;
      barra.value = hechas;
      estado.textContent = `Subiendo ${hechas} de ${cola.length}…`;
    }
  };
  await Promise.all([trabajador(), trabajador()]);
  await marcar();

  stop.hidden = true;
  const ok = hechas - errores.length;
  estado.textContent = cancelar
    ? `Detenido: se subieron ${ok} de ${cola.length}.`
    : `Listo: se subieron ${ok} de ${cola.length}${errores.length ? `, ${errores.length} con problemas` : ''}.`;
  document.getElementById('adm-img-errores').innerHTML = lista('Con problemas', errores, true);
  const activos = [...materiales.values()].filter(m => m.active !== false);
  const res = document.querySelector('.adm-img-resumen p');
  const con = activos.filter(m => m.imagen_v).length;
  if (res) res.innerHTML = `<strong>${con}</strong> de <strong>${activos.length}</strong> materiales activos tienen imagen. Faltan <strong>${activos.length - con}</strong>.`;
  pintarFaltantes(activos.filter(m => !m.imagen_v));
  const sum = document.querySelector('.adm-img-faltan summary');
  if (sum) sum.textContent = `Materiales activos sin imagen (${activos.length - con})`;
  plan = null;
}
