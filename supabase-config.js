/*
 * Configuración local de NEXOBRA.
 * Pegá acá los dos valores del diálogo Connect de Supabase.
 */
window.NEXOBRA_SUPABASE = {
  url: 'https://ibwqkfdfyfdmteheacjz.supabase.co',
  publishableKey: 'sb_publishable_3-UVWAW7oH2NVTd-I5A-aw_Q-BQi67_',
  // (01/12) Cloudflare Turnstile (anti-bots en ingreso y registro). Pegá acá la "Site Key".
  // Vacía = sin control. La "Secret Key" va en Supabase, y se prende DESPUÉS de publicar esto.
  turnstileSiteKey: '0x4AAAAAAGbl-JoyV5gEmFnt'
};
