// NEXOBRA - imagenes.js (14/12, Ronda 1)
// Imágenes de materiales y logos de la franja del inicio.
// - Se guardan en Supabase Storage (buckets "materiales" y "anuncios", migración 073) como WebP:
//   <id>-800.webp (ficha) y <id>-240.webp (listas). Las convierte el navegador del admin al subirlas,
//   sea cual sea el formato original (jpg, jpeg, png, webp).
// - El público las pide por /img/m/<id>-<tamaño>.webp?v=<versión> (worker.js), que las sirve desde la
//   caché de Cloudflare: así no se gasta el tráfico gratis de Supabase.

import * as ST from './state.js';

export const TAM = { grande: 800, chica: 240 };
const RE_ID = /^[A-Z]{1,6}-\d{3}$/;

/** URL pública de la imagen de un material, o null si no tiene. */
export function urlMaterial(item, tam = TAM.chica) {
  if (!item || !item.imagenV) return null;
  return `/img/m/${encodeURIComponent(item.id)}-${tam}.webp?v=${item.imagenV}`;
}

/** URL del logo de un anuncio de la franja. */
export function urlAnuncio(a) {
  if (!a || !a.imagen_v) return null;
  return `/img/a/${encodeURIComponent(a.id)}-240.webp?v=${a.imagen_v}`;
}

/** (23/12, migración 088) URL de un video de banner de la franja: 'pc' (1600 × 300) o 'cel' (1080 × 540).
 *  Si falta la versión pedida, usa la otra. Pasa por el Worker (/img/a/…mp4), que lo deja en la caché de Cloudflare. */
export function urlBanner(a, version) {
  if (!a || !a.id) return null;
  const pc = a.banner_pc_v ? `/img/a/${encodeURIComponent(a.id)}-pc.mp4?v=${a.banner_pc_v}` : null;
  const cel = a.banner_cel_v ? `/img/a/${encodeURIComponent(a.id)}-cel.mp4?v=${a.banner_cel_v}` : null;
  return version === 'cel' ? (cel || pc) : (pc || cel);
}

/** (23/12) Sube un video MP4 de banner tal cual (sin convertir). version: 'pc' | 'cel'. */
export async function subirBannerAnuncio(id, version, file) {
  if (!file || !/^video\/mp4$/i.test(file.type || '') && !/\.mp4$/i.test(file.name || '')) throw new Error('Tiene que ser un video MP4.');
  if (file.size > 3 * 1024 * 1024) throw new Error(`Pesa ${(file.size / 1048576).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB: el máximo es 3 MB (ideal, menos de 1 MB).`);
  const { error } = await ST.supabaseClient.storage.from('anuncios').upload(`${id}-${version}.mp4`, file, {
    contentType: 'video/mp4', upsert: true, cacheControl: '31536000'
  });
  if (error) throw new Error(error.message || 'No se pudo subir');
}

// Dibujo neutro para los materiales que todavía no tienen imagen
const VACIA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8l9-5 9 5-9 5-9-5z"></path><path d="M3 8v8l9 5 9-5V8"></path><path d="M12 13v8"></path></svg>';

/**
 * HTML de la imagen (o del dibujo neutro). alt vacío: el nombre del material ya está al lado.
 * clase: 'mat-img-card' (tarjeta), 'mat-img-fila' (tabla), 'mat-img-ficha' (ficha).
 */
export function imgMaterialHtml(item, clase = 'mat-img-card', tam = TAM.chica, alt = '') {
  const url = urlMaterial(item, tam);
  if (!url) return `<span class="mat-img ${clase} mat-img-vacia">${VACIA}</span>`;
  const lado = tam === TAM.grande ? 800 : 240;
  return `<img class="mat-img ${clase}" src="${url}" alt="${ST.escapeHtml(alt)}" title="Imagen de referencia" width="${lado}" height="${lado}" loading="lazy" decoding="async">`;
}

/** Saca el ID del nombre del archivo: "NX-017.jpeg" → "NX-017". null si no tiene forma de ID. */
export function idDeArchivo(nombre) {
  const base = String(nombre || '').replace(/\.[^.]+$/, '').trim().toUpperCase();
  return RE_ID.test(base) ? base : null;
}

let soportaWebp = null;
function navegadorHaceWebp() {
  if (soportaWebp !== null) return soportaWebp;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    soportaWebp = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch (e) { soportaWebp = false; }
  return soportaWebp;
}

async function abrirImagen(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file); } catch (e) { /* sigue con <img> */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')); };
    img.src = url;
  });
}

/** Imagen cuadrada de lado×lado sobre fondo blanco, entera (sin recortar), con un margen chico. */
function cuadrada(img, lado, calidad) {
  const c = document.createElement('canvas');
  c.width = c.height = lado;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, lado, lado);
  const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
  const util = lado * 0.94;
  const k = Math.min(util / w, util / h, 1.5);
  const dw = Math.round(w * k), dh = Math.round(h * k);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, Math.round((lado - dw) / 2), Math.round((lado - dh) / 2), dw, dh);
  return new Promise((resolve, reject) => c.toBlob(b => (b && b.type === 'image/webp') ? resolve(b) : reject(new Error('Este navegador no guarda WebP: usá Chrome o Edge')), 'image/webp', calidad));
}

/** Convierte un archivo a las dos versiones WebP. Devuelve { 800: Blob, 240: Blob }. */
export async function convertir(file, tamanios = [TAM.grande, TAM.chica]) {
  if (!navegadorHaceWebp()) throw new Error('Este navegador no guarda WebP: usá Chrome o Edge para subir imágenes');
  const img = await abrirImagen(file);
  const out = {};
  for (const t of tamanios) out[t] = await cuadrada(img, t, t >= 800 ? 0.82 : 0.8);
  if (img.close) img.close();
  return out;
}

async function subirBlob(bucket, path, blob) {
  const { error } = await ST.supabaseClient.storage.from(bucket).upload(path, blob, {
    contentType: 'image/webp', upsert: true, cacheControl: '31536000'
  });
  if (error) throw new Error(error.message || 'No se pudo subir');
}

/** Sube la imagen de un material (sin marcarlo: eso lo hace marcarMateriales, de a muchos). */
export async function subirMaterial(id, file) {
  const b = await convertir(file);
  await subirBlob('materiales', `${id}-800.webp`, b[800]);
  await subirBlob('materiales', `${id}-240.webp`, b[240]);
}

/** Marca (o desmarca) que estos materiales tienen imagen. Devuelve cuántos actualizó. */
export async function marcarMateriales(ids, tiene = true) {
  const { data, error } = await ST.supabaseClient.rpc('admin_material_imagen', { p_ids: ids, p_tiene: tiene });
  if (error) throw new Error(error.message);
  return data || 0;
}

export async function quitarMaterial(id) {
  await ST.supabaseClient.storage.from('materiales').remove([`${id}-800.webp`, `${id}-240.webp`]);
  return marcarMateriales([id], false);
}

/** Logo de un anuncio (solo 240). */
export async function subirLogoAnuncio(id, file) {
  const b = await convertir(file, [TAM.chica]);
  await subirBlob('anuncios', `${id}-240.webp`, b[240]);
}
