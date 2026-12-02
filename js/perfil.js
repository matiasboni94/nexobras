// =========================================================
// perfil.js — (01/12) Foto o avatar de la cuenta, y el Factor K propio
// =========================================================
// Avatar (migración 052, profiles.avatar_tipo / avatar_valor):
//  · 'iniciales' (o nada): las iniciales sobre el color del perfil;
//  · 'icono': un ícono propio de NEXOBRA (dibujos simples, sin marcas);
//  · 'foto': la persona sube una foto; se recorta cuadrada y se achica a
//    256 px en webp EN EL NAVEGADOR antes de subirla al bucket "avatars".
// Factor K propio (profiles.k_*): se guarda una vez en Mi perfil y la
// Calculadora lo usa en cada presupuesto nuevo (ver apu.js, aplicarMiK).
// =========================================================
import * as ST from './state.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));

// Íconos propios (trazos simples, 24 × 24)
export const ICONOS = {
  casco: { nombre: 'Casco', svg: '<path d="M4 16h16M5 16a7 7 0 0 1 14 0M10 9.5V6.5h4v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 16h17v2h-17z" fill="currentColor"/>' },
  casa: { nombre: 'Casa', svg: '<path d="M4 11.5 12 5l8 6.5M6.5 10v8.5h11V10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.5 18.5v-4.5h3v4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' },
  ladrillo: { nombre: 'Ladrillos', svg: '<path d="M4 7h16v10H4zM4 12h16M9 7v5M15 7v5M12 12v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' },
  llave: { nombre: 'Llave', svg: '<path d="M14.5 5.5a4 4 0 0 0 4.6 5.4l-7.6 7.6a2 2 0 0 1-2.8-2.8l7.6-7.6a4 4 0 0 1-1.8-2.6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' },
  metro: { nombre: 'Metro', svg: '<path d="M3.5 15.5 15.5 3.5l5 5-12 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 13l1.5 1.5M10.5 10.5 12 12M13 8l1.5 1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
  pala: { nombre: 'Pala', svg: '<path d="M14 10 19.5 4.5M17.5 3l3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M13.5 8.5l2 2-3.5 6.5-3 3-5-5 3-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' },
  plano: { nombre: 'Plano', svg: '<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" fill="none" stroke="currentColor" stroke-width="2"/>' },
  rodillo: { nombre: 'Rodillo', svg: '<path d="M4 4h13v5H4zM17 6.5h3v5h-8v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10.5 14.5h3V21h-3z" fill="currentColor"/>' },
};

export function iniciales(nombre, mail) {
  const base = String(nombre || '').trim() || String(mail || '').split('@')[0] || '?';
  const partes = base.split(/\s+/).filter(Boolean);
  const letras = partes.length >= 2 ? partes[0][0] + partes[partes.length - 1][0] : base.slice(0, 2);
  return letras.toUpperCase();
}

export function urlFoto(ruta) {
  if (!ruta || !ST.supabaseClient) return null;
  try { return ST.supabaseClient.storage.from('avatars').getPublicUrl(ruta).data.publicUrl; } catch (e) { return null; }
}

/** HTML del avatar. p = { avatar_tipo, avatar_valor, full_name, public_nickname }, size en px. */
export function avatarHtml(p, size = 40, extraClass = '') {
  const tipo = p && p.avatar_tipo;
  const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px`;
  if (tipo === 'foto' && p.avatar_valor) {
    const url = urlFoto(p.avatar_valor);
    if (url) return `<span class="nx-avatar nx-avatar-foto ${extraClass}" style="${st}"><img src="${esc(url)}" alt="" loading="lazy" width="${size}" height="${size}"></span>`;
  }
  if (tipo === 'icono' && ICONOS[p.avatar_valor]) {
    return `<span class="nx-avatar nx-avatar-icono ${extraClass}" style="${st}" aria-hidden="true"><svg viewBox="0 0 24 24" width="${Math.round(size * 0.58)}" height="${Math.round(size * 0.58)}">${ICONOS[p.avatar_valor].svg}</svg></span>`;
  }
  return `<span class="nx-avatar ${extraClass}" style="${st}" aria-hidden="true">${esc(iniciales(p && (p.public_nickname || p.full_name), ST.authState.user?.email))}</span>`;
}

/** Pone el avatar en el botón de la cuenta del encabezado (o lo saca al cerrar sesión). */
export function pintarAvatarHeader() {
  const btn = document.getElementById('btn-open-auth-modal');
  if (!btn) return;
  const icono = btn.querySelector('svg');
  let hueco = btn.querySelector('.auth-header-avatar');
  if (!ST.authState.user) {
    if (hueco) hueco.remove();
    if (icono) icono.style.display = '';
    return;
  }
  if (!hueco) { hueco = document.createElement('span'); hueco.className = 'auth-header-avatar'; btn.insertBefore(hueco, btn.firstChild); }
  hueco.innerHTML = avatarHtml(ST.authState.profile || {}, 26);
  if (icono) icono.style.display = 'none';
}

// ---------------------------------------------------------
// Foto: recorte cuadrado + 256 px webp en el navegador
// ---------------------------------------------------------
async function prepararFoto(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Elegí una imagen JPG, PNG o WEBP.');
  if (file.size > 12 * 1024 * 1024) throw new Error('La imagen es muy pesada (más de 12 MB).');
  const bmp = await createImageBitmap(file);
  const lado = Math.min(bmp.width, bmp.height);
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, (bmp.width - lado) / 2, (bmp.height - lado) / 2, lado, lado, 0, 0, 256, 256);
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.85));
  if (!blob) throw new Error('No se pudo procesar la imagen.');
  return blob;
}

/** Sube la foto y la deja como avatar. Devuelve el perfil actualizado (avatar_*). */
export async function subirFoto(file) {
  const uid = ST.authState.user?.id;
  if (!uid) throw new Error('Tenés que iniciar sesión.');
  const blob = await prepararFoto(file);
  const ruta = `${uid}/avatar-${Date.now()}.webp`;
  const { error } = await ST.supabaseClient.storage.from('avatars').upload(ruta, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
  if (error) throw new Error(/bucket|not found/i.test(error.message) ? 'Las fotos todavía no están habilitadas.' : 'No se pudo subir la foto.');
  const anterior = ST.authState.profile?.avatar_tipo === 'foto' ? ST.authState.profile.avatar_valor : null;
  await guardarAvatar('foto', ruta);
  if (anterior && anterior !== ruta) ST.supabaseClient.storage.from('avatars').remove([anterior]).catch(() => {});
}

export async function guardarAvatar(tipo, valor) {
  const uid = ST.authState.user?.id;
  const anterior = ST.authState.profile?.avatar_tipo === 'foto' ? ST.authState.profile.avatar_valor : null;
  const { error } = await ST.supabaseClient.from('profiles').update({ avatar_tipo: tipo, avatar_valor: valor }).eq('id', uid);
  if (error) throw new Error(['PGRST204', '42703'].includes(error.code) ? 'Esta función todavía no está habilitada.' : 'No se pudo guardar.');
  if (ST.authState.profile) { ST.authState.profile.avatar_tipo = tipo; ST.authState.profile.avatar_valor = valor; }
  // Al dejar la foto, se borra el archivo (no queda una foto vieja guardada)
  if (anterior && tipo !== 'foto') ST.supabaseClient.storage.from('avatars').remove([anterior]).catch(() => {});
  pintarAvatarHeader();
}

// ---------------------------------------------------------
// (02/12) Avisos de cuenta (migración 060): se muestran una vez al entrar
// ---------------------------------------------------------
let avisosVistos = false;
export async function mostrarAvisosCuenta() {
  if (avisosVistos || !ST.authState.user || !ST.supabaseClient) return;
  avisosVistos = true;
  let avisos = [];
  try {
    const { data, error } = await ST.supabaseClient.rpc('mis_avisos_cuenta');
    if (error) return; // sin la 060
    avisos = data || [];
  } catch (e) { return; }
  if (!avisos.length) return;
  // Si bajaron la foto, el perfil en memoria todavía la tiene: se limpia
  if (avisos.some(a => a.tipo === 'foto_bajada') && ST.authState.profile?.avatar_tipo === 'foto') {
    ST.authState.profile.avatar_tipo = null; ST.authState.profile.avatar_valor = null; pintarAvatarHeader();
  }
  const dlg = document.createElement('dialog');
  dlg.className = 'nx-aviso-dlg';
  dlg.setAttribute('aria-labelledby', 'nx-aviso-tit');
  dlg.innerHTML = `
    <h2 id="nx-aviso-tit">${avisos.length === 1 ? 'Tenés un aviso de NEXOBRA' : `Tenés ${avisos.length} avisos de NEXOBRA`}</h2>
    ${avisos.map(a => `<p>${esc(a.texto)}<small>${esc(new Date(a.created_at).toLocaleDateString('es-AR'))}</small></p>`).join('')}
    <div class="nx-aviso-acc">
      <a class="casa-link" href="/terminos#foto-perfil" target="_blank" rel="noopener">Ver términos</a>
      <button type="button" class="btn-computo" data-ok autofocus>Entendido</button>
    </div>`;
  document.body.appendChild(dlg);
  const cerrar = () => {
    ST.supabaseClient.rpc('marcar_avisos_leidos', { p_ids: avisos.map(a => a.id) }).then(() => {}, () => {});
    dlg.close(); dlg.remove();
  };
  dlg.querySelector('[data-ok]').addEventListener('click', cerrar);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(); });
  dlg.showModal();
}

// ---------------------------------------------------------
// Factor K propio
// ---------------------------------------------------------
/** Mismo cálculo que computeKFactor de apu.js (copiado para no importar la Calculadora entera): K = (1+GG)(1+B)(1+IVA) + IIBB, 3 decimales. */
export function calcularK({ gastosGenerales, beneficio, iibb, iva } = {}) {
  const raw = [gastosGenerales, beneficio, iibb, iva];
  if (raw.some(v => v === null || v === undefined || v === '')) return null;
  const [gg, b, ii, iv] = raw.map(Number);
  if (![gg, b, ii, iv].every(n => Number.isFinite(n) && n >= 0)) return null;
  return Math.round(((1 + gg / 100) * (1 + b / 100) * (1 + iv / 100) + ii / 100) * 1000) / 1000;
}

/** Los 4 coeficientes guardados en el perfil, o null si falta alguno. */
export function miK() {
  const p = ST.authState.profile || {};
  const v = [p.k_gastos_generales, p.k_beneficio, p.k_iibb, p.k_iva];
  if (v.some(x => x === null || x === undefined || x === '')) return null;
  return { gastosGenerales: Number(p.k_gastos_generales), beneficio: Number(p.k_beneficio), iibb: Number(p.k_iibb), iva: Number(p.k_iva) };
}

export async function guardarMiK(k) {
  const uid = ST.authState.user?.id;
  const datos = k
    ? { k_gastos_generales: k.gastosGenerales, k_beneficio: k.beneficio, k_iibb: k.iibb, k_iva: k.iva }
    : { k_gastos_generales: null, k_beneficio: null, k_iibb: null, k_iva: null };
  const { error } = await ST.supabaseClient.from('profiles').update(datos).eq('id', uid);
  if (error) throw new Error(['PGRST204', '42703'].includes(error.code) ? 'Guardar tu Factor K todavía no está habilitado.' : error.code === '23514' ? 'Cada coeficiente va de 0 a 100 %.' : 'No se pudo guardar.');
  if (ST.authState.profile) Object.assign(ST.authState.profile, datos);
}

// ---------------------------------------------------------
// (02/12) Varios Factor K guardados (perfiles_k, migración 059). El predeterminado
// se copia también en profiles.k_* (es el que usa cada presupuesto nuevo).
// ---------------------------------------------------------
let kCache = null; // null = sin cargar; false = sin la 059
export async function listarK(forzar = false) {
  if (!ST.authState.user || !ST.supabaseClient) return [];
  if (kCache !== null && !forzar) return kCache || [];
  const { data, error } = await ST.supabaseClient.from('perfiles_k')
    .select('id, nombre, k_gastos_generales, k_beneficio, k_iibb, k_iva, predeterminado')
    .order('predeterminado', { ascending: false }).order('nombre');
  if (error) { kCache = ['PGRST205', '42P01', 'PGRST204'].includes(error.code) ? false : null; return []; }
  kCache = data || [];
  return kCache;
}
export const hayVariosK = () => kCache !== false;
export const kDeFila = (r) => ({ gastosGenerales: Number(r.k_gastos_generales), beneficio: Number(r.k_beneficio), iibb: Number(r.k_iibb), iva: Number(r.k_iva) });
/** Guarda (o pisa, si ya hay uno con ese nombre) un Factor K con nombre. */
export async function guardarKConNombre(nombre, k, { predeterminado = false } = {}) {
  nombre = String(nombre || '').trim().slice(0, 40);
  if (!nombre) throw new Error('Poné un nombre.');
  const lista = await listarK(true);
  if (kCache === false) throw new Error('Guardar varios Factor K todavía no está habilitado (falta una actualización del sitio).');
  const fila = { nombre, k_gastos_generales: k.gastosGenerales, k_beneficio: k.beneficio, k_iibb: k.iibb, k_iva: k.iva };
  const existe = lista.find(r => r.nombre.trim().toLowerCase() === nombre.toLowerCase());
  const q = existe
    ? ST.supabaseClient.from('perfiles_k').update(fila).eq('id', existe.id).select('id').single()
    : ST.supabaseClient.from('perfiles_k').insert(fila).select('id').single();
  const { data, error } = await q;
  if (error) throw new Error(/10 Factor K/.test(error.message || '') ? 'Podés guardar hasta 10 Factor K.' : error.code === '23514' ? 'Cada coeficiente va de 0 a 100 %.' : 'No se pudo guardar.');
  if (predeterminado || (!existe && !lista.length)) await marcarKPredeterminado(data.id);
  else if (existe && existe.predeterminado) await marcarKPredeterminado(existe.id);
  await listarK(true);
  return data.id;
}
export async function marcarKPredeterminado(id) {
  const { error } = await ST.supabaseClient.rpc('perfil_k_predeterminado', { p_id: id });
  if (error) throw new Error('No se pudo marcar como predeterminado.');
  const r = (await listarK(true)).find(x => x.id === id);
  if (r && ST.authState.profile) Object.assign(ST.authState.profile, { k_gastos_generales: r.k_gastos_generales, k_beneficio: r.k_beneficio, k_iibb: r.k_iibb, k_iva: r.k_iva });
}
export async function borrarK(id) {
  const lista = await listarK();
  const r = lista.find(x => x.id === id);
  const { error } = await ST.supabaseClient.from('perfiles_k').delete().eq('id', id);
  if (error) throw new Error('No se pudo borrar.');
  const resto = await listarK(true);
  // si era el predeterminado, el primero que queda pasa a serlo (o el perfil queda sin Factor K)
  if (r && r.predeterminado) {
    if (resto.length) await marcarKPredeterminado(resto[0].id);
    else await guardarMiK(null);
  }
}
