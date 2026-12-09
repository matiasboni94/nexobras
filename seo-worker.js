// NEXOBRA — Páginas de precios para Google (Ronda C, 07/12). Lo usa worker.js.
//
// Arma en el servidor, con el precio ya escrito en el HTML (Google no tiene que
// correr JavaScript para leerlo):
//  - /precios: índice de temas (cemento, ladrillos, hierro, chapas...).
//  - /precios/<tema>: tabla con el precio de referencia del mes de cada material y,
//    si hay comercios con precio cargado, Desde / Promedio / Hasta.
//  - /cuanto-cuesta/<trabajo>: guía por trabajo con las APU (materiales por m² con
//    su precio y horas de mano de obra). El precio de la mano de obra NO se publica:
//    lo pasan los prestadores en Pedí presupuesto (decisión del 07/12).
//  - /material/<id>: título y descripción con precio y mes, y un bloque con el resumen.
// Datos: RPC seo_precios y seo_apu (migración 067). Si Supabase no responde, la
// página sale igual con lo que haya (nunca rompe la app).

export const ZONA = 'Oberá, Misiones';

export const TEMAS = {
  cemento: {
    nombre: 'cemento', titulo: 'Precio del cemento',
    filtros: [{ p_rubro: 'Básicos', p_categoria: 'Ligantes', p_buscar: 'Cemento%' }],
    intro: 'Cemento Portland, de albañilería y blanco, en bolsa. Es el material que más se usa en una obra: contrapisos, carpetas, revoques, hormigón y mampostería.',
    faq: [['¿Qué cemento conviene para un contrapiso o una carpeta?', 'Para hormigón, contrapisos y carpetas se usa cemento Portland. El cemento de albañilería sirve para morteros de asiento y revoques, pero no para hormigón estructural.']],
    guias: ['contrapiso', 'carpeta-hidrofuga', 'revoque-interior']
  },
  cal: {
    nombre: 'cal', titulo: 'Precio de la cal',
    filtros: [{ p_rubro: 'Básicos', p_categoria: 'Ligantes', p_buscar: 'Cal %' }],
    intro: 'Cal hidráulica y cal viva en bolsa, para morteros de asiento y revoques.',
    faq: [['¿Para qué se usa la cal en la obra?', 'Se mezcla con arena y cemento para morteros de asiento de ladrillos y para revoques grueso y fino. Le da trabajabilidad a la mezcla.']],
    guias: ['revoque-interior', 'revoque-exterior', 'pared-de-ladrillo-hueco']
  },
  'arena-y-piedra': {
    nombre: 'arena y piedra', titulo: 'Precio de la arena y la piedra',
    filtros: [{ p_rubro: 'Básicos', p_categoria: 'Granulares' }],
    intro: 'Arena gruesa, arena en bolsón o bolsa, piedra partida y otros áridos para hormigón, contrapisos y morteros.',
    faq: [['¿Conviene comprar la arena en bolsón o a granel?', 'Para obras chicas el bolsón (1 m³) es más práctico y se descarga en la vereda. Para obras grandes, el camión a granel suele salir más barato por m³.']],
    guias: ['contrapiso', 'revoque-interior']
  },
  hormigon: {
    nombre: 'hormigón elaborado', titulo: 'Precio del hormigón elaborado',
    filtros: [{ p_rubro: 'Básicos', p_categoria: 'Elaborado' }],
    intro: 'Hormigón elaborado por m³ (H-17, H-21, H-25, H-30), puesto en obra.',
    faq: [['¿Qué hormigón se usa para una losa o una platea?', 'Depende del cálculo estructural. Como referencia general se usan H-21 o H-25 para elementos estructurales; lo define el profesional a cargo.']],
    guias: ['contrapiso']
  },
  ladrillos: {
    nombre: 'ladrillos', titulo: 'Precio de los ladrillos',
    filtros: [{ p_rubro: 'Cerramientos Verticales', p_categoria: 'Mampuestos', p_buscar: 'Ladrillo%' }],
    intro: 'Ladrillos cerámicos huecos (8, 12 y 18), ladrillos comunes y de vista.',
    faq: [['¿Cuántos ladrillos huecos del 18 entran en un m² de pared?', 'Con el ladrillo de 18 × 18 × 25 cm y junta de 1 a 1,5 cm entran unos 20 ladrillos por m² (a validar con el ladrillo que compres). La Calculadora de NEXOBRA te lo calcula con el desperdicio.']],
    guias: ['pared-de-ladrillo-hueco', 'revoque-interior']
  },
  hierro: {
    nombre: 'hierro', titulo: 'Precio del hierro para la construcción',
    filtros: [{ p_rubro: 'Acero de refuerzo' }],
    intro: 'Barras de acero nervurado ADN 420 de 6 a 25 mm, barras lisas y mallas electrosoldadas.',
    faq: [['¿El hierro se vende por barra o por kilo?', 'En los corralones de la zona se vende por barra de 12 m. El precio por kilo sirve para comparar entre diámetros.']],
    guias: ['contrapiso']
  },
  chapas: {
    nombre: 'chapas para techo', titulo: 'Precio de las chapas para techo',
    filtros: [{ p_rubro: 'Cubiertas', p_categoria: 'Metálicas' }],
    intro: 'Chapas galvanizadas sinusoidales y trapezoidales, prepintadas y cumbreras, por unidad según el largo.',
    faq: [['¿Qué pendiente necesita un techo de chapa?', 'Depende del tipo de chapa y del largo del faldón. Como referencia, la chapa sinusoidal pide más pendiente que la trapezoidal; revisá el mínimo del fabricante (a validar).']],
    guias: ['techo-de-chapa']
  },
  'construccion-en-seco': {
    nombre: 'construcción en seco', titulo: 'Precio de las placas de yeso y la construcción en seco',
    filtros: [{ p_rubro: 'Construcción en Seco' }],
    intro: 'Placas de roca de yeso, perfiles galvanizados, masilla, cinta y accesorios para tabiques y cielorrasos.',
    faq: [['¿Qué lleva un tabique de placa de yeso?', 'Soleras y montantes galvanizados, placas a cada lado, tornillos, cinta y masilla. Si se quiere aislar, lana de vidrio entre montantes.']],
    guias: ['cielorraso-de-machimbre']
  },
  pintura: {
    nombre: 'pintura', titulo: 'Precio de la pintura',
    filtros: [{ p_rubro: 'Pinturas' }],
    intro: 'Látex interior y exterior, fijador, enduído, barniz e impregnantes.',
    faq: [['¿Cuánta pintura necesito por m²?', 'Depende de la pintura y de la superficie. A dos manos, un látex rinde en general entre 8 y 12 m² por litro y por mano (a validar con el fabricante).']],
    guias: ['pintura-interior', 'pintura-exterior']
  }
};

// Guías "cuánto cuesta": APU, cómo se mide y el trabajo de Pedí presupuesto
export const GUIAS = {
  contrapiso: { apu: 28, nombre: 'un contrapiso', corto: 'Contrapiso', medir: 'Largo por ancho del ambiente, de pared a pared.' },
  'carpeta-hidrofuga': { apu: 29, nombre: 'una carpeta hidrófuga', corto: 'Carpeta hidrófuga', medir: 'Largo por ancho del ambiente, de pared a pared.' },
  'revoque-interior': { apu: 32, nombre: 'un revoque interior', corto: 'Revoque interior', medir: 'Largo por alto de cada pared, sumadas, descontando puertas y ventanas.' },
  'revoque-exterior': { apu: 31, nombre: 'un revoque exterior', corto: 'Revoque exterior', medir: 'Largo por alto de cada pared de afuera, sumadas, descontando puertas y ventanas.' },
  'pared-de-ladrillo-hueco': { apu: 10, nombre: 'una pared de ladrillo hueco', corto: 'Pared de ladrillo hueco 18', medir: 'Largo por alto de la pared, descontando los huecos de puertas y ventanas.' },
  'piso-ceramico': { apu: 36, nombre: 'un piso cerámico', corto: 'Piso cerámico', medir: 'Largo por ancho del ambiente, de pared a pared.' },
  'pintura-interior': { apu: 33, nombre: 'pintar una pared interior', corto: 'Pintura interior', medir: 'Paredes: largo por alto; techo: largo por ancho. Se suma todo y se descuentan las aberturas grandes.' },
  'pintura-exterior': { apu: 34, nombre: 'pintar una pared exterior', corto: 'Pintura exterior', medir: 'Largo por alto de cada pared de afuera, sin puertas ni ventanas.' },
  'techo-de-chapa': { apu: 24, nombre: 'un techo de chapa', corto: 'Techo de chapa', medir: 'Largo por ancho del techo, con los aleros (en planta), más la pendiente.' },
  'cielorraso-de-machimbre': { apu: 25, nombre: 'un cielorraso de machimbre', corto: 'Cielorraso de machimbre', medir: 'Largo por ancho de cada ambiente.' }
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function mesTexto(fecha) {
  const d = fecha ? new Date(String(fecha).slice(0, 10) + 'T12:00:00Z') : new Date();
  if (isNaN(d)) return '';
  return `${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export function plata(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '';
  return '$ ' + Math.round(v).toLocaleString('es-AR');
}
const num = (n, d = 2) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: d });

function esc(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// JSON-LD dentro de <script>: que nadie pueda cerrar el script con "</"
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

export function slugify(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
}
export const materialPath = (id, denomination) => { const s = slugify(denomination); return `/material/${id}${s ? '-' + s : ''}`; };

/** A qué tema pertenece un material (para enlazar su página con la del tema). */
export function temaDe(m) {
  for (const [slug, t] of Object.entries(TEMAS)) {
    for (const f of t.filtros) {
      if (f.p_rubro && f.p_rubro !== m.rubro) continue;
      if (f.p_categoria && f.p_categoria !== m.category) continue;
      if (f.p_buscar && !String(m.denomination || '').toLowerCase().startsWith(f.p_buscar.replace('%', '').toLowerCase())) continue;
      return slug;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------
export async function rpc(base, key, fn, args, ttl = 900) {
  const cacheKey = `https://nexobra-cache.internal/rpc/${fn}?a=${encodeURIComponent(JSON.stringify(args))}`;
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit.json();
  }
  const res = await fetch(`${base}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  const data = await res.json();
  if (cache) {
    try { await cache.put(cacheKey, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } })); } catch (e) { /* sin caché */ }
  }
  return data;
}

export async function preciosDeTema(base, key, slug) {
  const t = TEMAS[slug];
  const listas = await Promise.all(t.filtros.map(f => rpc(base, key, 'seo_precios', { p_ids: null, p_rubro: f.p_rubro || null, p_categoria: f.p_categoria || null, p_buscar: f.p_buscar || null, p_limite: 120 })));
  const vistos = new Set();
  return listas.flat().filter(m => m && !vistos.has(m.id) && vistos.add(m.id));
}

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------
const migas = (items) => `<nav class="ssr-migas" aria-label="Estás en"><ol>${items.map(([n, u], i) => `<li>${u && i < items.length - 1 ? `<a href="${esc(u)}">${esc(n)}</a>` : `<span aria-current="page">${esc(n)}</span>`}</li>`).join('')}</ol></nav>`;
const migasLd = (origin, items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: origin + u })) });
const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (faq) => `<section class="ssr-faq"><h2>Preguntas frecuentes</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`;
const COMUNIDAD = '<div class="nx-aviso nx-aviso-comunidad ssr-aviso" role="note"><div><b>Los precios los construimos entre todos.</b> NEXOBRA arranca con precios de referencia propios, que se actualizan mes a mes. Con los precios que cargan los comercios y los que cuentan los usuarios, cada vez son más reales y de tu zona.</div></div>';
const FAQ_PRECIOS = (mes) => [
  ['¿De dónde salen estos precios?', `Son precios de referencia de NEXOBRA para ${mes}: parten de relevamientos de precios y se actualizan mes a mes con el índice de precios de materiales. Cuando hay comercios de la zona con precio cargado, también te mostramos el más barato, el promedio y el más caro.`],
  ['¿Los precios incluyen IVA?', 'No. Los precios de referencia de NEXOBRA son sin IVA ni otros impuestos y sin flete, y la mano de obra es sin cargas sociales. Cuando pidas precio, preguntale a cada comercio si el suyo incluye IVA.'],
  ['¿Por qué el precio de mi corralón es distinto?', 'Cada comercio pone su precio según la marca, la cantidad, la forma de pago y si incluye flete. El precio de referencia sirve para saber si lo que te pasan está en un rango razonable.'],
  ['¿Puedo pedirle precio a varios comercios a la vez?', 'Sí. Armá tu lista en la Calculadora de NEXOBRA y mandásela por WhatsApp a los comercios de tu zona que elijas.']
];

const haceDias = (f) => { // días de calendario en hora de Argentina (UTC-3), igual que la ficha
  const hoyAR = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
  const d = Math.round((Date.parse(hoyAR) - Date.parse(String(f).slice(0, 10))) / 86400000);
  return !f || isNaN(d) ? '' : d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
};
/** (08/12, X01) Precio que vio un vecino: el más barato vigente, con comercio y fecha. Va aparte de los comercios. */
const vecinosTexto = (m) => Number(m.vecinos_n) > 0 ? `${plata(m.vecinos_desde)} en ${esc(m.vecinos_comercio || 'un comercio')}${m.vecinos_fecha ? `, ${haceDias(m.vecinos_fecha)}` : ''}` : '';

function tablaPrecios(items) {
  const conComercios = items.some(m => m.comercios > 0);
  const conVecinos = items.some(m => Number(m.vecinos_n) > 0);
  return `<div class="ssr-tabla-wrap"><table class="ssr-tabla">
    <thead><tr><th scope="col">Material</th><th scope="col">Se vende por</th><th scope="col">Precio de referencia</th>${conComercios ? '<th scope="col">En comercios</th>' : ''}${conVecinos ? '<th scope="col">Visto por vecinos</th>' : ''}</tr></thead>
    <tbody>${items.map(m => `<tr>
      <th scope="row"><a href="${esc(materialPath(m.id, m.denomination))}">${esc(m.denomination)}</a></th>
      <td>${esc(m.sale_unit || '')}</td>
      <td class="ssr-num">${plata(m.precio) || '—'}</td>
      ${conComercios ? `<td class="ssr-num">${m.comercios > 0 ? `${plata(m.desde)}${Number(m.hasta) > Number(m.desde) ? ` a ${plata(m.hasta)}` : ''} <small>(${m.comercios} ${m.comercios === 1 ? 'comercio' : 'comercios'})</small>` : '—'}</td>` : ''}
      ${conVecinos ? `<td class="ssr-num">${Number(m.vecinos_n) > 0 ? vecinosTexto(m) : '—'}</td>` : ''}
    </tr>`).join('')}</tbody></table></div>`;
}
const linksTemas = (actual) => `<section class="ssr-rel"><h2>Otros precios de materiales</h2><ul class="ssr-chips">${Object.entries(TEMAS).filter(([s]) => s !== actual).map(([s, t]) => `<li><a href="/precios/${s}">${esc(t.titulo)}</a></li>`).join('')}</ul></section>`;
const linksGuias = (lista) => lista.length ? `<section class="ssr-rel"><h2>¿Cuánto cuesta…?</h2><ul class="ssr-chips">${lista.filter(g => GUIAS[g]).map(g => `<li><a href="/cuanto-cuesta/${g}">${esc(GUIAS[g].corto)} por m²</a></li>`).join('')}</ul></section>` : '';
const ctas = `<div class="ssr-ctas"><a class="btn-computo" href="/calculadora-de-obra">Calcular materiales para mi obra</a><a class="ssr-link" href="/proveedores">Ver comercios de la zona</a></div>`;

/** /precios */
export function paginaIndice(origin, resumen) {
  const mes = mesTexto();
  const items = [['Inicio', '/'], ['Precios', '/precios']];
  const html = `<article class="ssr-pagina">
    ${migas(items)}
    <h1>Precios de materiales de construcción en ${esc(ZONA)} · ${esc(mes)}</h1>
    <p class="ssr-lead">Precios de referencia del mes para los materiales que más se usan, y lo que cobran los comercios de la zona que cargan sus precios en NEXOBRA.</p>
    <ul class="ssr-temas">${Object.entries(TEMAS).map(([s, t]) => { const r = resumen[s]; return `<li><a href="/precios/${s}"><b>${esc(t.titulo)}</b>${r && r.desde ? `<span>desde ${plata(r.desde)}</span>` : ''}${r && r.n ? `<small>${r.n} ${r.n === 1 ? 'material' : 'materiales'}</small>` : ''}</a></li>`; }).join('')}</ul>
    ${linksGuias(Object.keys(GUIAS))}
    ${COMUNIDAD}
    ${faqHtml(FAQ_PRECIOS(mes))}
    ${ctas}
  </article>`;
  return {
    meta: {
      title: `Precios de materiales de construcción hoy (${mes}) en Oberá | NEXOBRA`,
      description: `Cuánto cuesta el cemento, los ladrillos, el hierro, la arena y las chapas en ${ZONA} este mes (${mes}): precios de referencia y de comercios de la zona.`,
      canonical: '/precios'
    },
    html, ld: [migasLd(origin, items), faqLd(FAQ_PRECIOS(mes))]
  };
}

/** /precios/<tema> */
export function paginaTema(origin, slug, items) {
  const t = TEMAS[slug];
  const conPrecio = items.filter(m => Number(m.precio) > 0);
  const mes = mesTexto(conPrecio[0] && conPrecio[0].mes);
  const desde = conPrecio.length ? Math.min(...conPrecio.map(m => Number(m.precio))) : 0;
  const comercios = items.reduce((n, m) => Math.max(n, m.comercios || 0), 0);
  const migasItems = [['Inicio', '/'], ['Precios', '/precios'], [t.titulo, `/precios/${slug}`]];
  const faq = [...t.faq, ...FAQ_PRECIOS(mes)];
  const html = `<article class="ssr-pagina">
    ${migas(migasItems)}
    <h1>${esc(t.titulo)} en ${esc(ZONA)} · ${esc(mes)}</h1>
    <p class="ssr-lead">${esc(t.intro)} ${desde ? `Este mes, el precio de referencia arranca en <b>${plata(desde)}</b>.` : ''}</p>
    ${items.length ? tablaPrecios(items) : '<p>Todavía no tenemos precios para este tema.</p>'}
    <p class="ssr-nota">Precios de referencia de ${esc(mes)}, sin IVA ni otros impuestos y sin flete. ${comercios ? 'La columna "En comercios" muestra el más barato y el más caro entre los comercios que cargaron su precio en los últimos 90 días.' : 'Todavía no hay comercios de la zona con precio cargado para estos materiales.'}${items.some(m => Number(m.vecinos_n) > 0) ? ' "Visto por vecinos" es el precio más bajo que informó la gente de la zona en los últimos 45 días: confirmalo antes de comprar.' : ''} Tocá un material para ver su historial y los comercios.</p>
    ${COMUNIDAD}
    ${linksGuias(t.guias)}
    ${faqHtml(faq)}
    ${ctas}
    ${linksTemas(slug)}
  </article>`;
  return {
    meta: {
      title: `${t.titulo} hoy${desde ? `: desde ${plata(desde)}` : ''} (${mes}) | NEXOBRA`,
      description: `${t.titulo} en ${ZONA} este mes (${mes})${desde ? `: desde ${plata(desde)}` : ''}. ${items.length} ${items.length === 1 ? 'producto' : 'productos'} con precio de referencia${comercios ? ' y precios de comercios de la zona' : ''}.`,
      canonical: `/precios/${slug}`
    },
    html, ld: [migasLd(origin, migasItems), faqLd(faq)]
  };
}

/** /cuanto-cuesta/<guia> */
export function paginaGuia(origin, slug, apu) {
  const g = GUIAS[slug];
  const mats = (apu && apu.materiales) || [];
  const conPrecio = mats.filter(m => Number(m.precio_unidad) > 0);
  const mes = mesTexto(conPrecio[0] && conPrecio[0].mes);
  const unidad = (apu && apu.unidad) || 'm²';
  const totalMat = conPrecio.reduce((s, m) => s + Number(m.cantidad) * Number(m.precio_unidad), 0);
  const horas = ((apu && apu.mano_obra) || []);
  const ej = 20;
  const migasItems = [['Inicio', '/'], ['Precios', '/precios'], [`${g.corto}: cuánto cuesta`, `/cuanto-cuesta/${slug}`]];
  const faq = [
    [`¿Cómo se mide ${g.nombre}?`, `Se mide en ${unidad}. ${g.medir}`],
    ['¿El precio incluye la mano de obra?', 'No. Acá te mostramos el costo de los materiales con los precios de referencia del mes y cuántas horas de trabajo lleva según nuestros análisis. El precio de la mano de obra lo pasa cada prestador: publicá tu pedido en Pedí presupuesto y compará las ofertas.'],
    ['¿Las cantidades incluyen desperdicio?', `Sí: incluyen un ${num(apu ? apu.desperdicio_pct : 0, 1)} % de desperdicio. Para tu obra, calculalas con tus m² en la Calculadora de NEXOBRA, que redondea a bolsas y envases enteros.`]
  ];
  if (apu && apu.incluye) faq.push(['¿Qué incluye el trabajo?', String(apu.incluye)]);
  const html = `<article class="ssr-pagina">
    ${migas(migasItems)}
    <h1>¿Cuánto cuesta hacer ${esc(g.nombre)}? Materiales por ${esc(unidad)} · ${esc(mes)}</h1>
    <p class="ssr-lead">${totalMat ? `Los materiales para 1 ${esc(unidad)} cuestan unos <b>${plata(totalMat)}</b> con los precios de referencia de ${esc(mes)} en ${esc(ZONA)}.` : `Materiales y horas de trabajo por ${esc(unidad)}, según los análisis de precios de NEXOBRA.`} La mano de obra la cotiza cada prestador.</p>
    <h2>Materiales por ${esc(unidad)}</h2>
    <div class="ssr-tabla-wrap"><table class="ssr-tabla">
      <thead><tr><th scope="col">Material</th><th scope="col">Cantidad por ${esc(unidad)}</th><th scope="col">Precio de referencia</th><th scope="col">Subtotal</th></tr></thead>
      <tbody>${mats.map(m => `<tr><th scope="row"><a href="${esc(materialPath(m.material_id, m.denominacion))}">${esc(m.denominacion)}</a></th><td class="ssr-num">${num(m.cantidad, 3)} ${esc(m.unidad || '')}</td><td class="ssr-num">${plata(m.precio_unidad) ? `${plata(m.precio_unidad)} / ${esc(m.unidad || '')}` : '—'}</td><td class="ssr-num">${Number(m.precio_unidad) > 0 ? plata(Number(m.cantidad) * Number(m.precio_unidad)) || '$ 0' : '—'}</td></tr>`).join('')}</tbody>
      ${totalMat ? `<tfoot><tr><th scope="row" colspan="3">Materiales por ${esc(unidad)}</th><td class="ssr-num"><b>${plata(totalMat)}</b></td></tr></tfoot>` : ''}
    </table></div>
    <p class="ssr-nota">Para ${ej} ${esc(unidad)} necesitás aproximadamente: ${mats.map(m => `${num(Math.ceil(Number(m.cantidad) * ej * 100) / 100, 2)} ${esc(m.unidad || '')} de ${esc(m.denominacion)}`).join('; ')}.</p>
    ${horas.length ? `<h2>Mano de obra</h2><p>Según nuestros análisis lleva unas ${horas.map(h => `<b>${num(h.horas, 2)} h de ${esc(String(h.nombre).toLowerCase())}</b>`).join(' y ')} por ${esc(unidad)}. El precio lo pone cada prestador.</p>` : ''}
    <div class="ssr-ctas"><a class="btn-computo" href="/pedi-presupuesto">Pedí presupuesto a prestadores de tu zona</a><a class="ssr-link" href="/calculadora-de-obra">Calcular los materiales para tus ${esc(unidad)}</a></div>
    ${COMUNIDAD}
    ${faqHtml(faq)}
    ${linksGuias(Object.keys(GUIAS).filter(s => s !== slug))}
    ${linksTemas(null)}
  </article>`;
  return {
    meta: {
      title: `¿Cuánto cuesta hacer ${g.nombre}? Materiales por ${unidad} (${mes}) | NEXOBRA`,
      description: `${totalMat ? `Materiales por ${unidad}: ${plata(totalMat)} (${mes}, ${ZONA}). ` : ''}Cantidades por ${unidad}, cómo se mide y cuántas horas de trabajo lleva ${g.nombre}. Pedí presupuesto a prestadores de tu zona.`,
      canonical: `/cuanto-cuesta/${slug}`
    },
    html, ld: [migasLd(origin, migasItems), faqLd(faq)]
  };
}

/** /material/<id>: bloque debajo de la ficha de la app, título y datos estructurados */
export function bloqueMaterial(origin, m) {
  const mes = mesTexto(m.mes);
  const tema = temaDe(m);
  const canonical = materialPath(m.id, m.denomination);
  const migasItems = [['Inicio', '/'], ['Precios', '/precios'], ...(tema ? [[TEMAS[tema].titulo, `/precios/${tema}`]] : []), [m.denomination, canonical]];
  const precio = plata(m.precio);
  const faq = [
    [`¿Cuánto cuesta ${m.denomination}?`, precio ? `El precio de referencia de ${mes} en ${ZONA} es ${precio} por ${m.sale_unit || 'unidad'}${m.comercios ? `. En ${m.comercios} ${m.comercios === 1 ? 'comercio' : 'comercios'} de la zona va de ${plata(m.desde)} a ${plata(m.hasta)}` : ''}${Number(m.vecinos_n) > 0 ? `. Lo más barato que vio un vecino: ${plata(m.vecinos_desde)}` : ''}.` : `Todavía no tenemos un precio de referencia para ${mes}.`],
    ...FAQ_PRECIOS(mes).slice(0, 2)
  ];
  const html = `<section class="ssr-pagina ssr-material" aria-label="Resumen de precio">
    ${migas(migasItems)}
    <h2>Precio de ${esc(m.denomination)} en ${esc(ZONA)} · ${esc(mes)}</h2>
    <dl class="ssr-resumen">
      ${precio ? `<div><dt>Precio de referencia</dt><dd>${precio} <small>por ${esc(m.sale_unit || 'unidad')}</small></dd></div>` : ''}
      ${m.comercios ? `<div><dt>Más barato</dt><dd>${plata(m.desde)}</dd></div><div><dt>Promedio</dt><dd>${plata(m.promedio)}</dd></div><div><dt>Más caro</dt><dd>${plata(m.hasta)}</dd></div>` : ''}
      ${Number(m.vecinos_n) > 0 ? `<div><dt>Visto por vecinos</dt><dd>${vecinosTexto(m)}</dd></div>` : ''}
    </dl>
    <p class="ssr-nota">${m.comercios ? `Entre ${m.comercios} ${m.comercios === 1 ? 'comercio' : 'comercios'} con precio cargado en los últimos 90 días.` : 'Todavía no hay comercios de la zona con precio cargado para este material.'}${Number(m.vecinos_n) > 0 ? ` ${m.vecinos_n === 1 ? 'Un vecino informó' : `${m.vecinos_n} vecinos informaron`} lo que pagaron en los últimos 45 días (promedio ${plata(m.vecinos_promedio)}): confirmalo antes de comprar.` : ''} El precio de referencia es sin IVA ni otros impuestos y sin flete.</p>
    ${faqHtml(faq)}
    ${tema ? `<p><a class="ssr-link" href="/precios/${tema}">Ver todos: ${esc(TEMAS[tema].titulo.toLowerCase())}</a></p>` : ''}
  </section>`;
  const ld = [migasLd(origin, migasItems), faqLd(faq)];
  if (m.comercios > 0) {
    ld.push({
      '@context': 'https://schema.org', '@type': 'Product', name: m.denomination, category: [m.rubro, m.category].filter(Boolean).join(' > '),
      offers: { '@type': 'AggregateOffer', priceCurrency: 'ARS', lowPrice: Math.round(Number(m.desde)), highPrice: Math.round(Number(m.hasta)), offerCount: m.comercios, areaServed: ZONA }
    });
  }
  return {
    meta: {
      title: `${m.denomination}: precio hoy${precio ? ` ${precio}` : ''} (${mes}) | NEXOBRA`,
      description: `${precio ? `Precio de referencia de ${m.denomination} en ${ZONA}: ${precio} por ${m.sale_unit || 'unidad'} (${mes})` : `${m.denomination}: precio de referencia actualizado mes a mes`}${m.comercios ? `. En comercios de la zona: desde ${plata(m.desde)} hasta ${plata(m.hasta)}` : ''}. Compará y pedí precio a los comercios de tu zona.`,
      canonical
    },
    html, ld
  };
}

export { jsonLd };
