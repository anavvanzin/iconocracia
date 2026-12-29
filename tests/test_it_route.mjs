import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import worker from '../src/index.js';

const origin = 'https://iconocracia.com';
const site = new URL('../site/', import.meta.url);
const env = { ASSETS: { async fetch(request) {
  try {
    const pathname = new URL(request.url).pathname;
    return new Response(await readFile(new URL('.' + pathname, site)),
      { headers: { 'Content-Type': pathname.endsWith('.html') ? 'text/html' : 'application/octet-stream' } });
  } catch (error) {
    if (!['ENOENT', 'EISDIR'].includes(error.code)) throw error;
    return new Response(null, { status: 404 });
  }
} } };

test('Italian home keeps its canonical route and aliases', async () => {
  const page = await worker.fetch(new Request(origin + '/it/'), env);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Content-Type'), /text\/html/);
  const html = await page.text();
  assert.match(html, /<html lang="it" data-lang="it">/);
  assert.match(html, /rel="canonical" href="https:\/\/iconocracia\.com\/it\/"/);
  assert.match(html, /href="\/it\/acervo"/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\b145\b/);
  for (const path of ['/it', '/it.html', '/it/index', '/it/index.html']) {
    const alias = await worker.fetch(new Request(origin + path + '?test=1'), env);
    assert.equal(alias.status, 308, path);
    assert.equal(alias.headers.get('Location'), origin + '/it/?test=1');
  }
  const unknown = await worker.fetch(new Request(origin + '/it/inesistente'), env);
  assert.equal(unknown.status, 404);
  assert.match(await unknown.text(), /Pagina non trovata/);
});

test('sitemap includes Italian introduction without replacing existing routes', async () => {
  const res = await worker.fetch(new Request(origin + '/sitemap.xml'), env);
  const xml = await res.text();
  for (const path of ['/', '/acervo', '/en', '/it/']) assert.ok(xml.includes('<loc>' + origin + path + '</loc>'));
});

test('Italian introduction distinguishes the research project, atlas and thesis in the page and its previews', async () => {
  const page = await worker.fetch(new Request(origin + '/it/'), env);
  const html = await page.text();
  assert.ok(html.includes('href="/it/presentazione"'));
  const intro = await worker.fetch(new Request(origin + '/it/presentazione'), env);
  const body = (await intro.text()).split('<body>')[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  assert.match(body, /ICONOCRACIA è il mio progetto di ricerca/);
  assert.match(body, /Mnemosyne Viva è l’atlante transnazionale/);
  assert.match(body, /tesi di dottorato, Mármore à Margem/);
  assert.ok(body.includes('Mármore à Margem: Alegorias femininas no Brasil (1822–1922)'));
  assert.match(html, /<title>Mnemosyne Viva · Atlante del progetto ICONOCRACIA<\/title>/);
  assert.match(html, /property="og:title" content="Mnemosyne Viva · Atlante del progetto ICONOCRACIA"/);
  for (const attr of ['name="description"', 'property="og:description"']) {
    const description = html.split(attr + ' content="')[1]?.split('"')[0] ?? '';
    assert.match(description, /Mnemosyne Viva è l’atlante transnazionale del progetto di ricerca ICONOCRACIA/);
    assert.match(description, /tesi Mármore à Margem/);
  }
  assert.doesNotMatch(html, /ICONOCRACIA · Atlante di iconografia giuridica/i);
  assert.match(html, /href="\/it\/marmore-a-margem"/);
});
test('Italian edition covers each shared route and links to its language counterparts', async () => {
  const get = path => worker.fetch(new Request(origin + path), env);
  const xml = await (await get('/sitemap.xml')).text();
  for (const slug of ['', 'acervo', 'constelacoes', 'marmore-a-margem', 'nachleben', 'jogo', 'sobre', 'presentazione']) {
    const path = '/it/' + slug;
    assert.ok(xml.includes('<loc>' + origin + path + '</loc>'), path);
    const response = await get(path);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'));
    if (slug) {
      const slash = await get(path + '/?item=BR-005');
      assert.equal(slash.status, 308);
      assert.equal(slash.headers.get('location'), origin + path + '?item=BR-005');
      assert.equal((await get(path + '.html')).status, 200);
    }
    if (slug === 'presentazione') continue;
    assert.match(html, /<html lang="it" data-lang="it">/);
    assert.ok(html.includes('Atlante transnazionale del progetto di ricerca ICONOCRACIA. La tesi di dottorato Mármore à Margem'), path);
    for (const other of ['/' + slug, slug ? '/en/' + slug : '/en']) {
      const counterpart = await (await get(other)).text();
      assert.ok(counterpart.includes('hreflang="it" href="' + origin + path + '"'), other);
      assert.ok(counterpart.includes('href="' + path + '" hreflang="it"'), other);
      assert.ok(html.includes('href="' + other + '" hreflang='), path);
    }
  }
  for (const path of ['/it/data/stats.json', '/it/assets/app.js']) assert.equal((await get(path)).status, 200);
});
