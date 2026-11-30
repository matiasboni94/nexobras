// js/lanzamiento.js — (30/11) Versión de prueba hasta el lanzamiento (enero 2027).
//  · Franja arriba de todo: "Versión de prueba · Lanzamos en enero de 2027" + "Avisame".
//    Se puede ocultar (vuelve a aparecer a los 3 días).
//  · Ventana "Avisame cuando lance": contacto, localidad y qué es. Se guarda con
//    rpc registrar_interesado (migración 049). La lista la ve el admin (panel-datos.js).
import * as ST from './state.js';

const CLAVE_OCULTA = 'nexobra_beta_oculta';
const TRES_DIAS = 3 * 864e5;
let abiertoEn = 0;
let origenActual = null;

function bannerOculto() {
  try { const t = Number(localStorage.getItem(CLAVE_OCULTA) || 0); return t && Date.now() - t < TRES_DIAS; } catch (e) { return false; }
}

export function initLanzamiento() {
  const banner = document.getElementById('beta-banner');
  if (banner) {
    banner.hidden = bannerOculto();
    banner.querySelector('[data-beta="cerrar"]')?.addEventListener('click', () => {
      banner.hidden = true;
      try { localStorage.setItem(CLAVE_OCULTA, String(Date.now())); } catch (e) { /* sin storage */ }
    });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-avisame]');
    if (b) { e.preventDefault(); abrirAvisame(b.dataset.avisame || 'sitio', b.dataset.avisameTipo || null); }
  });
  const modal = document.getElementById('avisame-modal');
  if (!modal) return;
  modal.querySelectorAll('[data-avisame-cerrar]').forEach(b => b.addEventListener('click', cerrarAvisame));
  document.getElementById('avisame-backdrop')?.addEventListener('click', cerrarAvisame);
  modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarAvisame(); });
  modal.querySelectorAll('input[name="avisame-tipo"]').forEach(r => r.addEventListener('change', mostrarRubro));
  document.getElementById('avisame-form')?.addEventListener('submit', enviar);
  document.getElementById('avisame-form')?.addEventListener('input', () => { const er = document.getElementById('avisame-error'); if (er) er.hidden = true; });
}

function mostrarRubro() {
  const tipo = document.querySelector('input[name="avisame-tipo"]:checked')?.value;
  const fila = document.getElementById('avisame-rubro-fila');
  if (fila) fila.hidden = !(tipo === 'oficio' || tipo === 'comercio' || tipo === 'profesional');
}

/** Abre "Avisame cuando lance". origen: dónde se tocó (banner, negocio…); tipo: preseleccionado. */
export function abrirAvisame(origen = 'sitio', tipo = null) {
  const modal = document.getElementById('avisame-modal');
  if (!modal) return;
  origenActual = String(origen || 'sitio').slice(0, 40);
  const form = document.getElementById('avisame-form');
  const ok = document.getElementById('avisame-ok');
  if (form) form.hidden = false;
  if (ok) ok.hidden = true;
  const err = document.getElementById('avisame-error');
  if (err) { err.hidden = true; err.textContent = ''; }
  if (tipo) { const r = modal.querySelector(`input[name="avisame-tipo"][value="${tipo}"]`); if (r) r.checked = true; }
  // Con cuenta, se completa lo que ya sabemos (su propio email y localidad).
  const c = document.getElementById('avisame-contacto');
  if (c && !c.value && ST.authState.user?.email) c.value = ST.authState.user.email;
  const l = document.getElementById('avisame-localidad');
  if (l && !l.value && ST.authState.profile?.locality) l.value = ST.authState.profile.locality;
  const n = document.getElementById('avisame-nombre');
  if (n && !n.value && ST.authState.profile?.full_name) n.value = ST.authState.profile.full_name;
  mostrarRubro();
  modal.classList.add('open');
  document.getElementById('avisame-backdrop')?.classList.add('open');
  document.body.style.overflow = 'hidden';
  abiertoEn = Date.now();
  setTimeout(() => modal.querySelector('input[name="avisame-tipo"]:checked, input[name="avisame-tipo"]')?.focus(), 60);
}

export function cerrarAvisame() {
  document.getElementById('avisame-modal')?.classList.remove('open');
  document.getElementById('avisame-backdrop')?.classList.remove('open');
  document.body.style.overflow = '';
}

async function enviar(e) {
  e.preventDefault();
  const err = document.getElementById('avisame-error');
  const btn = e.target.querySelector('button[type="submit"]');
  const mostrarError = (t) => { if (err) { err.textContent = t; err.hidden = false; } };
  if (err) err.hidden = true;
  const tipo = document.querySelector('input[name="avisame-tipo"]:checked')?.value;
  const contacto = document.getElementById('avisame-contacto')?.value.trim() || '';
  const localidad = document.getElementById('avisame-localidad')?.value.trim() || '';
  const nombre = document.getElementById('avisame-nombre')?.value.trim() || '';
  const rubroFila = document.getElementById('avisame-rubro-fila');
  const rubro = rubroFila && !rubroFila.hidden ? (document.getElementById('avisame-rubro')?.value.trim() || '') : '';
  if (!tipo) { mostrarError('Elegí qué sos.'); return; }
  if (localidad.length < 2) { mostrarError('Escribí tu localidad.'); return; }
  if (contacto.length < 5) { mostrarError('Dejanos un email o un WhatsApp.'); return; }
  // Robots: campo trampa completo, o todo completado en menos de 2 segundos.
  if (document.getElementById('avisame-web')?.value || Date.now() - abiertoEn < 2000) { mostrarError('No se pudo enviar. Probá de nuevo en unos segundos.'); return; }
  if (!ST.supabaseClient) { mostrarError('No hay conexión. Probá de nuevo en un rato.'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Enviando…'; }
  try {
    const { data, error } = await ST.supabaseClient.rpc('registrar_interesado', {
      p_contacto: contacto, p_tipo: tipo, p_localidad: localidad,
      p_nombre: nombre || null, p_rubro: rubro || null, p_origen: origenActual,
    });
    if (error) {
      const sinMigracion = ['PGRST202', '42883'].includes(error.code);
      mostrarError(sinMigracion ? 'Todavía no podemos guardar tu contacto. Escribinos desde Contacto y te avisamos.' : (error.message || 'No se pudo enviar.'));
      return;
    }
    document.getElementById('avisame-form').hidden = true;
    const ok = document.getElementById('avisame-ok');
    if (ok) {
      ok.querySelector('[data-avisame-ok-texto]').textContent = data === 'actualizado'
        ? 'Ya te teníamos anotado: actualizamos tus datos. Te avisamos cuando lancemos.'
        : 'Te avisamos cuando lancemos, en enero, o cuando NEXOBRA llegue a tu zona.';
      ok.hidden = false;
      ok.querySelector('button')?.focus();
    }
  } catch (ex) {
    mostrarError('No se pudo enviar. Revisá tu conexión.');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Avisame'; }
  }
}
