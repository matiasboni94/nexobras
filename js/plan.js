// js/plan.js — Plan de obra de la Calculadora (02/12)
// - Agrupa las tareas del presupuesto en ETAPAS (por rubro, y por nombre en algunos casos).
// - Duración de cada etapa = horas de mano de obra de sus APU ÷ (personas × 8 h).
// - Precedencias: plantilla por etapa (fin → comienzo, con espera en días), editable.
// - Camino crítico (CPM): fechas tempranas y tardías, holgura.
// - Restricciones por etapa: las 7 condiciones de Koskela (Last Planner, versión liviana).
// - Compras por semana: los materiales de cada etapa, a pedir una semana antes.
// Lo usa js/apu.js: resumen por etapas en "Mi presupuesto" y el paso 4 "Plan de obra".
import * as ST from './state.js';

// ---------------------------------------------------------------------------
// Plantilla de etapas (orden, rubros y precedencias por defecto). A validar por Matías.
// ---------------------------------------------------------------------------
export const ETAPAS = [
  { k: 'prelim', n: 'Preliminares y movimiento de suelo', rubros: ['Preliminares y limpieza', 'Movimiento de suelo'], pre: [] },
  { k: 'fund', n: 'Fundaciones', rubros: ['Fundaciones'], pre: [['prelim', 0]] },
  { k: 'muros', n: 'Muros y estructura', rubros: ['Muros y tabiques', 'Aislaciones', 'Construcción en seco'], pre: [['fund', 0]] },
  { k: 'techo', n: 'Techo', rubros: ['Techos, losas y cielorrasos'], pre: [['muros', 3]] },
  { k: 'inst', n: 'Instalaciones', rubros: ['Instalación eléctrica', 'Instalación sanitaria', 'Instalación de gas', 'Desagües pluviales', 'Ayudas de gremio'], pre: [['muros', 0]] },
  { k: 'contra', n: 'Contrapisos y carpetas', rubros: [], pre: [['inst', 0]] },
  { k: 'revoq', n: 'Revoques', rubros: ['Revoques'], pre: [['techo', 0], ['inst', 0]] },
  { k: 'cielo', n: 'Cielorrasos', rubros: [], pre: [['techo', 0], ['inst', 0]] },
  { k: 'pisos', n: 'Pisos y revestimientos', rubros: ['Contrapisos y pisos', 'Revestimientos'], pre: [['revoq', 0], ['contra', 2]] },
  { k: 'abert', n: 'Aberturas', rubros: ['Aberturas'], pre: [['revoq', 0]] },
  { k: 'pint', n: 'Pinturas', rubros: ['Pinturas'], pre: [['pisos', 0], ['abert', 0], ['cielo', 0]] },
  { k: 'equip', n: 'Equipamiento y muebles', rubros: ['Equipamiento', 'Muebles fijos'], pre: [['pisos', 0]] },
  { k: 'ext', n: 'Exteriores', rubros: ['Exteriores'], pre: [['techo', 0]] },
  { k: 'otras', n: 'Otras tareas', rubros: [], pre: [['fund', 0]] },
  { k: 'limp', n: 'Limpieza final', rubros: [], pre: [['pint', 0], ['equip', 0], ['ext', 0], ['otras', 0]] }
];
const POR_K = Object.fromEntries(ETAPAS.map(e => [e.k, e]));

/** Etapa de una tarea: primero por el nombre (casos que el rubro mezcla), después por el rubro. */
export function etapaDe(nombre, rubro) {
  const n = String(nombre || '').toLowerCase();
  if (/limpieza (final|de obra|peri[oó]dica)/.test(n)) return 'limp';
  if (/cielorraso/.test(n)) return 'cielo';
  if (/contrapiso|carpeta/.test(n)) return 'contra';
  const e = ETAPAS.find(x => x.rubros.includes(rubro));
  return e ? e.k : 'otras';
}

// Las 7 condiciones (flujos de Koskela) que tienen que estar liberadas para arrancar
export const FLUJOS = [
  ['previa', 'Tarea previa', 'La anterior está terminada'],
  ['espacio', 'Espacio', 'Frente de trabajo libre'],
  ['mo', 'Mano de obra', 'Cuadrilla confirmada'],
  ['equipos', 'Equipos', 'Herramientas y equipos en obra'],
  ['materiales', 'Materiales', 'Materiales en obra'],
  ['info', 'Información', 'Planos y definiciones al día'],
  ['clima', 'Condiciones externas', 'Clima y permisos en orden']
];

// Feriados nacionales inamovibles + carnaval y viernes santo (2026-2027). Los trasladables no están: a validar.
const FERIADOS = new Set([
  '2026-12-08', '2026-12-25', '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-24', '2027-03-26', '2027-04-02',
  '2027-05-01', '2027-05-25', '2027-06-20', '2027-07-09', '2027-12-08', '2027-12-25', '2028-01-01'
]);

// ---------------------------------------------------------------------------
// Configuración del plan (se guarda con el presupuesto: apu_user_budgets.plan, migración 058)
// ---------------------------------------------------------------------------
const CLAVE = 'nexobra_apu_plan';
export function planVacio() {
  return { v: 1, inicio: proximoLunes(), cuadrilla: 2, feriados: true, act: {}, rest: {} };
}
export function leerPlanLocal() {
  try { const p = JSON.parse(localStorage.getItem(CLAVE) || 'null'); return p && p.v === 1 ? { ...planVacio(), ...p } : planVacio(); } catch (e) { return planVacio(); }
}
export function guardarPlanLocal(p) { try { localStorage.setItem(CLAVE, JSON.stringify(p)); } catch (e) { /* sin storage */ } }
function proximoLunes() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return iso(d);
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const desdeIso = (s) => { const [y, m, d] = String(s || '').split('-').map(Number); return y ? new Date(y, m - 1, d) : null; };

// ---------------------------------------------------------------------------
// Cálculo
// ---------------------------------------------------------------------------
/**
 * Arma el plan a partir del desglose del presupuesto (calcBudgetBreakdown().perItem) y la configuración.
 * consolidar(entries) → lista de materiales consolidados de esas tareas (la de apu.js, para comprar en envases).
 */
export function calcularPlan(perItem, cfg, consolidar) {
  const grupos = {};
  perItem.forEach(entry => {
    const it = entry.item;
    if (it.item_kind === 'material' || it.item_kind === 'mano_obra_suelta' || it.item_kind === 'loose') return;
    const k = etapaDe(it.task_nombre_snapshot, it.task_rubro_snapshot);
    const horas = (entry.lineas || []).filter(l => l.tipo === 'mano_obra').reduce((t, l) => t + (Number(l.cantidadNecesaria) || 0), 0);
    (grupos[k] = grupos[k] || { tareas: [], entries: [], horas: 0, costo: 0 });
    grupos[k].tareas.push({ n: it.task_nombre_snapshot, horas, cant: it.quantity, un: it.task_unidad_snapshot });
    grupos[k].entries.push(entry);
    grupos[k].horas += horas; grupos[k].costo += entry.total || 0;
  });
  const presentes = ETAPAS.filter(e => grupos[e.k]);
  const esta = new Set(presentes.map(e => e.k));
  // precedencias: las de la plantilla; si una etapa no está, se heredan las suyas (para no cortar la cadena)
  const plantilla = (k, vistos = new Set()) => {
    const out = [];
    (POR_K[k]?.pre || []).forEach(([p, lag]) => {
      if (vistos.has(p)) return; vistos.add(p);
      if (esta.has(p)) out.push([p, lag]); else plantilla(p, vistos).forEach(([q, l2]) => out.push([q, lag + l2]));
    });
    const m = {}; out.forEach(([p, l]) => { m[p] = Math.max(m[p] ?? -1, l); });
    return Object.entries(m);
  };
  const acts = presentes.map(e => {
    const o = cfg.act[e.k] || {};
    const g = grupos[e.k];
    const personas = Math.max(1, Number(o.cuadrilla) || Number(cfg.cuadrilla) || 2);
    const auto = g.horas > 0 ? Math.max(1, Math.ceil(g.horas / (personas * 8) - 1e-9)) : 1;
    const dur = Number(o.dur) > 0 ? Math.round(Number(o.dur)) : auto;
    const pre = (Array.isArray(o.pre) ? o.pre : plantilla(e.k)).filter(([p]) => esta.has(p) && p !== e.k).map(([p, l]) => [p, Math.max(0, Math.round(Number(l) || 0))]);
    return { k: e.k, n: e.n, tareas: g.tareas, entries: g.entries, horas: g.horas, costo: g.costo, personas, auto, d: dur, durManual: Number(o.dur) > 0, pre, preManual: Array.isArray(o.pre) };
  });
  // orden topológico (si hay un ciclo, se corta la precedencia que lo cierra)
  const porK = Object.fromEntries(acts.map(a => [a.k, a]));
  const orden = [], estado = {};
  const visitar = (a) => {
    if (estado[a.k] === 2) return; if (estado[a.k] === 1) return 'ciclo';
    estado[a.k] = 1;
    a.pre = a.pre.filter(([p]) => visitar(porK[p]) !== 'ciclo');
    estado[a.k] = 2; orden.push(a);
  };
  acts.forEach(visitar);
  orden.forEach(a => { a.es = a.pre.reduce((m, [p, lag]) => Math.max(m, porK[p].ef + lag), 0); a.ef = a.es + a.d; });
  const fin = acts.length ? Math.max(...acts.map(a => a.ef)) : 0;
  orden.slice().reverse().forEach(a => {
    const suc = acts.filter(x => x.pre.some(([p]) => p === a.k));
    a.lf = suc.length ? Math.min(...suc.map(x => x.ls - x.pre.find(([p]) => p === a.k)[1])) : fin;
    a.ls = a.lf - a.d; a.hol = a.ls - a.es; a.crit = a.hol === 0;
  });
  // fechas hábiles
  const inicio = desdeIso(cfg.inicio) || desdeIso(proximoLunes());
  const habil = (d) => d.getDay() !== 0 && d.getDay() !== 6 && !(cfg.feriados && FERIADOS.has(iso(d)));
  const cache = [];
  const fecha = (n) => { // fecha del día hábil n (0 = primero)
    if (cache[n]) return cache[n];
    const d = new Date(inicio); while (!habil(d)) d.setDate(d.getDate() + 1);
    let i = 0; while (i < n) { d.setDate(d.getDate() + 1); if (habil(d)) i++; }
    return (cache[n] = new Date(d));
  };
  acts.forEach(a => { a.ini = fecha(a.es); a.fin = fecha(Math.max(a.es, a.ef - 1)); });
  // restricciones
  acts.forEach(a => {
    const r = cfg.rest[a.k] || {};
    a.flujos = FLUJOS.map(([k, n, ok]) => ({ k, n, ok, libre: !!r[k] }));
    a.pend = a.flujos.filter(f => !f.libre).length;
  });
  // compras: materiales de cada etapa, a pedir 5 días hábiles antes de que arranque
  const compras = {};
  if (consolidar) acts.forEach(a => {
    const sem = Math.max(0, Math.floor((a.es - 5) / 5));
    consolidar(a.entries).forEach(m => { (compras[sem] = compras[sem] || []).push({ ...m, etapa: a.n }); });
  });
  return {
    acts: orden.sort((x, y) => x.es - y.es || ETAPAS.findIndex(e => e.k === x.k) - ETAPAS.findIndex(e => e.k === y.k)),
    fin, semanas: Math.ceil(fin / 5), inicio: fecha(0), finFecha: fin ? fecha(fin - 1) : fecha(0),
    compras: Object.keys(compras).map(Number).sort((a, b) => a - b).map(w => ({ w, desde: fecha(w * 5), items: compras[w] })),
    fecha
  };
}

// ---------------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------------
const esc = (s) => ST.escapeHtml(String(s ?? ''));
const corta = (d) => d ? d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }).replace('.', '') : '';
const larga = (d) => d ? d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '') : '';
const pct = (x, fin) => (fin ? x / fin * 100 : 0).toFixed(2) + '%';

/** Resumen por etapas (Mi presupuesto y PDF): barras por etapa, sin edición. */
export function resumenHtml(P) {
  if (!P.acts.length) return '';
  return `
  <div class="plan-resumen">
    <div class="plan-resumen-head">
      <span><b>${P.fin} días hábiles</b> · unas ${P.semanas} semanas · ${esc(larga(P.inicio))} → ${esc(larga(P.finFecha))}</span>
      <button type="button" class="apu-link-btn" data-apu-goto="plan">Ver y ajustar el plan →</button>
    </div>
    <div class="plan-mini" role="img" aria-label="Plan de obra por etapas">
      ${P.acts.map(a => `<div class="plan-mini-fila"><span>${esc(a.n)}</span><i><em class="${a.crit ? 'crit' : ''}" style="left:${pct(a.es, P.fin)};width:${pct(Math.max(a.d, 0.6), P.fin)}"></em></i><b>${a.d} d</b></div>`).join('')}
    </div>
    <p class="plan-nota">Orientativo: días = horas de mano de obra de las APU ÷ (personas × 8 h). En rojo, las etapas que si se atrasan atrasan la obra.</p>
  </div>`;
}

/** Paso 4: el plan completo. */
export function completoHtml(P, cfg, ui) {
  if (!P.acts.length) return `<div class="computo-empty-state"><p>Agregá tareas al presupuesto para armar el plan de obra.</p><button type="button" class="btn-computo" data-apu-goto="agregar">Agregar tareas</button></div>`;
  const sel = P.acts.find(a => a.k === ui.sel) || P.acts.find(a => a.pend) || P.acts[0];
  const tab = ui.tab || 'gantt';
  const proximas = P.acts.filter(a => a.es < 15);
  const abiertas = proximas.reduce((t, a) => t + a.pend, 0);
  // encabezado de semanas: si son muchas, una marca cada 2, 4 u 8 semanas
  const paso = P.semanas <= 12 ? 1 : P.semanas <= 24 ? 2 : P.semanas <= 48 ? 4 : 8;
  const semanas = Array.from({ length: Math.ceil(P.semanas / paso) }, (_, j) => { const i = j * paso; return `<span style="left:${pct(i * 5, P.fin)};width:${pct(Math.min(5 * paso, P.fin - i * 5), P.fin)}">${paso === 1 ? 'Sem ' : 'S'}${i + 1}</span>`; }).join('');
  const visibles = P.acts.filter(a => !ui.soloCritico || a.crit);
  const tabBtn = (k, n) => `<button type="button" role="tab" aria-selected="${tab === k}" data-plan="tab:${k}">${n}</button>`;
  const opcEtapas = (a) => P.acts.filter(x => x.k !== a.k).map(x => {
    const p = a.pre.find(([q]) => q === x.k);
    return `<label class="plan-pre"><input type="checkbox" data-plan-pre="${a.k}:${x.k}"${p ? ' checked' : ''}> ${esc(x.n)}${p ? ` <span class="plan-lag">+<input type="number" min="0" max="60" step="1" value="${p[1]}" data-plan-lag="${a.k}:${x.k}" aria-label="Días de espera después de ${esc(x.n)}"> d</span>` : ''}</label>`;
  }).join('');
  return `
  <div class="plan-top">
    <div class="plan-kpi"><span>Plazo</span><b>${P.fin} días hábiles</b><small>unas ${P.semanas} semanas · ${P.acts.filter(a => a.crit).length} etapas críticas</small></div>
    <div class="plan-kpi"><span>Inicio y fin</span><b class="plan-kpi-fechas">${esc(larga(P.inicio))} → ${esc(larga(P.finFecha))}</b>
      <small><label>Empieza el <input type="date" value="${esc(cfg.inicio)}" data-plan-inicio></label></small></div>
    <div class="plan-kpi"><span>Cuadrilla de cada etapa</span>
      <div class="plan-seg" role="group" aria-label="Personas por cuadrilla">${[2, 3, 4, 6].map(q => `<button type="button" aria-pressed="${Number(cfg.cuadrilla) === q}" data-plan="cuadrilla:${q}">${q}</button>`).join('')}</div>
      <small>personas (oficial y ayudantes)</small></div>
    <div class="plan-kpi"><span>Condiciones sin confirmar</span><b class="${abiertas ? 'plan-alerta' : 'plan-ok'}">${abiertas}</b><small>en las próximas 3 semanas</small></div>
  </div>
  <div class="plan-tabs" role="tablist" aria-label="Partes del plan">${tabBtn('gantt', 'Diagrama de Gantt')}${tabBtn('rest', 'Restricciones')}${tabBtn('compras', 'Compras por semana')}</div>
  ${tab === 'gantt' ? `
  <section class="plan-card" aria-label="Diagrama de Gantt">
    <div class="plan-ley">
      <span><i class="crit"></i>Camino crítico (sin holgura)</span><span><i></i>Con holgura</span><span><i class="hol"></i>Holgura</span><span><i class="esp"></i>Espera</span>
      <button type="button" class="plan-chip" aria-pressed="${!!ui.soloCritico}" data-plan="critico:1">Ver solo el camino crítico</button>
    </div>
    <div class="plan-gantt">
      <div class="plan-g-fila plan-g-cab"><div class="plan-g-nom">Etapa · días</div><div class="plan-g-pista">${semanas}</div></div>
      ${visibles.map(a => {
        const esp = a.pre.reduce((m, [p, lag]) => { const q = P.acts.find(x => x.k === p); return lag > 0 && q && q.ef + lag === a.es ? Math.max(m, lag) : m; }, 0);
        return `<div class="plan-g-fila${a.k === sel.k ? ' sel' : ''}">
          <button type="button" class="plan-g-nom" data-plan="sel:${a.k}" aria-pressed="${a.k === sel.k}"><span>${esc(a.n)}</span><small>${a.d} d${a.pend ? ` · <b class="plan-alerta">⚠ ${a.pend}</b>` : ''}</small></button>
          <div class="plan-g-pista">
            ${esp ? `<span class="plan-g-esp" style="left:${pct(a.es - esp, P.fin)};width:${pct(esp, P.fin)}"></span>` : ''}
            <span class="plan-g-barra${a.crit ? ' crit' : ''}" style="left:${pct(a.es, P.fin)};width:${pct(a.d, P.fin)}" title="${esc(a.n)}: ${esc(corta(a.ini))} al ${esc(corta(a.fin))} · holgura ${a.hol} d"></span>
            ${a.hol > 0 ? `<span class="plan-g-hol" style="left:${pct(a.ef, P.fin)};width:${pct(a.hol, P.fin)}"></span>` : ''}
          </div></div>`;
      }).join('')}
    </div>
  </section>
  <section class="plan-card plan-det" aria-label="Detalle de la etapa">
    <div class="plan-det-head">
      <div><small>Etapa</small><h3>${esc(sel.n)}</h3>
        <p>${esc(larga(sel.ini))} al ${esc(larga(sel.fin))} · ${sel.crit ? '<b class="plan-alerta">camino crítico: si se atrasa, se atrasa la obra</b>' : `holgura de ${sel.hol} días`}</p></div>
      <div class="plan-det-num">
        <label>Personas <input type="number" min="1" max="30" step="1" value="${sel.personas}" data-plan-personas="${sel.k}"></label>
        <label>Días <input type="number" min="1" max="400" step="1" value="${sel.d}" data-plan-dur="${sel.k}"></label>
        ${sel.durManual ? `<button type="button" class="apu-link-btn" data-plan="durauto:${sel.k}">Volver a ${sel.auto} d (APU)</button>` : `<small>${Math.round(sel.horas)} h de mano de obra</small>`}
      </div>
    </div>
    <div class="plan-det-cols">
      <div><b class="plan-sub">Tareas</b><ul class="plan-tareas">${sel.tareas.map(t => `<li>${esc(t.n)} <small>${ST.formatQty(t.cant)} ${esc(t.un)} · ${Math.round(t.horas)} h</small></li>`).join('')}</ul></div>
      <div><b class="plan-sub">Empieza cuando terminan</b>${opcEtapas(sel) || '<p class="plan-nota">Es la única etapa.</p>'}
        ${sel.preManual ? `<button type="button" class="apu-link-btn" data-plan="preauto:${sel.k}">Volver a la plantilla</button>` : ''}</div>
    </div>
  </section>` : ''}
  ${tab === 'rest' ? `
  <section class="plan-rest">
    <div class="plan-card">
      <h3>Próximas 3 semanas</h3><p class="plan-nota">Una etapa está lista para empezar cuando se liberaron sus 7 condiciones.</p>
      ${proximas.map(a => `<button type="button" class="plan-prox${a.k === sel.k ? ' sel' : ''}" data-plan="sel:${a.k}" aria-pressed="${a.k === sel.k}"><span><b>${esc(a.n)}</b><small>Empieza el ${esc(larga(a.ini))}${a.crit ? ' · camino crítico' : ` · holgura ${a.hol} d`}</small></span><em class="${a.pend ? 'pend' : 'ok'}">${a.pend ? `${a.pend} pendiente${a.pend === 1 ? '' : 's'}` : 'Lista'}</em></button>`).join('') || '<p class="plan-nota">No hay etapas que empiecen en las próximas 3 semanas.</p>'}
    </div>
    <div class="plan-card">
      <small>Etapa</small><h3>${esc(sel.n)}</h3>
      <div class="plan-flujos">${sel.flujos.map(f => `<button type="button" class="plan-flujo${f.libre ? ' ok' : ''}" aria-pressed="${f.libre}" data-plan="flujo:${sel.k}:${f.k}"><i aria-hidden="true">${f.libre ? '✓' : '!'}</i><span><b>${esc(f.n)}</b><small>${f.libre ? esc(f.ok) : 'Pendiente: tocá cuando esté'}</small></span></button>`).join('')}</div>
      <p class="plan-nota">Las 7 condiciones de Koskela: tarea previa, espacio, mano de obra, equipos, materiales, información y condiciones externas.</p>
    </div>
  </section>` : ''}
  ${tab === 'compras' ? `
  <section class="plan-card">
    <h3>Qué pedir y cuándo</h3>
    <p class="plan-nota">Los materiales de cada etapa, para pedir una semana antes de que empiece. En envases enteros, con el cómputo de las APU.</p>
    <div class="plan-compras">${P.compras.map(c => `
      <div class="plan-compra"><div class="plan-compra-head"><b>${c.w === 0 ? 'Antes de empezar' : 'Semana ' + c.w}</b><small>pedir antes del ${esc(larga(c.desde))}</small></div>
        ${c.items.map(m => `<div class="plan-compra-it"><span>${esc(m.denominacion)}<small>${esc(m.etapa)}</small></span><b>${ST.formatQty(m.cantidadAPedir ?? m.cantidad)} ${esc(m.unidadCompra || m.unidad || '')}</b></div>`).join('')}
      </div>`).join('') || '<p class="plan-nota">Las tareas del presupuesto no tienen materiales.</p>'}</div>
    <p class="plan-nota">Para mandar el pedido a un proveedor, usá "Pedir y compartir".</p>
  </section>` : ''}
  <div class="plan-pie">
    <label class="plan-check"><input type="checkbox" data-plan-feriados${cfg.feriados ? ' checked' : ''}> Descontar feriados nacionales (los trasladables, a validar)</label>
    <button type="button" class="apu-link-btn" data-plan="reset:1">Volver a la plantilla de etapas</button>
  </div>
  <p class="plan-nota">Plan orientativo. Las precedencias salen de una plantilla por etapa (por ejemplo, el techo empieza 3 días después de los muros por el curado del encadenado) y se pueden cambiar. Lo que cambies se guarda con el presupuesto.</p>`;
}

/** Aplica una acción de la UI sobre la configuración. Devuelve true si cambió el plan (hay que guardar). */
export function aplicar(cfg, ui, P, accion, valor, extra) {
  const act = (k) => (cfg.act[k] = cfg.act[k] || {});
  switch (accion) {
    case 'tab': ui.tab = valor; return false;
    case 'sel': ui.sel = valor; return false;
    case 'critico': ui.soloCritico = !ui.soloCritico; return false;
    case 'cuadrilla': cfg.cuadrilla = Number(valor); Object.values(cfg.act).forEach(o => { delete o.cuadrilla; }); return true;
    case 'durauto': delete act(valor).dur; return true;
    case 'preauto': delete act(valor).pre; return true;
    case 'reset': cfg.act = {}; return true;
    case 'flujo': { const r = (cfg.rest[valor] = cfg.rest[valor] || {}); r[extra] = !r[extra]; return true; }
    default: return false;
  }
}
/** Cambios de los inputs del plan. */
export function aplicarInput(cfg, P, el) {
  const a = (k) => P.acts.find(x => x.k === k);
  const act = (k) => (cfg.act[k] = cfg.act[k] || {});
  if (el.matches('[data-plan-inicio]')) { if (el.value) cfg.inicio = el.value; return true; }
  if (el.matches('[data-plan-feriados]')) { cfg.feriados = el.checked; return true; }
  if (el.dataset.planPersonas) { act(el.dataset.planPersonas).cuadrilla = Math.max(1, Math.round(Number(el.value) || 1)); return true; }
  if (el.dataset.planDur) { const v = Math.round(Number(el.value)); const x = a(el.dataset.planDur); if (v > 0) { if (x && v === x.auto) delete act(x.k).dur; else act(el.dataset.planDur).dur = v; } return true; }
  if (el.dataset.planPre) {
    const [k, p] = el.dataset.planPre.split(':'); const x = a(k); if (!x) return false;
    let pre = x.pre.map(q => [...q]);
    if (el.checked) { if (!pre.some(([q]) => q === p)) pre.push([p, 0]); } else pre = pre.filter(([q]) => q !== p);
    act(k).pre = pre; return true;
  }
  if (el.dataset.planLag) {
    const [k, p] = el.dataset.planLag.split(':'); const x = a(k); if (!x) return false;
    act(k).pre = x.pre.map(([q, l]) => [q, q === p ? Math.max(0, Math.round(Number(el.value) || 0)) : l]); return true;
  }
  return false;
}
