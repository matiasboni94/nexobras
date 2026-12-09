// (09/12) "Instalá NEXOBRA": la web se instala como app (PWA) en Android, Windows, Mac y iPhone.
// La app instalada abre nexobra.com.ar, así que se actualiza sola con cada versión publicada
// (sw.js con SW_VERSION nuevo): no hay que volver a descargar nada.
import * as ST from './state.js';

// Archivo de Android (APK) para bajar directo de la web. Mientras sea null, ese bloque no se muestra.
// Cuando Matías suba el APK a /descargas/, completar: { url: '/descargas/nexobra.apk', version: '1.0', mb: '1,5' }
const APK = null;

let diferido = null; // el evento beforeinstallprompt guardado para usarlo con el botón

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // sin el cartel automático del navegador: se instala desde el botón
  diferido = e;
  pintar();
});
window.addEventListener('appinstalled', () => {
  diferido = null;
  ST.showToast('¡Listo! NEXOBRA quedó instalada. La encontrás con su ícono.');
  pintar();
});

/** true si ya se está usando como app (instalada en el celular o la compu, o la app de Android). */
export function esApp() {
  try {
    if (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: window-controls-overlay)').matches) return true;
    if (window.navigator.standalone === true) return true; // iPhone
    if (sessionStorage.getItem('nexobra_twa') === '1') return true; // app de Android (TWA)
  } catch (err) { /* sin storage */ }
  return false;
}

/** 'iphone' | 'android' | 'windows' | 'mac' | 'otro' */
export function plataforma() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
  return 'otro';
}

function navegador() {
  const ua = navigator.userAgent || '';
  if (/Edg\//.test(ua)) return 'edge';
  if (/SamsungBrowser/i.test(ua)) return 'samsung';
  if (/Firefox|FxiOS/i.test(ua)) return 'firefox';
  if (/CriOS|Chrome\//.test(ua)) return 'chrome';
  if (/Safari/i.test(ua)) return 'safari';
  return 'otro';
}

export async function instalar() {
  if (!diferido) { pintar(); document.getElementById('app-pasos')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  diferido.prompt();
  try { await diferido.userChoice; } catch (err) { /* cancelado */ }
  diferido = null;
  pintar();
}

/** Estado de arriba de /app: ya instalada, botón de instalar o qué hacer en este navegador. */
export function pintar() {
  const box = document.getElementById('app-estado');
  if (!box) return;
  const p = plataforma(), nav = navegador();
  let html;
  if (esApp()) {
    html = `<p class="app-estado-ok"><strong>Ya estás usando la app.</strong> Se actualiza sola: cuando haya una versión nueva te aparece un aviso para recargar.</p>`;
  } else if (diferido) {
    html = `<button type="button" class="btn-computo app-btn-instalar" data-app-instalar>Instalar NEXOBRA</button>
      <p class="app-estado-nota">Gratis. Queda con su ícono ${p === 'windows' || p === 'mac' ? 'en el menú de inicio y la barra de tareas' : 'en la pantalla de inicio'}, a pantalla completa.</p>`;
  } else if (p === 'iphone') {
    html = nav === 'safari'
      ? `<p class="app-estado-nota"><strong>En iPhone se instala desde Safari:</strong> tocá el botón Compartir y después «Agregar a inicio». Los pasos están abajo.</p>`
      : `<p class="app-estado-nota"><strong>En iPhone se instala desde Safari.</strong> Abrí nexobra.com.ar en Safari y seguí los pasos de abajo.</p>`;
  } else if (nav === 'firefox' && p !== 'android') {
    html = `<p class="app-estado-nota"><strong>Firefox no instala apps web en la compu.</strong> Abrí nexobra.com.ar en Edge o Chrome y vas a ver el botón para instalar.</p>`;
  } else {
    html = `<p class="app-estado-nota"><strong>Si no ves el botón de instalar,</strong> usá el menú del navegador: los pasos para tu equipo están abajo.</p>`;
  }
  box.innerHTML = html;
  // Resaltar los pasos del equipo que se está usando
  document.querySelectorAll('.app-plat[data-plat]').forEach(el => el.classList.toggle('app-plat-actual', el.dataset.plat === (p === 'mac' ? 'windows' : p)));
  const apk = document.getElementById('app-apk');
  if (apk) {
    apk.hidden = !APK;
    if (APK) {
      const a = apk.querySelector('a');
      if (a) { a.href = APK.url; a.textContent = `Descargar el archivo para Android${APK.mb ? ` (${APK.mb} MB)` : ''}`; }
    }
  }
}

export function initInstalar() {
  document.documentElement.classList.toggle('es-app', esApp());
  document.addEventListener('click', (e) => { if (e.target.closest('[data-app-instalar]')) { e.preventDefault(); instalar(); } });
}
