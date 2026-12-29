/**
 * Mnemosyne Viva — editorial site worker (iconocracia.com)
 *
 * Serves the static `site/` assets via the ASSETS binding, plus:
 *   - GET /robots.txt        crawl policy, points at the sitemap
 *   - GET /sitemap.xml       generated at request time from site/data/stats.json
 *   - GET /pesquisa-e-metodo 301 → /sobre (the nav label's promised URL)
 *   - unknown paths          clean 404 with the site's own 404.html
 *
 * Responses to HTML routes are cached at the edge (short TTL, long SWR)
 * so the editorial pages are not re-rendered by the Worker on every hit.
 */

const BASE_URL = 'https://iconocracia.com';

const ITALIAN_PAGES = ['acervo', 'sobre', 'constelacoes', 'marmore-a-margem', 'jogo', 'nachleben', 'presentazione'].map(name => '/it/' + name);

/** Routes that own a real static page in site/. */
const KNOWN_ROUTES = new Set([
  '/',
  '/index',
  '/acervo',
  '/sobre',
  '/constelacoes',
  '/jogo',
  '/nachleben',
  '/marmore-a-margem',
  '/en',
  '/en/index',
  '/en/acervo',
  '/en/sobre',
  '/en/constelacoes',
  '/en/jogo',
  '/en/nachleben',
  '/en/marmore-a-margem',
  '/it',
  ...ITALIAN_PAGES,
]);

/** Legacy or promised URLs that permanently move elsewhere. */
const REDIRECTS = new Map([
  ['/pesquisa-e-metodo', '/sobre'],
  ['/home', '/'],
  ['/en/home', '/en'],
  ['/en/pesquisa-e-metodo', '/en/sobre'],
]);

const XML_HEADERS = { 'Content-Type': 'application/xml; charset=utf-8' };
const TEXT_HEADERS = { 'Content-Type': 'text/plain; charset=utf-8' };

/** Edge cache profile for editorial HTML: 5 min fresh, 1 day stale-while-revalidate. */
const HTML_CACHE = 'public, max-age=300, stale-while-revalidate=86400';

function normalizePath(pathname) {
  let path = pathname.replace(/\/+$/, '') || '/';
  if (path.endsWith('.html')) path = path.slice(0, -'.html'.length);
  return path;
}

function buildRobots() {
  return ['User-agent: *', 'Allow: /', '', `Sitemap: ${BASE_URL}/sitemap.xml`, ''].join('\n');
}

function buildSitemap(stats) {
  const total = stats && Number.isFinite(stats.total) ? stats.total : null;
  const urls = [
    { loc: `${BASE_URL}/`, priority: '1.0' },
    { loc: `${BASE_URL}/sobre`, priority: '0.9' },
    { loc: `${BASE_URL}/acervo`, priority: '0.9' },
    { loc: `${BASE_URL}/constelacoes`, priority: '0.7' },
    { loc: `${BASE_URL}/jogo`, priority: '0.8' },
    { loc: `${BASE_URL}/nachleben`, priority: '0.8' },
    { loc: `${BASE_URL}/marmore-a-margem`, priority: '0.9' },
    { loc: `${BASE_URL}/en`, priority: '0.9' },
    { loc: `${BASE_URL}/en/sobre`, priority: '0.8' },
    { loc: `${BASE_URL}/en/acervo`, priority: '0.8' },
    { loc: `${BASE_URL}/en/constelacoes`, priority: '0.7' },
    { loc: `${BASE_URL}/en/jogo`, priority: '0.8' },
    { loc: `${BASE_URL}/en/nachleben`, priority: '0.7' },
    { loc: `${BASE_URL}/en/marmore-a-margem`, priority: '0.8' },
    ...ITALIAN_PAGES.map(path => ({ loc: BASE_URL + path, priority: '0.8' })),
    { loc: `${BASE_URL}/it/`, priority: '0.7' },
  ];
  const body = urls
    .map(
      (u) =>
        `  <url><loc>${u.loc}</loc><changefreq>weekly</changefreq><priority>${u.priority}</priority></url>`,
    )
    .join('\n');
  const comment = total
    ? `  <!-- acervo: ${total} itens; fichas individuais entram no sitemap quando as páginas estáticas forem geradas -->\n`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${comment}${body}\n</urlset>\n`;
}

async function fetchSiteStats(env) {
  try {
    const res = await env.ASSETS.fetch(new Request(`${BASE_URL}/data/stats.json`));
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null; // sitemap must never fail because of stats
  }
}

/** Serve a static page from site/, honoring the editorial cache profile. */
async function servePage(env, assetPath, status = 200) {
  const res = await env.ASSETS.fetch(new Request(new URL(assetPath, BASE_URL)));
  if (!res.ok) {
    return new Response('Not found', { status: 404, headers: TEXT_HEADERS });
  }
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', HTML_CACHE);
  return new Response(res.body, { status, headers });
}

// Reuse the original Latin drawings. The Italian line occupies the caption
// area of the bilingual editions, including in standalone SVG downloads.
const plateCaptions = new Map([
  ['01-ex-imagine-mens', 'Dall’immagine, la mente.'],
  ['02-imago-superest', 'L’immagine sopravvive e parla.'],
  ['03-forma-manens', 'La forma permane, la memoria vive.'],
  ['04-pathos-in-figura', 'L’intensità emotiva che sopravvive nella forma.'],
  ['05-in-umbra-imago', 'Nell’ombra l’immagine, nell’immagine la verità.'],
]);

async function italianPlate(env, slug, tone) {
  const url = new URL('/assets/plates/' + slug + '-latin-' + tone + '.svg', BASE_URL);
  const asset = await env.ASSETS.fetch(new Request(url));
  if (!asset.ok) return asset;
  const color = tone === 'dark' ? '#e9dfc9' : '#1c1915';
  const caption = '<text x="400" y="860" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-style="italic" fill="' + color + '">' + plateCaptions.get(slug) + '</text>';
  return new Response((await asset.text()).replace('</svg>', caption + '</svg>'), {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': HTML_CACHE },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = normalizePath(url.pathname);

    if (url.pathname === '/robots.txt') {
      return new Response(buildRobots(), { headers: TEXT_HEADERS });
    }

    if (url.pathname === '/sitemap.xml') {
      const stats = await fetchSiteStats(env);
      return new Response(buildSitemap(stats), { headers: XML_HEADERS });
    }

    // Defense-in-depth: rewrite trapped relative asset and data calls from /en/ and /it/
    if (/^\/(?:en|it)\/(?:assets|data)\//.test(url.pathname)) {
      const strippedPath = url.pathname.slice(3); // strip language prefix
      const assetRequest = new Request(new URL(strippedPath, url.origin), request);
      return env.ASSETS.fetch(assetRequest);
    }

    const plate = /^\/assets\/plates\/([a-z0-9-]+)-italiano-(light|dark)\.svg$/.exec(url.pathname);
    if (plate && plateCaptions.has(plate[1])) return italianPlate(env, plate[1], plate[2]);

    if (REDIRECTS.has(path)) {
      return Response.redirect(`${BASE_URL}${REDIRECTS.get(path)}`, 301);
    }

    // A trailing slash makes these pages' relative assets resolve in a subdir.
    const SLASH_PATHS = [
      '/acervo',
      '/sobre',
      '/constelacoes',
      '/jogo',
      '/nachleben',
      '/marmore-a-margem',
      ...ITALIAN_PAGES,
      '/en',
      '/en/acervo',
      '/en/sobre',
      '/en/constelacoes',
      '/en/jogo',
      '/en/nachleben',
      '/en/marmore-a-margem',
    ];
    if (SLASH_PATHS.includes(path) && url.pathname.endsWith('/')) {
      url.pathname = path;
      return Response.redirect(url.href, 308);
    }

    if ((path === '/it' || path === '/it/index') && url.pathname !== '/it/') {
      url.pathname = '/it/';
      return Response.redirect(url.href, 308);
    }

    if (KNOWN_ROUTES.has(path)) {
      let asset;
      if (path === '/' || path === '/index') asset = '/index.html';
      else if (path === '/en' || path === '/en/index') asset = '/en/index.html';
      else if (path === '/it') asset = '/it/index.html';
      else asset = `${path}.html`;
      return servePage(env, asset);
    }

    if (path.startsWith('/it/')) return servePage(env, '/it/404.html', 404);

    // Anything else: only assets (css/js/images/data) fall through.
    const isAsset = /\.[a-z0-9]+$/i.test(url.pathname);
    if (isAsset) {
      const res = await env.ASSETS.fetch(request);
      // WebPs do acervo e woff2 (nomeados por hash) quase nunca mudam: 1 semana
      // fresco + 30 dias de stale-while-revalidate. O resto segue o perfil editorial.
      const immutable = /\.(webp|woff2)$/i.test(url.pathname);
      if (!immutable) return res;
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'public, max-age=604800, stale-while-revalidate=2592000');
      return new Response(res.body, { status: res.status, headers });
    }

    return servePage(env, '/404.html', 404);
  },
};
