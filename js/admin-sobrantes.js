// =========================================================
// admin-sobrantes.js — (17/12) Admin: sobrantes en revisión (migración 080)
// =========================================================
// Publicaciones pausadas por 3 reportes: ver los motivos y volver a publicar
// (limpia los reportes) o darlas de baja. Se carga solo al abrir la página.
import * as ST from './state.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));

export async function cargarSobrantesAdmin() {
  const root = document.getElementById('admin-sobrantes-root');
  if (!root) return;
  if (!root.dataset.listo) { root.dataset.listo = '1'; root.addEventListener('click', onClick); }
  root.innerHTML = '<p class="qr-cargando">Cargando…</p>';
  const [{ data, error }, { data: reps }] = await Promise.all([
    ST.supabaseClient.from('sobrantes').select('*').or('situacion.eq.pausado,reportes.gt.0').order('reportes', { ascending: false }),
    ST.supabaseClient.from('sobrante_reportes').select('sobrante_id, motivo, created_at'),
  ]);
  if (error) { root.innerHTML = `<p class="qr-error">${/sobrantes/i.test(error.message) ? 'Falta correr la migración 080 (Sobrantes).' : esc(error.message)}</p>`; return; }
  const motivos = new Map();
  (reps || []).forEach(r => { if (!motivos.has(r.sobrante_id)) motivos.set(r.sobrante_id, []); if (r.motivo) motivos.get(r.sobrante_id).push(r.motivo); });
  const { count } = await ST.supabaseClient.from('sobrantes').select('id', { count: 'exact', head: true }).eq('situacion', 'activo').gt('vence', new Date().toISOString());
  root.innerHTML = `<p class="admin-dash-note"><strong>${count || 0}</strong> sobrantes publicados ahora. Con 3 reportes de personas distintas una publicación se pausa sola y aparece acá.</p>
    ${(data || []).length ? (data || []).map(s => `<article class="anu-fila">
      <div class="anu-datos">
        <p><strong>${esc(s.titulo)}</strong> · ${esc(s.situacion === 'pausado' ? 'En revisión (pausada)' : 'Publicada')} · ${s.reportes} reporte${s.reportes === 1 ? '' : 's'}</p>
        ${s.texto ? `<p>${esc(s.texto)}</p>` : ''}
        <p>${esc(s.barrio ? s.barrio + ' · ' : '')}${esc(s.localidad)} · WhatsApp ${esc(s.whatsapp)}</p>
        ${(motivos.get(s.id) || []).length ? `<p>Motivos: ${(motivos.get(s.id) || []).map(esc).join(' · ')}</p>` : ''}
        <div class="anu-botones">
          <button type="button" class="btn-computo" data-sob-adm="publicar" data-id="${esc(s.id)}">Está bien: volver a publicar</button>
          <button type="button" class="btn-action-drawer" data-sob-adm="baja" data-id="${esc(s.id)}">Dar de baja</button>
        </div>
      </div></article>`).join('') : '<p>No hay publicaciones reportadas.</p>'}`;
}

async function onClick(e) {
  const b = e.target.closest('[data-sob-adm]');
  if (!b) return;
  if (b.dataset.sobAdm === 'baja' && !confirm('¿Dar de baja esta publicación? Se borra.')) return;
  const { error } = await ST.supabaseClient.rpc('admin_sobrante_resolver', { p_id: b.dataset.id, p_publicar: b.dataset.sobAdm === 'publicar' });
  if (error) { ST.showToast(error.message); return; }
  ST.showToast(b.dataset.sobAdm === 'publicar' ? 'Publicada de nuevo.' : 'Dada de baja.');
  cargarSobrantesAdmin();
}
