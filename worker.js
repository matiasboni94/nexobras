// NEXOBRA — Worker principal del sitio.
//
// El sitio se despliega como Cloudflare Worker "con static assets" (comando
// de build: npx wrangler deploy), NO como Cloudflare Pages clásico.
//
// Qué pasa por acá (ver wrangler.jsonc → "run_worker_first"): todas las
// páginas del sitio (las URLs sin extensión: /, /catalogo, /proveedor/...,
// /material/..., etc.) y /robots.txt y /sitemap.xml. Los archivos estáticos
// (js/, assets/, style.css, data.js, sw.js...) los sigue sirviendo Cloudflare
// directo, sin pasar por el Worker.
//
// Qué hace (SEO, auditoría del 12/11 -- ronda del 16/11):
//  - Cada página le llega al buscador con su propio <title>, descripción,
//    URL canónica y vista previa (og:) -- antes todas eran "NEXOBRA |
//    Planificador de obra..." porque el sitio es una sola página (SPA).
//  - /proveedor/<slug>: título, descripción y logo del proveedor (lo de
//    siempre, desde el 17/09).
//  - /material/<ID>-<nombre>: (nuevo) una URL por material, con su nombre en
//    el título. La app la abre como el catálogo filtrado a ese material.
//  - /sitemap.xml: (nuevo) se arma solo con las páginas públicas, todos los
//    proveedores activos y todos los materiales activos.
//  - /robots.txt: (nuevo) deja indexar todo menos las páginas privadas.
//  - Una URL que no existe devuelve la app con status 404 y "noindex" (antes
//    devolvía 200 y Google la podía indexar como copia del inicio).
//  - Si algo falla (Supabase caído, etc.) se sirve la app tal cual, sin
//    romper nada.
//  - (07/12, Ronda C) Páginas de precios con el contenido ya escrito en el HTML
//    (seo-worker.js): /precios, /precios/<tema>, /cuanto-cuesta/<trabajo> y un
//    bloque con precio, mes y preguntas frecuentes en /material/<id>.

import * as SEO from './seo-worker.js';

const SUPABASE_URL = 'https://ibwqkfdfyfdmteheacjz.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_3-UVWAW7oH2NVTd-I5A-aw_Q-BQi67_';

const DEFAULT_TITLE = 'NEXOBRA | Cuánto vale, quién lo hace, dónde conviene comprar';
const DEFAULT_DESCRIPTION = 'La referencia de precios de obra, hecha por la comunidad de tu zona: precios de materiales, oficios y profesionales, y comercios cerca para comparar. Oberá, Misiones.';
const OG_IMAGE_PATH = '/assets/og-nexobra.png';

// Páginas fijas del sitio -- mismas rutas que VIEW_ROUTES en js/main.js.
// "index: false" = página personal (requiere sesión): no se indexa ni va al
// sitemap.
const ROUTES = {
  '/': { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, index: true, priority: '1.0' },
  '/catalogo': {
    title: 'Catálogo de materiales de construcción con precios de referencia | NEXOBRA',
    description: 'Buscá entre cientos de materiales de construcción con precio de referencia actualizado mes a mes, trazable, y compará con ofertas de proveedores de tu zona.',
    index: true, priority: '0.9'
  },
  '/calculadora-de-obra': {
    title: 'Calculadora de Obra: presupuesto por tareas con análisis de precios | NEXOBRA',
    description: 'Armá el presupuesto de tu obra por tareas (mampostería, revoques, contrapisos...) con materiales, mano de obra UOCRA y equipos calculados por unidad.',
    index: true, priority: '0.9'
  },
  '/mano-de-obra': {
    title: 'Mano de obra UOCRA: valor de la hora por categoría | NEXOBRA',
    description: 'Valor de la hora de la mano de obra de la construcción por categoría (UOCRA), actualizado mes a mes, sin cargas sociales.',
    index: true, priority: '0.8'
  },
  '/proveedores': {
    title: 'Proveedores de materiales de construcción | NEXOBRA',
    description: 'Corralones, ferreterías y proveedores de materiales de construcción: listas de precios, ubicación y contacto.',
    index: true, priority: '0.8'
  },
  '/guia-de-uso': {
    title: 'Guía de uso | NEXOBRA',
    description: 'Cómo usar NEXOBRA: buscar materiales, armar cómputos y presupuestos de obra, comparar proveedores y entender los precios de referencia.',
    index: true, priority: '0.5'
  },
  '/quienes-somos': {
    title: 'Quiénes somos | NEXOBRA',
    description: 'NEXOBRA, un desarrollo de HIDEAR Construcciones: precios de materiales del mes, proveedores de tu zona y cálculo de obra. Cómo calculamos los precios (sin IVA, sin comisiones).',
    index: true, priority: '0.4'
  },
  '/contacto': {
    title: 'Contacto | NEXOBRA',
    description: 'Escribinos: consultas, sugerencias o sumá tu negocio como proveedor en NEXOBRA.',
    index: true, priority: '0.4'
  },
  // (02/12) Abierto con precios estimativos, en prueba: todavía no se indexa
  // (pasar a index: true y sumarle priority cuando Matías valide los números).
  '/costo-m2': {
    title: 'Costo por m² de construcción: viviendas tipo y Armá tu casa | NEXOBRA',
    description: 'Cuánto cuesta construir una vivienda en Misiones este mes: viviendas tipo de 2 y 3 dormitorios con su precio por m² estimado, y un configurador para armar la tuya.',
    index: false, soon: true
  },
  // (07/12) Abierto a todos.
  '/pedi-presupuesto': {
    title: 'Pedí presupuesto a albañiles, pintores y techistas de tu zona | NEXOBRA',
    description: 'Publicá el trabajo que necesitás (vereda, contrapiso, revoque, pintura, techo) con sus medidas y fotos, y los prestadores de Oberá y la zona te mandan su precio. Comparás y elegís.',
    index: true, priority: '0.6'
  },
  // (07/12) Alquiler de equipos
  '/sobrantes': {
    title: 'Sobrantes de obra: material para vender o regalar en tu zona | NEXOBRA',
    description: 'Material de construcción que sobró de una obra, para vender o regalar en Oberá y la zona: cerámicos, cemento, chapas y más. Publicá gratis.',
    index: true, priority: '0.6'
  },
  '/alquiler-de-equipos': {
    title: 'Alquiler de equipos para la obra en Oberá: precios por día, semana y mes | NEXOBRA',
    description: 'Contenedores, volquetes, retroexcavadoras, baños químicos y camionetas: precios de alquiler de los comercios de Oberá y la zona, por hora, día, semana o mes.',
    index: true, priority: '0.7'
  },
  // (08/12) Para comercios: qué gana un corralón, ferretería, oficio o alquiler de equipos
  '/para-comercios': {
    title: 'Sumá tu corralón, ferretería u oficio a NEXOBRA: gratis | NEXOBRA',
    description: 'Aparecé en el mapa con poner tu ciudad, recibí pedidos con cantidades por WhatsApp, cargá tus precios y mirá quién te busca. Gratis durante el lanzamiento.',
    index: true, priority: '0.6'
  },
  // (09/12) Instalá NEXOBRA como app
  '/app': {
    title: 'Instalá NEXOBRA en tu celular o tu compu | NEXOBRA',
    description: 'NEXOBRA se instala como app en Android, iPhone, Windows y Mac: se abre desde su ícono, a pantalla completa, y se actualiza sola.',
    index: true, priority: '0.4'
  },
  '/mi-cuenta': { title: 'Mi perfil | NEXOBRA', index: false },
  '/mis-presupuestos': { title: 'Listas anteriores (Mi Cómputo) | NEXOBRA', index: false },
  '/mis-presupuestos-de-obra': { title: 'Mis presupuestos | NEXOBRA', index: false },
  '/mi-proveedor': { title: 'Panel de proveedor | NEXOBRA', index: false },
  '/favoritos': { title: 'Favoritos | NEXOBRA', index: false },
  '/alertas': { title: 'Alertas | NEXOBRA', index: false },
  '/admin': { title: 'Administración | NEXOBRA', index: false },
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Igual que slugify() de js/state.js: "Cemento Portland 50 kg" → "cemento-portland-50-kg".
export function slugify(text) {
  return String(text || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

export function materialPath(id, denomination) {
  const slug = slugify(denomination);
  return `/material/${id}${slug ? '-' + slug : ''}`;
}

async function supabaseGet(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    // Cloudflare guarda la respuesta 10 minutos: un material o un proveedor
    // no cambian tan seguido, y así no se le pega a Supabase en cada visita.
    cf: { cacheTtl: 600, cacheEverything: true },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  return res.json();
}

/**
 * (01/12) Cartel con QR: pregunta a Supabase adónde va el código (qr_resolver
 * suma el escaneo). Asignado → 302 a la ficha del comercio. Sin asignar o si
 * Supabase no responde → la app, que muestra "todavía no activó su página"
 * (y, al admin, el buscador para asignarlo). Nunca se cachea: el destino
 * puede cambiar sin reimprimir el cartel.
 */
async function serveQr(request, env, codigo) {
  const base = (env && env.SUPABASE_URL) || SUPABASE_URL;
  const key = (env && env.SUPABASE_ANON_KEY) || SUPABASE_ANON_KEY;
  try {
    const res = await fetch(`${base}/rest/v1/rpc/qr_resolver`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_codigo: codigo }),
    });
    if (res.ok) {
      const info = await res.json();
      if (info && info.estado === 'asignado' && info.slug) {
        const origin = new URL(request.url).origin;
        const destino = `${origin}/proveedor/${encodeURIComponent(info.slug)}?utm_source=qr&utm_medium=cartel&qr=${codigo}${info.destino === 'resenas' ? '#resenas' : ''}`;
        return new Response(null, { status: 302, headers: { Location: destino, 'Cache-Control': 'no-store' } });
      }
    }
  } catch (err) { /* si Supabase no responde, la app lo vuelve a intentar */ }
  const page = await servePage(request, env, { title: 'Código QR | NEXOBRA', description: 'Cartel de NEXOBRA para comercios de materiales de construcción.', index: false, canonical: `/q/${codigo}` });
  const out = new Response(page.body, page);
  out.headers.set('Cache-Control', 'no-store');
  return out;
}

// (02/12) Páginas de las viviendas tipo de Costo por m² (js/casa.js, TIPOS). En prueba: noindex.
const VIVIENDAS_TIPO = {
  'compacta-2-dormitorios': { id: 'compacta2', nombre: 'Vivienda compacta de 2 dormitorios', desc: 'Casi cuadrada, un baño y sin galería' },
  '2-dormitorios-con-galeria': { id: 'lineal2', nombre: 'Vivienda de 2 dormitorios con galería', desc: 'Sobre la medianera, como el Prototipo A de IPRODHA' },
  '3-dormitorios': { id: 'lineal3', nombre: 'Vivienda de 3 dormitorios', desc: 'Lineal, con galería y segundo baño' },
  '3-dormitorios-en-l-con-suite': { id: 'L3', nombre: 'Vivienda de 3 dormitorios en L con suite', desc: 'Con cochera, porcelanato, cocina con alacena y placards' }
};
function serveViviendaTipo(request, env, slug) {
  // (02/12) Armá tu casa tiene su propia página (para técnicos y oficios)
  if (slug === 'arma-tu-casa') {
    const origin = new URL(request.url).origin;
    return servePage(request, env, {
      title: 'Armá tu casa: configurador y presupuesto por m² | NEXOBRA',
      description: 'Para técnicos y oficios: configurá una vivienda a medida (terreno, forma, cómo se construye, instalaciones y terminaciones) y mirá la planta, el 3D y el presupuesto con los precios del mes.',
      image: `${origin}/assets/casas/lineal2-3d.webp`,
      index: false,
      canonical: '/costo-m2/arma-tu-casa'
    });
  }
  const v = VIVIENDAS_TIPO[slug];
  if (!v) return servePage(request, env, NOT_FOUND_META, 404);
  const origin = new URL(request.url).origin;
  return servePage(request, env, {
    title: `${v.nombre}: cuánto cuesta construirla | NEXOBRA`,
    description: `${v.desc}. Planta, fachadas y precio por m² estimado con los precios del mes en Oberá, Misiones.`,
    image: `${origin}/assets/casas/${v.id}-3d.webp`,
    index: false,
    canonical: `/costo-m2/${slug}`
  });
}

/** La app (index.html) con los meta tags de esta página. status 404 para las que no existen. */
async function servePage(request, env, meta, status = 200) {
  const original = await env.ASSETS.fetch(new Request(new URL('/', request.url), request));
  if (!original.ok) return original;
  const origin = new URL(request.url).origin;
  const title = meta.title || DEFAULT_TITLE;
  const description = (meta.description || DEFAULT_DESCRIPTION).slice(0, 300);
  const image = meta.image || `${origin}${OG_IMAGE_PATH}`;
  const canonical = meta.canonical ? `${origin}${meta.canonical}` : null;
  const tags = `
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">
    ${meta.index === false ? '<meta name="robots" content="noindex">' : ''}
    ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ''}
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="NEXOBRA">
    <meta property="og:locale" content="es_AR">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:image" content="${escapeHtml(image)}">
    ${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}">` : ''}
    <meta name="twitter:card" content="summary_large_image">
  `;
  let rw = new HTMLRewriter();
  // (09/12) Datos estructurados sueltos (inicio y fichas de comercios): no se ven, los lee Google
  if (meta.ld && meta.ld.length) {
    const ldTags = meta.ld.map(SEO.jsonLd).join('');
    rw = rw.on('head', { element(el) { el.append(ldTags, { html: true }); } });
  }
  // (07/12) Contenido armado en el servidor (Ronda C): una página propia o un bloque bajo la ficha del material
  if (meta.ssr) {
    const ld = (meta.ssr.ld || []).map(SEO.jsonLd).join('');
    const caja = `<div id="ssr-view" class="view-section ssr-view" data-ssr="${meta.ssr.tipo}" data-path="${escapeHtml(meta.canonical || '')}">${meta.ssr.html}</div>`;
    if (meta.ssr.tipo === 'pagina') {
      rw = rw.on('#home-view', { element(el) { el.setAttribute('style', 'display: none;'); el.before(caja, { html: true }); } });
    } else {
      rw = rw.on('#material-view', { element(el) { el.after(caja, { html: true }); } });
    }
    rw = rw.on('head', { element(el) { el.append(ld, { html: true }); } });
  }
  const transformed = rw
    .on('title', { element(el) { el.remove(); } })
    .on('meta[name="description"]', { element(el) { el.remove(); } })
    .on('meta[name="robots"]', { element(el) { el.remove(); } })
    .on('meta[property^="og:"]', { element(el) { el.remove(); } })
    .on('meta[name^="twitter:"]', { element(el) { el.remove(); } })
    .on('link[rel="canonical"]', { element(el) { el.remove(); } })
    .on('head', { element(el) { el.append(tags, { html: true }); } })
    .transform(original);
  const headers = new Headers(transformed.headers);
  if (meta.index === false) headers.set('X-Robots-Tag', 'noindex');
  return new Response(transformed.body, { status, headers });
}

// (09/12) Para Google: quién es NEXOBRA (sitio y organización, desarrollada por HIDEAR Construcciones).
function ldInicio(origin) {
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'NEXOBRA', alternateName: 'Nexobra', url: `${origin}/`, inLanguage: 'es-AR' },
    {
      '@context': 'https://schema.org', '@type': 'Organization', name: 'NEXOBRA', url: `${origin}/`, logo: `${origin}/assets/icon-512.png`,
      description: 'Precios de materiales de construcción, proveedores y presupuestos de obra de Oberá y Misiones.',
      email: 'contacto@nexobra.com.ar', telephone: '+54 9 3755 28-3438', areaServed: 'Misiones, Argentina',
      parentOrganization: { '@type': 'Organization', name: 'HIDEAR Construcciones', url: 'https://www.hidearconstrucciones.com.ar/' }
    }
  ];
}
// (09/12) Ficha de un comercio para Google: nombre, rubro, dirección y teléfono (lo mismo que ya muestra la ficha pública)
function ldComercio(origin, slug, branch, provider) {
  const tel = branch.whatsapp_phone || provider.contact_phone || null;
  const ld = {
    '@context': 'https://schema.org', '@type': 'LocalBusiness', name: provider.business_name, url: `${origin}/proveedor/${slug}`,
    address: { '@type': 'PostalAddress', addressCountry: 'AR', addressRegion: branch.province || 'Misiones', ...(branch.locality ? { addressLocality: branch.locality } : {}), ...(branch.address ? { streetAddress: branch.address } : {}) }
  };
  if (provider.description) ld.description = provider.description.slice(0, 300);
  if (provider.logo_url) ld.image = provider.logo_url;
  if (tel) ld.telephone = tel;
  if (provider.rubro) ld.knowsAbout = provider.rubro;
  return [ld];
}

const NOT_FOUND_META = {
  title: 'Página no encontrada | NEXOBRA',
  description: 'Esta página no existe o se movió. Buscá materiales, proveedores y precios de referencia en NEXOBRA.',
  index: false,
};

async function serveProvider(request, env, slug) {
  try {
    const rows = await supabaseGet(`provider_branches?slug=eq.${encodeURIComponent(slug)}&active=eq.true`
      + `&select=name,locality,province,address,whatsapp_phone,providers(business_name,description,logo_url,contact_phone,category_id))`);
    const branch = Array.isArray(rows) ? rows[0] : null;
    if (!branch || !branch.providers) return servePage(request, env, NOT_FOUND_META, 404);
    const provider = branch.providers;
    // (09/12) Rubro para los datos de Google (aparte: si falla, la página sale igual)
    if (provider.category_id) {
      try { const c = await supabaseGet(`provider_categories?id=eq.${encodeURIComponent(provider.category_id)}&select=name`); provider.rubro = Array.isArray(c) && c[0] ? c[0].name : null; } catch (e) { /* sin rubro */ }
    }
    return servePage(request, env, {
      title: `${provider.business_name}${branch.locality ? ' en ' + branch.locality : ''} | NEXOBRA`,
      description: (provider.description ? provider.description.slice(0, 160) : '')
        || `Lista de precios y contacto de ${provider.business_name} en ${branch.locality || 'tu zona'}, en NEXOBRA, el nexo entre tu obra y los proveedores de tu zona.`,
      image: provider.logo_url || null,
      canonical: `/proveedor/${slug}`,
      ld: ldComercio(new URL(request.url).origin, slug, branch, provider),
    });
  } catch (err) {
    return servePage(request, env, { canonical: `/proveedor/${slug}` });
  }
}

async function serveMaterial(request, env, id, slugGiven) {
  try {
    const base = `materials?id=eq.${encodeURIComponent(id)}&active=eq.true&select=id,denomination,rubro,category,sale_unit`;
    // (14/12, Ronda 1) imagen_v (migración 073); si todavía no existe la columna, como antes
    let rows;
    try { rows = await supabaseGet(base + ',imagen_v'); } catch (e) { rows = await supabaseGet(base); }
    const m = Array.isArray(rows) ? rows[0] : null;
    if (!m) return servePage(request, env, NOT_FOUND_META, 404);
    const canonical = materialPath(m.id, m.denomination);
    // Un solo URL por material: si llegó con otro nombre (o sin nombre),
    // redirige al definitivo.
    const url = new URL(request.url);
    if (url.pathname !== canonical) {
      return Response.redirect(`${url.origin}${canonical}${url.search}`, 301);
    }
    const imgMeta = m.imagen_v ? `${url.origin}/img/m/${m.id}-800.webp?v=${m.imagen_v}` : undefined;
    // (07/12, Ronda C) Precio y mes en el título, y el bloque con el resumen
    try {
      const datos = await SEO.rpc(SUPABASE_URL, SUPABASE_ANON_KEY, 'seo_precios', { p_ids: [m.id], p_rubro: null, p_categoria: null, p_buscar: null, p_limite: 1 });
      if (Array.isArray(datos) && datos[0]) {
        const b = SEO.bloqueMaterial(url.origin, datos[0]);
        return servePage(request, env, { ...b.meta, image: imgMeta, ssr: { tipo: 'material', html: b.html, ld: b.ld } });
      }
    } catch (e) { /* sin la migración 067 o Supabase caído: como antes */ }
    return servePage(request, env, {
      title: `${m.denomination}: precio de referencia | NEXOBRA`,
      description: `Precio de referencia de ${m.denomination} (${[m.rubro, m.category].filter(Boolean).join(' · ')}), actualizado mes a mes y trazable, y ofertas de proveedores locales en NEXOBRA.`,
      canonical,
      image: imgMeta,
    });
  } catch (err) {
    return servePage(request, env, {});
  }
}

// (07/12, Ronda C) Páginas de precios armadas en el servidor
async function servePrecios(request, env) {
  const origin = new URL(request.url).origin;
  const resumen = {};
  await Promise.all(Object.keys(SEO.TEMAS).map(async (s) => {
    try {
      const items = await SEO.preciosDeTema(SUPABASE_URL, SUPABASE_ANON_KEY, s);
      const ps = items.map(m => Number(m.precio)).filter(x => x > 0);
      resumen[s] = { n: items.length, desde: ps.length ? Math.min(...ps) : 0 };
    } catch (e) { /* sin datos de ese tema */ }
  }));
  const pg = SEO.paginaIndice(origin, resumen);
  return servePage(request, env, { ...pg.meta, index: true, ssr: { tipo: 'pagina', html: pg.html, ld: pg.ld } });
}
async function serveTema(request, env, slug) {
  const origin = new URL(request.url).origin;
  let items = [];
  try { items = await SEO.preciosDeTema(SUPABASE_URL, SUPABASE_ANON_KEY, slug); } catch (e) { /* la página sale sin tabla */ }
  const pg = SEO.paginaTema(origin, slug, items);
  return servePage(request, env, { ...pg.meta, index: items.length > 0, ssr: { tipo: 'pagina', html: pg.html, ld: pg.ld } });
}
async function serveGuia(request, env, slug) {
  const origin = new URL(request.url).origin;
  let apu = null;
  try { apu = await SEO.rpc(SUPABASE_URL, SUPABASE_ANON_KEY, 'seo_apu', { p_apu: SEO.GUIAS[slug].apu }); } catch (e) { /* sin datos */ }
  const pg = SEO.paginaGuia(origin, slug, apu);
  return servePage(request, env, { ...pg.meta, index: !!apu, ssr: { tipo: 'pagina', html: pg.html, ld: pg.ld } });
}

function robotsTxt(origin) {
  const privadas = Object.entries(ROUTES).filter(([, r]) => r.index === false && !r.soon).map(([p]) => `Disallow: ${p}`);
  return [
    'User-agent: *',
    'Allow: /',
    ...privadas,
    'Disallow: /*?share=',
    'Disallow: /*?apu_share=',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

async function sitemapXml(origin) {
  const urls = Object.entries(ROUTES)
    .filter(([, r]) => r.index)
    .map(([p, r]) => ({ loc: `${origin}${p === '/' ? '/' : p}`, priority: r.priority }));
  // (07/12, Ronda C) Precios por tema y guías "cuánto cuesta"
  urls.push({ loc: `${origin}/precios`, priority: '0.9' });
  Object.keys(SEO.TEMAS).forEach(s => urls.push({ loc: `${origin}/precios/${s}`, priority: '0.8' }));
  Object.keys(SEO.GUIAS).forEach(s => urls.push({ loc: `${origin}/cuanto-cuesta/${s}`, priority: '0.7' }));
  try {
    const branches = await supabaseGet('provider_branches?active=eq.true&slug=not.is.null&select=slug');
    branches.forEach(b => urls.push({ loc: `${origin}/proveedor/${encodeURIComponent(b.slug)}`, priority: '0.6' }));
  } catch (err) { /* sin proveedores si Supabase no responde */ }
  try {
    // PostgREST devuelve hasta 1000 filas por pedido: se piden de a 1000.
    for (let from = 0; from < 20000; from += 1000) {
      const rows = await supabaseGet(`materials?active=eq.true&select=id,denomination,updated_at&order=id&offset=${from}&limit=1000`);
      rows.forEach(m => urls.push({
        loc: `${origin}${materialPath(m.id, m.denomination)}`,
        lastmod: m.updated_at ? String(m.updated_at).slice(0, 10) : null,
        priority: '0.5',
      }));
      if (rows.length < 1000) break;
    }
  } catch (err) { /* sin materiales si Supabase no responde */ }
  const body = urls.map(u => `  <url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.priority ? `<priority>${u.priority}</priority>` : ''}</url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

// (14/12, Ronda 1) /img/m/<ID>-<240|800>.webp y /img/a/<uuid>-240.webp: se piden a Supabase Storage
// una sola vez y quedan en la caché de Cloudflare (así no se gasta el tráfico de Supabase). La versión
// (?v=) cambia cada vez que el admin reemplaza la imagen, por eso se pueden guardar un año.
const IMG_BUCKETS = { m: 'materiales', a: 'anuncios' };
// (23/12, migración 088) Videos de los banners de la franja: /img/a/<id>-pc.mp4 o -cel.mp4. Se pasa el
// pedido de rango (Range) a Supabase, porque Safari en iPhone solo reproduce videos que responden por partes;
// la caché de Cloudflare (cf.cacheEverything) guarda el archivo completo y arma los rangos.
async function serveBanner(request, url, env, id, version) {
  const conVersion = /^\d{1,6}$/.test(url.searchParams.get('v') || '');
  const headers = {};
  const rango = request.headers.get('Range');
  if (rango) headers.Range = rango;
  let origen;
  try {
    origen = await fetch(`${(env && env.IMG_ORIGEN_PRUEBA) || SUPABASE_URL}/storage/v1/object/public/anuncios/${id}-${version}.mp4`,
      { headers, cf: { cacheTtl: 86400, cacheEverything: true } });
  } catch (e) {
    return new Response('No disponible', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!origen.ok && origen.status !== 206) return new Response('No encontrado', { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });
  const h = new Headers({
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': conVersion ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const k of ['Content-Length', 'Content-Range']) { const v = origen.headers.get(k); if (v) h.set(k, v); }
  return new Response(request.method === 'HEAD' ? null : origen.body, { status: origen.status, headers: h });
}

async function serveImagen(request, url, ctx, env) {
  const vid = url.pathname.match(/^\/img\/a\/([0-9a-f-]{36})-(pc|cel)\.mp4$/);
  if (vid) return serveBanner(request, url, env, vid[1], vid[2]);
  const m = url.pathname.match(/^\/img\/([ma])\/([A-Za-z0-9-]{3,60})-(240|800)\.webp$/);
  if (!m || (m[1] === 'a' && m[3] !== '240')) return new Response('No encontrado', { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });
  const conVersion = /^\d{1,6}$/.test(url.searchParams.get('v') || '');
  const cache = (typeof caches !== 'undefined' && caches.default) || null;
  const clave = new Request(`${url.origin}${url.pathname}${conVersion ? '?v=' + url.searchParams.get('v') : ''}`, { method: 'GET' });
  try {
    const guardada = cache ? await cache.match(clave) : null;
    if (guardada) return request.method === 'HEAD' ? new Response(null, guardada) : guardada;
  } catch (e) { /* sin caché: se pide a Supabase */ }
  let origen;
  try {
    origen = await fetch(`${(env && env.IMG_ORIGEN_PRUEBA) || SUPABASE_URL}/storage/v1/object/public/${IMG_BUCKETS[m[1]]}/${m[2]}-${m[3]}.webp`, { cf: { cacheTtl: 86400, cacheEverything: true } });
  } catch (e) {
    return new Response('No disponible', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!origen.ok) return new Response('No encontrado', { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });
  const res = new Response(origen.body, {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': conVersion ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(clave, res.clone()).catch(() => {}));
  return res;
}

// (22/11, seguridad) Headers de seguridad para las respuestas del Worker. Los
// archivos estáticos que no pasan por el Worker los reciben desde _headers.
// (26/11, hardening) La CSP completa pasa a bloquear (antes iba en "solo
// reporte" desde el 22/11). Sigue permitiendo inline porque el script del tema y
// los onclick lo necesitan; lo demás queda cerrado a los orígenes de la lista.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com https://cdn.sheetjs.com https://static.cloudflareinsights.com https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com", // (01/12) Turnstile
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:", // (23/12) videos de los banners de la franja (/img/a/…mp4)
  `connect-src 'self' ${SUPABASE_URL} ${SUPABASE_URL.replace('https://', 'wss://')} https://nominatim.openstreetmap.org https://cloudflareinsights.com https://cdn.jsdelivr.net https://unpkg.com https://cdn.sheetjs.com`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join('; ');
const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)',
  'Content-Security-Policy': CSP,
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};
function withSecurityHeaders(res) {
  if (!res) return res;
  // Las redirecciones de Response.redirect() tienen headers inmutables: se copian.
  const out = new Response(res.body, res);
  // (26/11) Se pisan siempre: el index.html servido desde ASSETS ya trae los de
  // _headers (con la CSP mínima), y las páginas tienen que llevar la completa.
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}

// ---------------------------------------------------------------------------
// (01/12) Lectura de tickets con IA para "Aportá un precio" (migración 055).
// La web manda la foto achicada (JPEG en base64) con el token de Supabase de la
// persona. Primero se registra el uso en Supabase (aportes_lectura_registrar:
// pide perfil verificado y tiene un tope por día) y después se la pasa a un
// modelo de visión de Workers AI (binding "AI" en wrangler.jsonc). La foto no
// se guarda acá. Lo que lee la IA vuelve como sugerencia: la persona confirma
// cada renglón antes de publicar.
// ---------------------------------------------------------------------------
const MODELO_TICKET = '@cf/meta/llama-3.2-11b-vision-instruct';
const PROMPT_TICKET = `Leé esta foto. Es un ticket, factura, presupuesto, captura de WhatsApp o cartel de precios de un corralón o comercio de materiales de construcción en Argentina.
Devolvé SOLO un JSON, sin texto antes ni después, con este formato:
{"comercio": "nombre del comercio o null", "fecha": "AAAA-MM-DD o null", "items": [{"texto": "descripción tal como figura", "cantidad": 1, "precio_unitario": 1234.5, "total": 1234.5}]}
Reglas: números sin separador de miles y con punto decimal. Si un dato no se ve, poné null. No inventes renglones. No incluyas subtotales, IVA, descuentos ni el total general como renglones.`;

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/** "12.345,67" / "12345.67" / 12345.67 → número (o null). */
function numeroTicket(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== 'string') return null;
  let t = v.replace(/[^0-9.,]/g, '');
  if (!t) return null;
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  else if (/\.\d{3}$/.test(t) && t.split('.').length >= 2) t = t.replace(/\./g, '');
  const n = parseFloat(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parsearTicket(salida) {
  const texto = typeof salida === 'string' ? salida : (salida && typeof salida.response === 'string' ? salida.response : JSON.stringify(salida && salida.response || salida || ''));
  let datos = null;
  const i = texto.indexOf('{'), j = texto.lastIndexOf('}');
  if (i >= 0 && j > i) { try { datos = JSON.parse(texto.slice(i, j + 1)); } catch (e) { datos = null; } }
  if (!datos && salida && typeof salida.response === 'object') datos = salida.response;
  if (!datos || typeof datos !== 'object') return { comercio: null, fecha: null, items: [], crudo: texto.slice(0, 600) };
  const fecha = typeof datos.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(datos.fecha) ? datos.fecha : null;
  const items = (Array.isArray(datos.items) ? datos.items : []).slice(0, 40).map((it) => {
    const cantidad = numeroTicket(it && it.cantidad) || 1;
    let unit = numeroTicket(it && it.precio_unitario);
    const total = numeroTicket(it && it.total);
    if (!unit && total) unit = total / cantidad;
    return { texto: String((it && it.texto) || '').slice(0, 160), cantidad, precio_unitario: unit ? Math.round(unit * 100) / 100 : null, total };
  }).filter((it) => it.texto && it.precio_unitario);
  return { comercio: typeof datos.comercio === 'string' ? datos.comercio.slice(0, 120) : null, fecha, items };
}

async function correrModeloTicket(env, bytes) {
  const pedido = { messages: [{ role: 'user', content: PROMPT_TICKET }], image: Array.from(bytes), max_tokens: 1200, temperature: 0.1 };
  try {
    return await env.AI.run(MODELO_TICKET, pedido);
  } catch (e) {
    // Llama 3.2 Vision pide aceptar la licencia de Meta una sola vez por cuenta
    if (/agree/i.test(String((e && e.message) || e))) {
      await env.AI.run(MODELO_TICKET, { prompt: 'agree' });
      return await env.AI.run(MODELO_TICKET, pedido);
    }
    throw e;
  }
}

async function leerTicket(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin) { try { if (new URL(origin).host !== url.host) return jsonResp({ error: 'Origen no permitido.' }, 403); } catch (e) { return jsonResp({ error: 'Origen no permitido.' }, 403); } }
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+[\w.-]+$/.test(auth)) return jsonResp({ error: 'Iniciá sesión para leer fotos.' }, 401);
  if (!env.AI) return jsonResp({ error: 'La lectura de fotos todavía no está activada. Cargá los precios a mano.' }, 503);
  if (Number(request.headers.get('Content-Length') || 0) > 3000000) return jsonResp({ error: 'La foto es muy pesada.' }, 413);
  let body;
  try { body = await request.json(); } catch (e) { return jsonResp({ error: 'Pedido inválido.' }, 400); }
  const b64 = String((body && body.imagen) || '').replace(/^data:image\/(jpeg|webp);base64,/, '');
  if (!b64 || b64.length > 2800000 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return jsonResp({ error: 'Foto inválida o muy pesada.' }, 400);

  const cupo = await fetch(`${SUPABASE_URL}/rest/v1/rpc/aportes_lectura_registrar`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!cupo.ok) {
    let e = {};
    try { e = await cupo.json(); } catch (x) { /* nada */ }
    if (e.hint === 'nexobra_verificar') return jsonResp({ error: e.message || 'Verificá tu perfil.', verificar: true }, 403);
    if (cupo.status === 401 || /JWT/i.test(e.message || '')) return jsonResp({ error: 'Tu sesión venció. Volvé a ingresar.' }, 401);
    return jsonResp({ error: e.message || 'No se pudo leer la foto.' }, 429);
  }
  const quedan = (await cupo.json().catch(() => ({}))).quedan;

  let bytes;
  try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch (e) { return jsonResp({ error: 'Foto inválida.' }, 400); }
  let salida;
  try { salida = await correrModeloTicket(env, bytes); } catch (e) {
    console.error('leer-ticket', e && e.message);
    return jsonResp({ error: 'La IA no pudo leer la foto. Probá con otra más nítida o cargá los precios a mano.' }, 502);
  }
  const datos = parsearTicket(salida);
  delete datos.crudo;
  return jsonResp({ ...datos, quedan });
}

export default {
  async fetch(request, env, ctx) {
    return withSecurityHeaders(await handleRequest(request, env, ctx));
  },
};

// (08/12) Dominio principal: nexobra.com.ar. nexoobra.com.ar y los www redirigen
// (301) a la misma ruta en nexobra.com.ar, para que Google vea un solo sitio.
// /.well-known queda en los dos (verificación de la app de Android y certificados).
const DOMINIO = 'nexobra.com.ar';
function redireccionDominio(url) {
  const h = url.hostname.toLowerCase();
  if (h === DOMINIO || url.pathname.startsWith('/.well-known/')) return null;
  if (h === 'www.' + DOMINIO || h === 'nexoobra.com.ar' || h === 'www.nexoobra.com.ar') {
    return Response.redirect(`https://${DOMINIO}${url.pathname}${url.search}`, 301);
  }
  return null;
}

async function handleRequest(request, env, ctx) {
  {
    const url = new URL(request.url);
    const path = url.pathname;
    const redir = redireccionDominio(url);
    if (redir) return redir;

    // (01/12) Aportes de precios: leer la foto de un ticket con IA (migración 055)
    if (path === '/api/leer-ticket') {
      if (request.method !== 'POST') return new Response('Método no permitido', { status: 405, headers: { Allow: 'POST' } });
      return leerTicket(request, env);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request);

    // (14/12, Ronda 1) Imágenes de materiales y logos de la franja (migración 073)
    if (path.startsWith('/img/')) return serveImagen(request, url, ctx, env);

    if (path === '/robots.txt') {
      return new Response(robotsTxt(url.origin), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
    }
    if (path === '/sitemap.xml') {
      return new Response(await sitemapXml(url.origin), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=21600' } });
    }

    // (26/11) Páginas legales: Cloudflare redirige /terminos.html → /terminos y,
    // si esa ruta caía acá, devolvía 404. Las sirven los assets (terminos.html).
    if (path === '/terminos' || path === '/privacidad') return env.ASSETS.fetch(request);

    // Archivos (cualquier cosa con extensión): tal cual, sin tocar.
    if (/\.[a-z0-9]{1,8}$/i.test(path)) return env.ASSETS.fetch(request);

    // "/catalogo/" → "/catalogo": una sola URL por página.
    if (path.length > 1 && path.endsWith('/')) {
      return Response.redirect(`${url.origin}${path.replace(/\/+$/, '')}${url.search}`, 301);
    }

    if (ROUTES[path]) {
      const r = ROUTES[path];
      // Los links compartidos (?share= / ?apu_share=) son de una persona: no se indexan.
      const privado = r.index === false || url.searchParams.has('share') || url.searchParams.has('apu_share');
      const ld = path === '/' && !privado ? ldInicio(url.origin) : null; // (09/12)
      return servePage(request, env, { ...r, index: !privado, canonical: path, ld });
    }

    // (01/12) QR dinámicos de los carteles: /q/<código> (migración 051)
    const qr = path.match(/^\/q\/([A-Za-z0-9]{5})$/);
    if (qr) return serveQr(request, env, qr[1].toUpperCase());

    const viv = path.match(/^\/costo-m2\/([a-z0-9-]+)$/);
    if (viv) return serveViviendaTipo(request, env, viv[1]);

    const prov = path.match(/^\/proveedor\/([^/]+)$/);
    if (prov) return serveProvider(request, env, decodeURIComponent(prov[1]));

    // (07/12, Ronda C) Precios y guías "cuánto cuesta"
    if (path === '/precios') return servePrecios(request, env);
    const tema = path.match(/^\/precios\/([a-z0-9-]+)$/);
    if (tema) return SEO.TEMAS[tema[1]] ? serveTema(request, env, tema[1]) : servePage(request, env, NOT_FOUND_META, 404);
    const guia = path.match(/^\/cuanto-cuesta\/([a-z0-9-]+)$/);
    if (guia) return SEO.GUIAS[guia[1]] ? serveGuia(request, env, guia[1]) : servePage(request, env, NOT_FOUND_META, 404);

    const mat = path.match(/^\/material\/([A-Za-z]+-\d+)(?:-([a-z0-9-]*))?$/);
    if (mat) return serveMaterial(request, env, mat[1].toUpperCase(), mat[2] || '');

    return servePage(request, env, NOT_FOUND_META, 404);
  }
}
