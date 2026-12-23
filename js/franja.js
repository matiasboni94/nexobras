// =========================================================
// franja.js — (14/12, Ronda 1) Franja rotativa del inicio
// =========================================================
// Debajo de las 3 tarjetas fijas del inicio (no las reemplaza). Hasta 5 avisos
// (RPC anuncios_vigentes, migración 073): propios de NEXOBRA, de instituciones
// y, cuando se habilite la monetización, pagos (marcados "Publicidad").
// Accesible: botones de 44 px, puntos, Pausar, se detiene con el mouse encima o
// con el foco adentro, y no rota sola si la persona pidió menos movimiento.
// Cuenta vistas (una por aviso y por visita) y clics (RPC anuncio_contar).
// Si falta la migración o Supabase no responde, muestra los avisos propios de abajo.
// =========================================================
import * as ST from './state.js';
import * as Img from './imagenes.js';

const ROTA_CADA_MS = 8000;
const esc = (t) => ST.escapeHtml(String(t ?? ''));

const P = (d) => `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONOS = {
  presupuesto: P('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><path d="M14 3v6h6"></path><path d="M8 13h8M8 17h5"></path>'),
  calculadora: P('<rect x="5" y="2.5" width="14" height="19" rx="2"></rect><path d="M8 6.5h8"></path><path d="M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h.01M16 18h.01"></path>'),
  oficios: P('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"></path>'),
  precios: P('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"></path><circle cx="7.5" cy="7.5" r="1.5"></circle>'),
  sobrantes: P('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"></path><path d="M3 21v-5h5"></path>'),
  casa: P('<path d="M3 11l9-7 9 7"></path><path d="M5 10v10h14V10"></path><path d="M10 20v-6h4v6"></path>'),
  institucion: P('<path d="M3 21h18"></path><path d="M4 10h16"></path><path d="M12 3l9 5H3z"></path><path d="M6 10v8M10 10v8M14 10v8M18 10v8"></path>'),
  megafono: P('<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"></path><path d="M16.5 8.5a5 5 0 0 1 0 7"></path><path d="M19 6a8.5 8.5 0 0 1 0 12"></path>'),
};

// Los mismos 4 que siembra la migración 073: se usan si todavía no corrió o si Supabase no responde
const PROPIOS = [
  { id: null, tipo: 'propio', titulo: 'Pedí presupuesto a oficios de la zona', texto: 'Contá qué necesitás hacer y te mandan precio por WhatsApp.', boton: 'Pedir presupuesto', destino: '/pedi-presupuesto', icono: 'presupuesto' },
  { id: null, tipo: 'propio', titulo: 'Calculá los materiales de tu obra', texto: 'Elegí el trabajo y la medida: te dice qué comprar y cuánto sale.', boton: 'Abrir la Calculadora', destino: '/calculadora-de-obra', icono: 'calculadora' },
  { id: null, tipo: 'propio', titulo: 'Encontrá quién te haga el trabajo', texto: 'Albañiles, electricistas, plomeros y profesionales cerca tuyo.', boton: 'Ver oficios', destino: '/proveedores?tipo=oficios', icono: 'oficios' },
  { id: null, tipo: 'propio', titulo: 'Publicitá tu comercio acá', texto: 'Aparecé en el inicio de NEXOBRA para la gente de tu zona.', boton: 'Escribinos', destino: '/contacto?asunto=publicidad', icono: 'megafono' },
];

let avisos = [];
let actual = 0;
let timer = null;
let turno = 0;
let pausadoPorUsuario = false;
let pausadoPorHover = false;
const vistasContadas = new Set();

function menosMovimiento() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}

function contar(a, tipo) {
  if (!a || !a.id || !ST.supabaseClient) return;
  if (tipo === 'vista') {
    if (vistasContadas.has(a.id)) return;
    vistasContadas.add(a.id);
    try { const k = 'nx-fr-v-' + a.id; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (e) { /* sin storage: una por carga */ }
  }
  ST.supabaseClient.rpc('anuncio_contar', { p_id: a.id, p_tipo: tipo }).then(() => {}, () => {});
}

/** Rótulo de arriba: deja claro de quién es cada aviso (los pagos dicen "Publicidad"). */
export function rotulo(a) {
  if (a.tipo === 'pago') return `Publicidad${a.anunciante ? ' · ' + a.anunciante : ''}`;
  if (a.tipo === 'institucional') return a.anunciante ? `Con el apoyo de ${a.anunciante}` : 'Institucional';
  return 'NEXOBRA';
}

/** (23/12) ¿Compu o celular? Mismo corte que el CSS de la franja (640 px). */
function versionBanner() {
  try { return window.matchMedia('(max-width:640px)').matches ? 'cel' : 'pc'; } catch (e) { return 'pc'; }
}

/** (23/12, migración 088) Aviso tipo banner: video MP4 en loop, sin sonido, a todo el ancho.
 *  Con "reducir movimiento" no arranca solo: queda el primer cuadro. */
function bannerHtml(a, externo, rel, forzar) {
  const v = forzar === 'cel' || forzar === 'pc' ? forzar : versionBanner();
  const src = Img.urlBanner(a, v);
  const usada = v === 'cel' ? (a.banner_cel_v ? 'cel' : 'pc') : (a.banner_pc_v ? 'pc' : 'cel');
  const quieto = menosMovimiento();
  const chip = a.tipo === 'pago' || a.tipo === 'institucional' ? `<span class="franja-banner-chip">${esc(rotulo(a))}</span>` : '';
  // (23/12, v137) Con "reducir movimiento" el video queda quieto, pero se puede reproducir a mano
  const play = quieto ? `<button type="button" class="franja-play" aria-pressed="false">${ICONO_PLAY}<span>Reproducir</span></button>` : '';
  return `<div class="franja-banner-caja"><a class="franja-aviso franja-banner franja-banner-${usada}" href="${esc(a.destino || '/')}"${externo ? ` target="_blank" rel="${rel}"` : ''} data-franja-destino="${esc(a.destino || '/')}">
    <video class="franja-video" src="${esc(src)}${quieto ? '#t=0.1' : ''}" muted playsinline${a.banner_una_vez ? '' : ' loop'} preload="${quieto ? 'metadata' : 'auto'}"${quieto ? '' : ' autoplay'} aria-hidden="true" tabindex="-1" disablepictureinpicture></video>
    ${chip}
    <span class="sr-only">${esc(rotulo(a))}: ${esc(a.titulo)}${a.texto ? '. ' + esc(a.texto) : ''}${externo ? ' (se abre en otra pestaña)' : ''}</span>
  </a>${play}</div>`;
}

const ICONO_PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"></path></svg>';
const ICONO_PAUSA = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"></path></svg>';

// Botón Reproducir/Pausar del banner (también sirve en la vista previa del admin)
if (typeof document !== 'undefined' && !window.__nxFranjaPlay) {
  window.__nxFranjaPlay = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.franja-play');
    if (!b) return;
    e.preventDefault();
    const v = b.parentElement && b.parentElement.querySelector('video');
    if (!v) return;
    const pintarBoton = () => {
      const anda = !v.paused && !v.ended;
      b.setAttribute('aria-pressed', String(anda));
      b.innerHTML = anda ? `${ICONO_PAUSA}<span>Pausar</span>` : `${ICONO_PLAY}<span>Reproducir</span>`;
    };
    if (!v.dataset.nxPlay) {
      v.dataset.nxPlay = '1';
      v.addEventListener('pause', pintarBoton);
      v.addEventListener('play', pintarBoton);
      v.addEventListener('ended', pintarBoton);
    }
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      v.play().catch(() => {});
    } else v.pause();
  });
}

/** HTML de un aviso (también lo usa la vista previa del admin). */
export function avisoHtml(a, opciones = {}) {
  const externo = /^https:\/\//i.test(a.destino || '');
  if (a.formato === 'banner' && (a.banner_pc_v || a.banner_cel_v)) {
    return bannerHtml(a, externo, externo ? (a.tipo === 'pago' ? 'sponsored noopener' : 'noopener') : '', opciones.version);
  }
  const logo = Img.urlAnuncio(a);
  const estilo = a.tipo === 'pago' || a.icono === 'megafono' ? 'oscuro' : a.tipo === 'institucional' ? 'inst' : 'propio';
  const marca = logo
    ? `<img class="franja-logo" src="${logo}" alt="" width="64" height="64" loading="lazy" decoding="async">`
    : `<span class="franja-icono franja-icono-${estilo}" aria-hidden="true">${ICONOS[a.icono] || ICONOS.casa}</span>`;
  const rel = externo ? (a.tipo === 'pago' ? 'sponsored noopener' : 'noopener') : '';
  return `<a class="franja-aviso" href="${esc(a.destino || '/')}"${externo ? ` target="_blank" rel="${rel}"` : ''} data-franja-destino="${esc(a.destino || '/')}">
    ${marca}
    <span class="franja-txt">
      <span class="franja-rotulo">${esc(rotulo(a))}</span>
      <strong class="franja-titulo">${esc(a.titulo)}</strong>
      ${a.texto ? `<span class="franja-desc">${esc(a.texto)}</span>` : ''}
    </span>
    <span class="franja-ir">${esc(a.boton || 'Ver más')}${externo ? '<span class="sr-only"> (se abre en otra pestaña)</span>' : ''} <span aria-hidden="true">→</span></span>
  </a>`;
}

function visible(root) {
  return !document.hidden && root.offsetParent !== null;
}

function pintar(root, foco = false) {
  const a = avisos[actual];
  const marco = root.querySelector('.franja-marco');
  marco.innerHTML = avisoHtml(a);
  marco.setAttribute('aria-label', `Aviso ${actual + 1} de ${avisos.length}`);
  root.querySelectorAll('.franja-punto').forEach((b, i) => {
    if (i === actual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  if (visible(root)) contar(a, 'vista');
  if (foco) marco.querySelector('a')?.focus();
}

function ir(root, i, foco = false) {
  actual = (i + avisos.length) % avisos.length;
  pintar(root, foco);
}

function rotando() { return !pausadoPorUsuario && !pausadoPorHover; }

/** (23/12, migración 089) Cuánto queda cada aviso: su duracion_s (3 a 30) o 8 s. */
function duracionMs(a) {
  const s = Number(a && a.duracion_s);
  return s >= 3 && s <= 30 ? s * 1000 : ROTA_CADA_MS;
}

function programar(root) {
  clearTimeout(timer);
  timer = null;
  const mio = ++turno;
  const pausa = root.querySelector('.franja-pausa');
  if (pausa) {
    pausa.setAttribute('aria-pressed', pausadoPorUsuario ? 'true' : 'false');
    pausa.querySelector('span').textContent = pausadoPorUsuario ? 'Pasar solos' : 'Pausar';
  }
  root.querySelector('.franja-marco').setAttribute('aria-live', rotando() ? 'off' : 'polite');
  if (avisos.length < 2 || !rotando()) return;
  // Cada aviso tiene su tiempo. En un banner se empieza a contar cuando el video arranca de verdad
  // (si tarda en cargar no se corta antes de terminar); si no arranca en 2 s, se cuenta igual.
  const espera = duracionMs(avisos[actual]);
  const arrancar = () => {
    if (mio !== turno || timer) return;
    timer = setTimeout(() => {
      if (mio !== turno) return;
      timer = null;
      if (visible(root)) ir(root, actual + 1);
      programar(root);
    }, espera);
  };
  const vid = root.querySelector('.franja-marco video');
  if (vid && vid.paused && vid.currentTime === 0) {
    vid.addEventListener('playing', arrancar, { once: true });
    setTimeout(arrancar, 2000);
  } else arrancar();
}

function armar(root) {
  root.innerHTML = `
    <div class="franja-caja">
      <button type="button" class="franja-flecha" data-franja="ant" aria-label="Aviso anterior"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"></path></svg></button>
      <div class="franja-marco" role="group" aria-roledescription="aviso"></div>
      <button type="button" class="franja-flecha" data-franja="sig" aria-label="Aviso siguiente"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg></button>
    </div>
    <div class="franja-controles">
      ${avisos.map((a, i) => `<button type="button" class="franja-punto" data-franja-i="${i}" aria-label="Ver aviso ${i + 1}: ${esc(a.titulo)}"></button>`).join('')}
      <button type="button" class="franja-pausa" aria-pressed="false"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 5v14M15 5v14"></path></svg><span>Pausar</span></button>
    </div>`;
  if (avisos.length < 2) {
    root.querySelectorAll('.franja-flecha, .franja-controles').forEach(el => { el.hidden = true; });
    // (23/12) Sin flechas, el aviso ocupa todo el ancho (antes caía en la columna de 44 px de la flecha)
    root.querySelector('.franja-caja').classList.add('franja-sola');
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && b.dataset.franja === 'ant') { ir(root, actual - 1); pausadoPorUsuario = true; programar(root); return; }
    if (b && b.dataset.franja === 'sig') { ir(root, actual + 1); pausadoPorUsuario = true; programar(root); return; }
    if (b && b.dataset.franjaI) { ir(root, Number(b.dataset.franjaI)); pausadoPorUsuario = true; programar(root); return; }
    if (b && b.classList.contains('franja-pausa')) { pausadoPorUsuario = !pausadoPorUsuario; programar(root); return; }
    const a = e.target.closest('a.franja-aviso');
    if (!a) return;
    contar(avisos[actual], 'clic');
    const destino = a.dataset.franjaDestino || '';
    if (destino.startsWith('/') && !(e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1)) {
      if (window.nexoBraApp && window.nexoBraApp.irARuta && window.nexoBraApp.irARuta(destino)) e.preventDefault();
    }
  });
  root.addEventListener('mouseenter', () => { pausadoPorHover = true; programar(root); });
  root.addEventListener('mouseleave', () => { pausadoPorHover = false; programar(root); });
  root.addEventListener('focusin', () => { pausadoPorHover = true; programar(root); });
  root.addEventListener('focusout', (e) => { if (!root.contains(e.relatedTarget)) { pausadoPorHover = false; programar(root); } });

  // Deslizar con el dedo (celular)
  let x0 = null;
  root.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) { ir(root, actual + (dx < 0 ? 1 : -1)); pausadoPorUsuario = true; programar(root); }
  }, { passive: true });

  document.addEventListener('visibilitychange', () => { if (!document.hidden && visible(root)) contar(avisos[actual], 'vista'); });
}

export async function iniciar() {
  const root = document.getElementById('franja-inicio');
  if (!root || root.dataset.lista) return;
  root.dataset.lista = '1';
  let lista = null;
  if (ST.supabaseClient) {
    try {
      const { data, error } = await ST.supabaseClient.rpc('anuncios_vigentes', { p_lugar: 'inicio' });
      if (!error && Array.isArray(data)) lista = data;
    } catch (e) { /* sin la migración 073: los propios */ }
  }
  avisos = (lista && lista.length ? lista : PROPIOS).slice(0, 5);
  if (!avisos.length) return;
  actual = 0;
  pausadoPorUsuario = menosMovimiento();
  armar(root);
  root.hidden = false;
  pintar(root);
  programar(root);
}
