// NEXOBRA - auth.js

import * as Computo from './computo.js';
import * as MapModule from './map.js';
import * as Provider from './provider.js';
import * as ST from './state.js';
import * as Perfil from './perfil.js'; // (01/12) foto o avatar en el encabezado
import * as Ver from './verificacion.js'; // (01/12) verificación del perfil y plan (migración 054)

  // -------------------------------------------------------------------------
  // (01/12) Anti-bots en el ingreso y el registro: Cloudflare Turnstile.
  // Se activa solo si supabase-config.js trae turnstileSiteKey. La clave
  // secreta va en Supabase (Authentication → Attack Protection → CAPTCHA,
  // proveedor Turnstile). Primero se publica la web con la clave del sitio y
  // DESPUÉS se prende en Supabase; al revés, nadie puede ingresar.
  // -------------------------------------------------------------------------
  const captcha = { cargando: null, ids: {}, tokens: {} };
  function captchaKey() { return (window.NEXOBRA_SUPABASE && window.NEXOBRA_SUPABASE.turnstileSiteKey) || ''; }
  function cargarTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (captcha.cargando) return captcha.cargando;
    captcha.cargando = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => { captcha.cargando = null; reject(new Error('No se pudo cargar el control anti-bots.')); };
      document.head.appendChild(s);
    });
    return captcha.cargando;
  }
  async function prepararCaptcha(cual) {
    const key = captchaKey();
    const el = document.getElementById(cual + '-captcha');
    if (!key || !el) return;
    el.hidden = false;
    try {
      const ts = await cargarTurnstile();
      if (captcha.ids[cual] !== undefined) return;
      captcha.ids[cual] = ts.render(el, {
        sitekey: key, language: 'es', theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
        callback: (t) => { captcha.tokens[cual] = t; },
        'expired-callback': () => { captcha.tokens[cual] = null; },
        'error-callback': () => { captcha.tokens[cual] = null; },
      });
    } catch (err) { showAuthError(err.message); }
  }
  /** Token para mandar a Supabase (undefined si Turnstile no está configurado). */
  function tokenCaptcha(cual) {
    if (!captchaKey()) return undefined;
    return captcha.tokens[cual] || null;
  }
  /** Los tokens sirven una sola vez: después de cada intento se pide otro. */
  function reiniciarCaptcha(cual) {
    captcha.tokens[cual] = null;
    if (window.turnstile && captcha.ids[cual] !== undefined) { try { window.turnstile.reset(captcha.ids[cual]); } catch (err) { /* nada */ } }
  }

  export function openAuthModal() {
    hideAuthMessages();
    ST.authModal.classList.add('open');
    ST.authModalBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    prepararCaptcha('login');
    prepararCaptcha('register');
  }

  /**
   * (17/11) "Sumá tu negocio" (encabezado, menú del celular, pie): sin cuenta
   * abre el registro con "Soy proveedor" ya elegido; con cuenta de proveedor
   * (o admin) va a "Mi Proveedor"; con cuenta común abre "Mi Perfil", que
   * tiene el botón "Convertirme en proveedor".
   */
  export function startProviderSignup() {
    ST.logEvent('provider_cta', 'Sumá tu negocio');
    if (!ST.authState.user) {
      showAuthTab('register');
      const radio = document.querySelector('input[name="register-role"][value="materiales"]');
      if (radio) radio.checked = true;
      openAuthModal();
      return;
    }
    const role = ST.authState.profile && ST.authState.profile.role;
    if (role === 'provider' || role === 'admin') {
      window.nexoBraApp.switchView('provider');
      return;
    }
    openProfileModal();
  }

  export function closeAuthModal() {
    ST.authModal.classList.remove('open');
    ST.authModalBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  export function showAuthTab(tab) {
    hideAuthMessages();
    const isLogin = tab === 'login';
    ST.authTabLogin.classList.toggle('active', isLogin);
    ST.authTabRegister.classList.toggle('active', !isLogin);
    ST.authFormLogin.style.display = isLogin ? 'flex' : 'none';
    ST.authFormRegister.style.display = isLogin ? 'none' : 'flex';
  }

  export function showAuthError(message) {
    ST.authInfoMsg.style.display = 'none';
    ST.authErrorMsg.textContent = message;
    ST.authErrorMsg.style.display = 'block';
  }

  export function showAuthInfo(message) {
    ST.authErrorMsg.style.display = 'none';
    ST.authInfoMsg.textContent = message;
    ST.authInfoMsg.style.display = 'block';
  }

  export function hideAuthMessages() {
    ST.authErrorMsg.style.display = 'none';
    ST.authInfoMsg.style.display = 'none';
  }

  /** Traduce los mensajes de error más comunes de Supabase Auth al español. */
  export function translateAuthError(message) {
    const map = {
      'Invalid login credentials': 'Email o contraseña incorrectos.',
      'User already registered': 'Ya existe una cuenta con ese email. Probá ingresar en vez de registrarte.',
      'Password should be at least 6 characters': 'La contraseña debe tener al menos 6 caracteres.',
      'Email not confirmed': 'Todavía no confirmaste tu email. Revisá tu casilla de correo.',
      // (21/12) cuenta bloqueada desde Admin › Usuarios y cuentas (migración 086)
      'User is banned': 'Tu cuenta está suspendida. Si creés que es un error, escribinos a contacto@nexobra.com.ar.'
    };
    // (01/12) Turnstile: el token venció o falta
    if (/captcha/i.test(message || '')) return 'No pudimos confirmar que no sos un robot. Completá el control de nuevo y volvé a intentar.';
    return map[message] || message;
  }

  export async function refreshAuthUI() {
    if (!ST.supabaseClient) return;
    const { data: { session } } = await ST.supabaseClient.auth.getSession();
    ST.authState.user = session?.user || null;
    ST.authState.profile = null;

    if (ST.authState.user) {
      // (01/12) avatar y Factor K propio (migración 052); sin la 052, las columnas de antes
      const COLS = 'full_name, public_nickname, role, phone, locality, matricula, rubro_habitual, role_confirmed, referral_source';
      let { data: profile, error: profErr } = await ST.supabaseClient
        .from('profiles')
        .select(COLS + ', avatar_tipo, avatar_valor, k_gastos_generales, k_beneficio, k_iibb, k_iva')
        .eq('id', ST.authState.user.id)
        .single();
      if (profErr && profErr.code !== 'PGRST116') {
        ({ data: profile } = await ST.supabaseClient.from('profiles').select(COLS).eq('id', ST.authState.user.id).single());
      }
      ST.authState.profile = profile || null;
      Ver.cargarEstado(true); // (01/12) verificación y plan, sin esperar
      window.nexoBraApp?.actualizarSaludo?.(); // (26/11) "Hola, {nombre}" apenas llega el perfil

      const nombre = (profile?.full_name || '').trim() || ST.authState.user.email;
      ST.authHeaderLabel.textContent = nombre.length > 18 ? nombre.slice(0, 16) + '…' : nombre;
      Perfil.pintarAvatarHeader();
      Perfil.mostrarAvisosCuenta(); // (02/12) ej. "bajamos tu foto" (migración 060)
      // (01/12) Si la Calculadora ya estaba abierta, toma el Factor K propio en cuanto llega el perfil
      window.nexoBraApp?.aplicarMiKPorDefecto?.();

      Provider.updateProviderNavVisibility();
      window.nexoBraApp?.actualizarNavAdmin?.(); // (26/11) carga admin.js solo si es admin
      MapModule.loadFavoriteIds();
      MapModule.loadAlertIds();
      MapModule.loadOfferSubscriptionIds();
      // (18/11) Si venía de "Reclamá tu negocio" sin cuenta, se le abre el formulario al volver.
      setTimeout(() => MapModule.resumePendingProviderClaim(), 300);
      // (18/11) Borrador de Costo por m² (solo admin): si entró directo a /costo-m2, se dibuja cuando llega el perfil.
      if (ST.state.currentView === 'costo-m2') window.nexoBraApp?.loadCostoM2View?.();
      // (24/11) Pedí presupuesto: recarga pedidos y ficha con la sesión nueva.
      window.nexoBraApp?.onTrabajosAuthChange?.();
      // (08/12) Recargar /admin o /mi-proveedor: al abrir la página el perfil todavía no había llegado y
      // se mandaba al inicio. Con el perfil ya cargado, se vuelve a esa vista.
      const ruta = window.location.pathname;
      if (ruta === '/admin' && profile?.role === 'admin' && ST.state.currentView !== 'admin') window.nexoBraApp?.switchView?.('admin');
      if (ruta === '/mi-proveedor' && Provider.isProvider() && ST.state.currentView !== 'provider') window.nexoBraApp?.switchView?.('provider');

      // (16/11, auditoría 12/11 falla 8) "¿Cómo nos conociste?" para TODAS
      // las cuentas, no solo las que se registran con email:
      //  - Si se registró con email y el dato quedó en los metadatos de la
      //    cuenta (confirmación por mail, o la carrera entre este refresco y
      //    el UPDATE de handleRegister), se copia solo al perfil, sin preguntar.
      //  - Si entró con Google por primera vez (role_confirmed = false), se
      //    pregunta junto con el rol, obligatorio.
      //  - Cuentas que ya existían sin el dato: se pregunta una vez, con
      //    "Ahora no" para saltearlo (queda guardado en este navegador).
      if (profile) {
        const metaReferral = ST.authState.user.user_metadata?.referral_source;
        if (!profile.referral_source && metaReferral) {
          const { error: refError } = await ST.supabaseClient.from('profiles').update({ referral_source: metaReferral }).eq('id', ST.authState.user.id);
          if (!refError) profile.referral_source = metaReferral;
        }
        const needsRole = profile.role_confirmed === false;
        const needsReferral = !profile.referral_source && !isReferralSkipped(ST.authState.user.id);
        // (24/11) Con la migración 046, la primera vez se abre "Mi cuenta"
        // (perfil, datos y avisos) en vez del cartel de rol. Sin la 046, sigue
        // el cartel de siempre.
        const pendiente = await window.nexoBraApp?.cuentaPendiente?.();
        if (pendiente === true) window.nexoBraApp?.abrirConfiguracionInicial?.();
        else if (pendiente !== false && (needsRole || needsReferral)) openRoleModal({ needsRole, needsReferral });
        if (ST.state.currentView === 'cuenta') window.nexoBraApp?.loadCuentaView?.();
      }
    } else {
      Ver.olvidarEstado();
      ST.authHeaderLabel.textContent = 'Ingresar';
      Perfil.pintarAvatarHeader();
    }
    // (24/11-f) Color, menú e inicio según el perfil (sin sesión: vista común)
    await window.nexoBraApp?.aplicarModo?.();
  }

  export async function handleLogin(e) {
    e.preventDefault();
    hideAuthMessages();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn = document.getElementById('btn-submit-login');
    const captchaToken = tokenCaptcha('login');
    if (captchaToken === null) { showAuthError('Completá el control "No soy un robot" y volvé a tocar Ingresar.'); return; }
    btn.disabled = true;
    btn.textContent = 'Ingresando...';

    const { error } = await ST.supabaseClient.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined });
    reiniciarCaptcha('login');

    btn.disabled = false;
    btn.textContent = 'Ingresar';

    if (error) {
      showAuthError(translateAuthError(error.message));
      return;
    }
    await refreshAuthUI();
    closeAuthModal();
    ST.showToast('¡Bienvenido de nuevo!');
  }

  export async function handleRegister(e) {
    e.preventDefault();
    hideAuthMessages();
    const fullName = document.getElementById('register-name').value.trim();
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value;
    // (08/12) Se elige el tipo de cuenta (usuario, oficio, profesional o comercio). El rol de la base
    // sale de ahí: comercio = provider; el resto = user (oficio y profesional suman la ficha después).
    const tipo = document.querySelector('input[name="register-role"]:checked')?.value || 'particular';
    const role = tipo === 'materiales' ? 'provider' : 'user';
    const referralSource = document.getElementById('register-referral-source').value;
    const btn = document.getElementById('btn-submit-register');
    const captchaToken = tokenCaptcha('register');
    if (captchaToken === null) { showAuthError('Completá el control "No soy un robot" y volvé a tocar Crear cuenta.'); return; }
    btn.disabled = true;
    btn.textContent = 'Creando cuenta...';
    ST.logEvent('signup_start', 'email');

    const { data, error } = await ST.supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, role, perfil_inicial: tipo, referral_source: referralSource || null }, ...(captchaToken ? { captchaToken } : {}) }
    });
    reiniciarCaptcha('register');

    btn.disabled = false;
    btn.textContent = 'Crear cuenta';

    if (error) {
      showAuthError(translateAuthError(error.message));
      return;
    }

    ST.logEvent('signup', 'email');
    if (data.session) {
      // Confirmación de email desactivada en el proyecto: queda logueado directo.
      // "Cómo nos conociste" (06/11) se guarda con un UPDATE directo en vez de
      // confiar en que el trigger handle_new_user() (no trackeado en ninguna
      // migración, ver advertencia #21/#29) lea este campo de los metadatos --
      // mismo patrón ya usado en becomeProvider()/handleProfileSubmit() más
      // abajo, no hace falta tocar esa función para nada.
      if (referralSource) {
        await ST.supabaseClient.from('profiles').update({ referral_source: referralSource }).eq('id', data.session.user.id);
      }
      await refreshAuthUI();
      closeAuthModal();
      ST.showToast('¡Cuenta creada! Ya estás dentro.');
    } else {
      // Confirmación de email activada: falta que confirme desde el correo.
      showAuthInfo('¡Listo! Te mandamos un email para confirmar tu cuenta. Una vez confirmado, ya podés ingresar.');
      ST.authFormRegister.reset();
    }
  }

  export async function handleForgotPassword() {
    hideAuthMessages();
    const email = document.getElementById('login-email').value.trim();
    if (!email) {
      showAuthError('Escribí tu email arriba primero y volvé a tocar "Olvidé mi contraseña".');
      return;
    }
    const captchaToken = tokenCaptcha('login');
    if (captchaToken === null) { showAuthError('Completá el control "No soy un robot" y volvé a tocar "Olvidé mi contraseña".'); return; }
    const { error } = await ST.supabaseClient.auth.resetPasswordForEmail(email, captchaToken ? { captchaToken } : undefined);
    reiniciarCaptcha('login');
    if (error) {
      showAuthError(translateAuthError(error.message));
      return;
    }
    showAuthInfo('Te mandamos un email con instrucciones para reestablecer tu contraseña.');
  }

  export async function handleGoogleAuth() {
    hideAuthMessages();
    // Para el embudo del tablero: solo cuenta como "empezó a registrarse" si
    // tocó Google con la pestaña Registrarme abierta (el mismo botón se usa
    // para ingresar a una cuenta que ya existe).
    if (ST.authFormRegister && ST.authFormRegister.style.display !== 'none') ST.logEvent('signup_start', 'google');
    const { error } = await ST.supabaseClient.auth.signInWithOAuth({ provider: 'google' });
    if (error) {
      showAuthError('El login con Google no está disponible todavía. Probá con email y contraseña.');
    }
  }

  export async function handleLogout() {
    if (!ST.supabaseClient) return;
    await ST.supabaseClient.auth.signOut();
    ST.authState.user = null;
    ST.authState.profile = null;
    ST.authDropdown.style.display = 'none';
    ST.computationState.currentId = null;
    Computo.updateComputationNameUI();
    await refreshAuthUI();
    ST.showToast('Cerraste sesión.');
  }

  export function setupAuthListeners() {
    if (!ST.supabaseClient) {
      if (ST.btnOpenAuthModal) ST.btnOpenAuthModal.style.display = 'none';
      return;
    }

    ST.btnOpenAuthModal.addEventListener('click', () => {
      if (ST.authState.user) {
        ST.authDropdown.style.display = ST.authDropdown.style.display === 'none' ? 'block' : 'none';
      } else {
        showAuthTab('login');
        openAuthModal();
      }
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.auth-header-wrapper')) ST.authDropdown.style.display = 'none';
    });

    ST.authModalCloseBtn.addEventListener('click', closeAuthModal);
    ST.authModalBackdrop.addEventListener('click', closeAuthModal);
    ST.authTabLogin.addEventListener('click', () => showAuthTab('login'));
    ST.authTabRegister.addEventListener('click', () => showAuthTab('register'));
    ST.authFormLogin.addEventListener('submit', handleLogin);
    ST.authFormRegister.addEventListener('submit', handleRegister);
    ST.btnForgotPassword.addEventListener('click', handleForgotPassword);
    ST.btnGoogleAuth.addEventListener('click', handleGoogleAuth);
    ST.btnLogout.addEventListener('click', handleLogout);

    ST.supabaseClient.auth.onAuthStateChange(() => { refreshAuthUI(); });
    refreshAuthUI();
  }

  // --- PERFIL (Fase B) ---
  export function openProfileModal() {
    if (!ST.authState.user) return;
    // (01/12) "Mi perfil" pasó a ser una página (/mi-cuenta, js/cuenta.js). La ventana vieja queda sin usar.
    ST.authDropdown.style.display = 'none';
    if (window.nexoBraApp?.switchView) { window.nexoBraApp.switchView('cuenta'); return; }
    ST.profileErrorMsg.style.display = 'none';
    ST.profileInfoMsg.style.display = 'none';
    document.getElementById('profile-full-name').value = ST.authState.profile?.full_name || '';
    document.getElementById('profile-email').value = ST.authState.user.email || '';
    document.getElementById('profile-phone').value = ST.authState.profile?.phone || '';
    document.getElementById('profile-locality').value = ST.authState.profile?.locality || '';
    document.getElementById('profile-matricula').value = ST.authState.profile?.matricula || '';
    document.getElementById('profile-nickname').value = ST.authState.profile?.public_nickname || '';
    document.getElementById('profile-rubro').value = ST.authState.profile?.rubro_habitual || '';

    // Solo se ofrece "convertirse en proveedor" a cuentas que hoy son
    // usuario común -- si ya es proveedor o admin, no tiene sentido mostrarlo.
    const becomeProviderSection = document.getElementById('profile-become-provider-section');
    if (becomeProviderSection) {
      becomeProviderSection.style.display = ST.authState.profile?.role === 'user' ? 'block' : 'none';
    }

    ST.profileModal.classList.add('open');
    ST.profileModalBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    ST.authDropdown.style.display = 'none';
  }

  export function closeProfileModal() {
    ST.profileModal.classList.remove('open');
    ST.profileModalBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  /**
   * Un usuario común pide convertirse en proveedor, desde su propio
   * perfil -- no hace falta que un admin lo apruebe para este paso: lo
   * único que hace es desbloquearle el acceso al panel "Mi Proveedor".
   * La aprobación real sigue pasando después, cuando complete sus datos
   * comerciales (verification_status), igual que siempre.
   */
  export async function becomeProvider() {
    if (!ST.authState.user) return;
    const btn = document.getElementById('btn-become-provider');
    if (btn) { btn.disabled = true; btn.textContent = 'Un momento...'; }

    // (24/11) Desde la 042 el rol no se cambia con un UPDATE directo: se usa
    // perfil_elegir_rol (046). Sin la 046 se intenta como antes.
    let { error } = await ST.supabaseClient.rpc('perfil_elegir_rol', { p_rol: 'provider' });
    if (error && (error.code === 'PGRST202' || error.code === '42883')) {
      ({ error } = await ST.supabaseClient.from('profiles').update({ role: 'provider' }).eq('id', ST.authState.user.id));
    }

    if (error) {
      ST.showToast('No se pudo hacer el cambio: ' + error.message);
      if (btn) { btn.disabled = false; btn.textContent = 'Convertirme en proveedor'; }
      return;
    }

    ST.authState.profile.role = 'provider';
    document.getElementById('profile-become-provider-section').style.display = 'none';
    Provider.updateProviderNavVisibility();
    ST.showToast('¡Listo! Ya tenés acceso a "Mi Proveedor" en el menú.');
    closeProfileModal();
  }

  export async function handleProfileSubmit(e) {
    e.preventDefault();
    if (!ST.authState.user) return;
    const btn = document.getElementById('btn-submit-profile');
    btn.disabled = true;
    btn.textContent = 'Guardando...';

    const { error } = await ST.supabaseClient
      .from('profiles')
      .update({
        full_name: document.getElementById('profile-full-name').value.trim(),
        public_nickname: document.getElementById('profile-nickname').value.trim() || null,
        phone: document.getElementById('profile-phone').value.trim() || null,
        locality: document.getElementById('profile-locality').value.trim() || null,
        matricula: document.getElementById('profile-matricula').value.trim() || null,
        rubro_habitual: document.getElementById('profile-rubro').value.trim() || null
      })
      .eq('id', ST.authState.user.id);

    btn.disabled = false;
    btn.textContent = 'Guardar cambios';

    if (error) {
      ST.profileErrorMsg.textContent = 'No se pudo guardar: ' + error.message;
      ST.profileErrorMsg.style.display = 'block';
      return;
    }

    await refreshAuthUI();
    ST.profileInfoMsg.textContent = 'Perfil actualizado.';
    ST.profileInfoMsg.style.display = 'block';
    ST.showToast('Perfil actualizado.');
  }

  export function setupProfileListeners() {
    if (!ST.supabaseClient) return;
    ST.btnOpenProfile.addEventListener('click', openProfileModal);
    ST.profileModalCloseBtn.addEventListener('click', closeProfileModal);
    ST.profileModalBackdrop.addEventListener('click', closeProfileModal);
    ST.profileForm.addEventListener('submit', handleProfileSubmit);
    const btnBecomeProvider = document.getElementById('btn-become-provider');
    if (btnBecomeProvider) btnBecomeProvider.addEventListener('click', becomeProvider);
  }

  // --- ELEGIR ROL (solo la primera vez que se entra por Google) ---
  // El registro manual ya pregunta el rol en el propio formulario. Google no
  // permite mandar ese dato antes de redirigir, así que se lo preguntamos acá
  // apenas vuelve con sesión, una única vez (profiles.role_confirmed lo controla).
  let onboardingMode = { needsRole: true, needsReferral: true };

  function referralSkipKey(userId) { return `nexobra_ref_skip_${userId}`; }
  function isReferralSkipped(userId) {
    try { return localStorage.getItem(referralSkipKey(userId)) === '1'; } catch (err) { return false; }
  }

  export function openRoleModal(mode = { needsRole: true, needsReferral: true }) {
    onboardingMode = mode;
    const roleBlock = document.getElementById('onboarding-role-block');
    const referralBlock = document.getElementById('onboarding-referral-block');
    const referralSelect = document.getElementById('onboarding-referral-source');
    const skipBtn = document.getElementById('btn-skip-onboarding');
    const title = document.getElementById('modal-role-title');
    if (roleBlock) roleBlock.style.display = mode.needsRole ? '' : 'none';
    if (referralBlock) referralBlock.style.display = mode.needsReferral ? '' : 'none';
    if (referralSelect) referralSelect.required = !!mode.needsReferral;
    // Solo se puede saltear cuando es la pregunta suelta a una cuenta que ya
    // existía; en el primer ingreso con Google el rol hace falta igual.
    if (skipBtn) skipBtn.style.display = mode.needsRole ? 'none' : '';
    if (title) title.textContent = mode.needsRole ? '¡Bienvenido a NEXOBRA!' : 'Una pregunta rápida';
    ST.roleErrorMsg.style.display = 'none';
    ST.roleModal.classList.add('open');
    ST.roleModalBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  export function closeRoleModal() {
    ST.roleModal.classList.remove('open');
    ST.roleModalBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  export async function handleRoleSubmit(e) {
    e.preventDefault();
    const update = {};
    if (onboardingMode.needsRole) {
      update.role = document.querySelector('input[name="onboarding-role"]:checked').value;
      update.role_confirmed = true;
    }
    if (onboardingMode.needsReferral) {
      const referral = document.getElementById('onboarding-referral-source').value;
      if (!referral) {
        ST.roleErrorMsg.textContent = 'Elegí cómo nos conociste para seguir.';
        ST.roleErrorMsg.style.display = 'block';
        return;
      }
      update.referral_source = referral;
    }
    const btn = document.getElementById('btn-submit-role');
    btn.disabled = true;
    btn.textContent = 'Guardando...';

    // (24/11) El rol va por perfil_elegir_rol (046); el resto, por UPDATE.
    let error = null;
    if (update.role) {
      ({ error } = await ST.supabaseClient.rpc('perfil_elegir_rol', { p_rol: update.role }));
      if (!error) delete update.role;
      else if (error.code === 'PGRST202' || error.code === '42883') error = null; // sin la 046: va todo junto como antes
    }
    if (!error) ({ error } = await ST.supabaseClient.from('profiles').update(update).eq('id', ST.authState.user.id));

    btn.disabled = false;
    btn.textContent = 'Continuar';

    if (error) {
      ST.roleErrorMsg.textContent = 'No se pudo guardar: ' + error.message;
      ST.roleErrorMsg.style.display = 'block';
      return;
    }

    if (onboardingMode.needsRole) ST.logEvent('signup', 'google');
    closeRoleModal();
    await refreshAuthUI();
    ST.showToast(onboardingMode.needsRole ? '¡Listo! Ya podés usar NEXOBRA.' : '¡Gracias!');
  }

  export function skipOnboardingQuestion() {
    if (ST.authState.user) {
      try { localStorage.setItem(referralSkipKey(ST.authState.user.id), '1'); } catch (err) { /* sin localStorage: se vuelve a preguntar la próxima vez */ }
    }
    closeRoleModal();
  }

  export function setupRoleListeners() {
    if (!ST.supabaseClient) return;
    ST.roleForm.addEventListener('submit', handleRoleSubmit);
    const skipBtn = document.getElementById('btn-skip-onboarding');
    if (skipBtn) skipBtn.addEventListener('click', skipOnboardingQuestion);
    // A propósito NO se cierra clickeando el backdrop: es un paso obligatorio
    // la primera vez, para no dejar perfiles a medio configurar.
  }

  // --- MIS PRESUPUESTOS (Fase B) ---
  // El cómputo sigue viviendo en ST.state.computoCart y localStorage mientras se edita
  // (igual que antes). Lo nuevo es que, si hay sesión iniciada, se puede además
  // guardar/actualizar como una fila en "computations" + "computation_items".
