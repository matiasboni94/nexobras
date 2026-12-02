// js/ayudas.js — Ayudas de gremio sugeridas (02/12)
// A partir de las bocas, artefactos, tableros y aberturas cargadas en el presupuesto, propone las
// APU AG-01 a AG-10 (canaleteado, amurado de cajas, llaves, nichos, marcos...). Sin porcentaje global:
// cada ayuda sale de una cantidad concreta. Los coeficientes son una propuesta a validar por Matías.
import * as ST from './state.js';

// [código de la tarea, ayuda, cantidad por unidad de la tarea, explicación]
const REGLAS = [
  // Eléctrica: por boca, caja amurada y canaleta
  ['BR-E1', 'AG-04', 1, 'una caja por boca de luz'], ['BR-E1', 'AG-01', 3, '3 m de canaleta por boca de luz'],
  ['BR-E2', 'AG-04', 1, 'una caja por tomacorriente'], ['BR-E2', 'AG-01', 3, '3 m de canaleta por tomacorriente'],
  ['BR-12', 'AG-04', 1, 'una caja por boca especial'], ['BR-12', 'AG-01', 4, '4 m de canaleta por boca especial'],
  ['BR-E3', 'AG-08', 1, 'nicho para el tablero principal'], ['57', 'AG-08', 1, 'nicho por tablero seccional'], ['56', 'AG-08', 1, 'nicho para el tablero general'],
  ['BR-E5', 'AG-08', 1, 'nicho para la caja del medidor'],
  // Sanitaria
  ['BR-S1', 'AG-01', 2.5, '2,5 m de canaleta por boca de agua fría'], ['BR-S2', 'AG-01', 2.5, '2,5 m de canaleta por boca de agua caliente'],
  ['BR-S3', 'AG-03', 1.5, '1,5 m de canaleta por desagüe secundario'],
  ['BR-S4', 'AG-09', 2, '2 m de asiento de cañería por desagüe primario'], ['BR-S5', 'AG-09', 1, '1 m de asiento de cañería por pileta de patio'],
  ['BR-S11', 'AG-05', 2, 'dos llaves de embutir por ducha'], ['BR-S8', 'AG-05', 2, 'llaves de paso del colector'],
  ['BR-S7', 'AG-06', 1, 'un pase por ventilación'],
  // Gas
  ['BR-13', 'AG-01', 3, '3 m de canaleta por boca de gas'], ['BR-13', 'AG-05', 1, 'una llave de paso por artefacto de gas'],
  ['BR-14', 'AG-08', 1, 'nicho o gabinete de gas'],
  ['BR-22', 'AG-06', 1, 'pase del conducto del termotanque'], ['BR-23', 'AG-06', 1, 'pase del conducto del calefón']
];
const AYUDAS = ['AG-01', 'AG-02', 'AG-03', 'AG-04', 'AG-05', 'AG-06', 'AG-08', 'AG-09', 'AG-10'];

/**
 * Devuelve las ayudas sugeridas: [{ codigo, tarea, cantidad, unidad, porque[], enPresupuesto }].
 * items: ST.state.apuBudgetItems; getTask(id) → tarea del catálogo; tasks: el catálogo.
 */
export function sugerir(items, getTask, tasks) {
  const porCodigo = (c) => tasks.find(t => t.codigo === c);
  const codigoDe = (it) => { const t = it.apu_task_id ? getTask(it.apu_task_id) : null; return t ? (t.codigo || String(t.id)) : null; };
  const suma = {}, porque = {};
  const add = (ag, q, txt) => { if (!(q > 0)) return; suma[ag] = (suma[ag] || 0) + q; (porque[ag] = porque[ag] || []).push(txt); };
  // muro de ladrillo común (macizo) en vez de hueco: la canaleta es AG-02
  const muros = items.map(it => String(it.task_nombre_snapshot || '').toLowerCase()).filter(n => /mamposter|ladrillo|muro/.test(n));
  const macizo = muros.length && muros.every(n => /com[uú]n|maciz/.test(n) && !/hueco/.test(n));
  items.forEach(it => {
    const c = codigoDe(it), q = Number(it.quantity) || 0;
    if (!c || q <= 0) return;
    REGLAS.filter(r => r[0] === c).forEach(([, ag, k, txt]) => add(ag === 'AG-01' && macizo ? 'AG-02' : ag, q * k, `${txt} (${ST.formatQty(q)})`));
    // aberturas: un marco amurado por unidad
    if ((it.task_rubro_snapshot === 'Aberturas' || /^AB-/.test(c)) && /^(un|u|unidad)$/i.test(String(it.task_unidad_snapshot || '').trim())) add('AG-10', q, `un marco por abertura: ${String(it.task_nombre_snapshot).slice(0, 48)} (${ST.formatQty(q)})`);
  });
  return AYUDAS.filter(ag => suma[ag]).map(ag => {
    const t = porCodigo(ag);
    const ya = t ? items.find(it => it.apu_task_id === t.id) : null;
    const redondeo = (x) => (t && /^(un|u)$/i.test(t.unidad || '') ? Math.ceil(x) : Math.ceil(x * 2) / 2);
    return { codigo: ag, tarea: t, cantidad: redondeo(suma[ag]), unidad: t ? t.unidad : '', porque: porque[ag], enPresupuesto: ya ? Number(ya.quantity) : null };
  }).filter(s => s.tarea);
}

export function html(sug) {
  if (!sug.length) return '';
  const pendientes = sug.filter(s => s.enPresupuesto === null || Math.abs(s.enPresupuesto - s.cantidad) > 1e-6);
  return `
  <p class="ayudas-intro">Según las bocas, artefactos, tableros y aberturas de tu presupuesto. Son trabajos de albañilería que se suelen olvidar y suman. Cantidades propuestas (a validar): revisalas después de agregarlas.</p>
  <ul class="ayudas-lista">${sug.map(s => `
    <li><span><b>${ST.escapeHtml(s.codigo)}</b> ${ST.escapeHtml(s.tarea.nombre)}
      <small>${s.porque.slice(0, 4).map(p => ST.escapeHtml(p)).join(' · ')}${s.porque.length > 4 ? ` · y ${s.porque.length - 4} más` : ''}</small></span>
      <em>${ST.formatQty(s.cantidad)} ${ST.escapeHtml(s.unidad)}${s.enPresupuesto !== null ? `<small>${Math.abs(s.enPresupuesto - s.cantidad) < 1e-6 ? 'ya está' : `en el presupuesto: ${ST.formatQty(s.enPresupuesto)}`}</small>` : ''}</em></li>`).join('')}</ul>
  ${pendientes.length ? `<button type="button" class="btn-computo" onclick="window.nexoBraApp.agregarAyudasGremio()">Agregar ${pendientes.length === sug.length ? 'las ayudas' : 'las que faltan'} al presupuesto</button>` : '<p class="ayudas-ok">✓ Las ayudas sugeridas ya están en el presupuesto.</p>'}`;
}
