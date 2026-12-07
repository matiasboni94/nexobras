// NEXOBRA - push.js
// ============================================================================
// (07/12) Notificaciones push: avisos en el celular o la compu aunque la página
// esté cerrada. Solo para lo que la persona pide:
//  - 'pedidos': al prestador, cuando un vecino publica un pedido de su rubro;
//  - 'mis_trabajos': al vecino cuando le llega una oferta (y al prestador cuando lo eligen).
// El permiso se pide recién cuando la persona toca el botón, después de explicarle
// para qué es. Base de datos: migración 068 (push_suscripciones, push_suscribir).
// La clave pública VAPID va acá; la privada es un secreto de la función send-avisos.
// ============================================================================
import * as ST from './state.js';

export const VAPID_PUBLICA = 'BK6OMrZd46V8tielq6BKPAoh9TPbuFfvjlkRCXNeVbzLx8g4i_lM4bgWbc_9AwGD4_oGzJVNPd3dXDSP4Nqiv40';

const enIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent || '');
const instalada = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

/** ¿Este navegador puede recibir push? */
export function soportado() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** Texto para cuando no se puede (por ejemplo, iPhone sin agregar a la pantalla de inicio). */
export function motivoNoSoportado() {
  if (enIOS() && !instalada()) return 'En iPhone, primero agregá NEXOBRA a la pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ahí.';
  return 'Este navegador no permite notificaciones.';
}

/** 'no' (no soportado) | 'bloqueado' | 'activo' | 'inactivo' */
export async function estado() {
  if (!soportado()) return 'no';
  if (Notification.permission === 'denied') return 'bloqueado';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'activo' : 'inactivo';
  } catch (e) { return 'inactivo'; }
}

function claveBytes(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

/**
 * Pide el permiso (el navegador muestra su cartel), suscribe este dispositivo y lo guarda.
 * para: 'pedidos' | 'mis_trabajos'. Devuelve { ok, motivo }.
 */
export async function activar(para = 'pedidos') {
  if (!ST.authState.user) return { ok: false, motivo: 'Iniciá sesión para activar los avisos.' };
  if (!soportado()) return { ok: false, motivo: motivoNoSoportado() };
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') {
    return { ok: false, motivo: permiso === 'denied' ? 'Bloqueaste las notificaciones. Para activarlas, habilitalas para nexoobra.com.ar en la configuración del navegador.' : 'No diste el permiso.' };
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(VAPID_PUBLICA) });
    const j = sub.toJSON();
    const { error } = await ST.supabaseClient.rpc('push_suscribir', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_para: para });
    if (error) return { ok: false, motivo: /push_suscribir/.test(error.message || '') ? 'Falta correr la migración 068.' : ST.friendlyError(error, 'activar los avisos') };
    return { ok: true };
  } catch (e) {
    return { ok: false, motivo: 'No se pudo activar en este dispositivo. Probá de nuevo más tarde.' };
  }
}

/** Apaga un tipo de aviso (sigue suscripto para el otro). */
export async function desactivar(para) {
  if (!ST.authState.user) return;
  await ST.supabaseClient.rpc('push_desuscribir', { p_endpoint: null, p_para: para });
}
