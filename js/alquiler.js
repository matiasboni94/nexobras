// NEXOBRA - alquiler.js
// ============================================================================
// (07/12, V02) Sección "Alquiler de equipos" (/alquiler-de-equipos): contenedores,
// volquetes, retroexcavadoras, baños químicos, camionetas... con el precio de
// referencia y los precios de los comercios que alquilan, por hora, día, semana o
// mes. Cada comercio dice cuántas horas es su "día" (8 por defecto) y, con checks,
// si el precio es puesto en obra, con operador, con combustible o si pide depósito.
// Base de datos: migración 069 (alquiler_ofertas).
// ============================================================================
import * as Pricing from './pricing.js';
import * as ST from './state.js';

const esc = (t) => ST.escapeHtml(String(t ?? ''));
const money = (n) => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const PERIODO = { hora: 'por hora', dia: 'por día', semana: 'por semana', mes: 'por mes' };
const COND = { puesto_en_obra: 'Puesto en obra', operador: 'Con operador', combustible: 'Con combustible', deposito: 'Pide depósito' };
const S = { ofertas: null, error: '', filtro: '' };
let listo = false;

export async function loadAlquilerView() {
 const root = document.getElementById('alquiler-root');
 if (!root) return;
 if (!listo) {
 listo = true;
 root.addEventListener('input', (e) => { if (e.target.dataset.alqBuscar) { S.filtro = e.target.value; pintarLista(); } });
 root.addEventListener('click', (e) => { const b = e.target.closest('[data-alq]'); if (!b) return; if (b.dataset.alq === 'sumate') document.getElementById('directory-btn-sumate')?.click(); });
 }
 render();
 if (S.ofertas === null && ST.supabaseClient) {
 const { data, error } = await ST.supabaseClient.rpc('alquiler_ofertas');
 if (error) { S.ofertas = []; S.error = /alquiler_ofertas/.test(error.message || '') ? '' : 'No se pudieron cargar los precios de los comercios.'; }
 else S.ofertas = data || [];
 render();
 }
}

function equipos() {
 const lista = (typeof NEXOBRA_DATA !== 'undefined' ? NEXOBRA_DATA : []).filter(m => m.rubro === 'Alquiler');
 const q = ST.normalizeText ? ST.normalizeText(S.filtro) : S.filtro.toLowerCase();
 return q ? lista.filter(m => (ST.normalizeText ? ST.normalizeText(m.denominacion) : m.denominacion.toLowerCase()).includes(q)) : lista;
}

function tarjeta(m) {
 let ref = 0;
 try { ref = Pricing.getReferencePrice(m, 'venta').currentPrice; } catch (e) { /* sin precio */ }
 const ofs = (S.ofertas || []).filter(o => o.material_id === m.id);
 const filas = ofs.map(o => {
 const conds = (o.condiciones || []).map(c => `<span class="alq-chip${c === 'puesto_en_obra' ? ' ok' : ''}">${esc(COND[c] || c)}</span>`).join('')
 + ((o.condiciones || []).includes('puesto_en_obra') ? '' : '<span class="alq-chip">Flete a coordinar</span>');
 const porHora = o.periodo === 'dia' && Number(o.horas_dia) > 0 ? ` <small>(${o.horas_dia} h · ≈ ${money(o.amount / o.horas_dia)} por hora)</small>` : '';
 return `<li class="alq-oferta">
 <div><a href="/proveedor/${encodeURIComponent(o.slug)}" class="alq-comercio">${esc(o.comercio)}</a><small class="alq-muted">${esc(o.localidad || '')}</small></div>
 <div class="alq-precio"><b>${money(o.amount)}</b> ${esc(PERIODO[o.periodo] || '')}${porHora}</div>
 <div class="alq-chips">${conds}</div>
 </li>`;
 }).join('');
 return `<article class="alq-card">
 <header><h3>${esc(m.denominacion)}</h3><span class="alq-cat">${esc(m.categoria || m.subcategoria || '')}</span></header>
 ${ref > 0 ? `<p class="alq-ref">Referencia NEXOBRA: <b>${money(ref)}</b> ${esc(PERIODO[periodoDe(m.unidadVenta)] || 'por ' + (m.unidadVenta || 'unidad'))}</p>` : ''}
 ${filas ? `<ul class="alq-ofertas">${filas}</ul>` : '<p class="alq-muted">Todavía no hay comercios con precio para este equipo.</p>'}
 </article>`;
}
function periodoDe(u) { u = String(u || '').toLowerCase(); return u.startsWith('h') ? 'hora' : u.startsWith('sem') ? 'semana' : u.startsWith('mes') ? 'mes' : 'dia'; }

function pintarLista() {
 const el = document.getElementById('alq-lista');
 if (!el) return;
 const eqs = equipos();
 el.innerHTML = eqs.length ? eqs.map(tarjeta).join('') : '<p class="alq-muted">No encontramos ese equipo.</p>';
}

function render() {
 const root = document.getElementById('alquiler-root');
 if (!root) return;
 const nCom = new Set((S.ofertas || []).map(o => o.slug)).size;
 root.innerHTML = `
 <div class="alq-head">
 <h2 class="catalog-title">Alquiler de equipos</h2>
 <p class="catalog-subtitle">Contenedores, volquetes, retroexcavadoras, baños químicos, camionetas y más, con los precios de los comercios de la zona${nCom ? ` (${nCom} ${nCom === 1 ? 'comercio' : 'comercios'})` : ''}.</p>
 </div>
 <div class="nx-aviso nx-aviso-info nx-aviso-chico" role="note"><div><b>Cómo leer los precios.</b> Recomendamos que los comercios carguen el precio <b>puesto en obra</b>; el resto (traslados largos, horas extra, depósito) se coordina con cada uno. Para NEXOBRA un día son 8 horas, salvo que el comercio diga otra cosa (por ejemplo, un volquete se cuenta por 24 h).</div></div>
 ${S.error ? `<p class="trb-aviso">${esc(S.error)}</p>` : ''}
 <input type="search" class="trb-q alq-buscar" data-alq-buscar="1" value="${esc(S.filtro)}" placeholder="Buscá un equipo: contenedor, retroexcavadora, baño químico…" aria-label="Buscar equipo">
 <div id="alq-lista" class="alq-lista">${S.ofertas === null ? '<p class="alq-muted">Cargando precios…</p>' : ''}</div>
 <div class="trb-cta alq-cta"><div><b>¿Alquilás equipos?</b><span>Sumá tu negocio gratis y cargá tus precios por hora, día, semana o mes.</span></div><button type="button" class="btn-computo" data-alq="sumate">Sumá tu negocio</button></div>`;
 if (S.ofertas !== null) pintarLista();
}
