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

test('Italian introduction is a standalone canonical route', async () => {
  const page = await worker.fetch(new Request(origin + '/it/'), env);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Content-Type'), /text\/html/);
  const html = await page.text();
  assert.match(html, /<html lang="it">/);
  assert.match(html, /rel="canonical" href="https:\/\/iconocracia\.com\/it\/"/);
  assert.match(html, /href="\/acervo" hreflang="pt-BR"/);
  assert.doesNotMatch(html, /\b145\b/);
  for (const path of ['/it', '/it.html', '/it/index', '/it/index.html']) {
    const alias = await worker.fetch(new Request(origin + path + '?test=1'), env);
    assert.equal(alias.status, 308, path);
    assert.equal(alias.headers.get('Location'), origin + '/it/?test=1');
  }
  const unknown = await worker.fetch(new Request(origin + '/it/acervo'), env);
  assert.equal(unknown.status, 404);
});

test('sitemap includes Italian introduction without replacing existing routes', async () => {
  const res = await worker.fetch(new Request(origin + '/sitemap.xml'), env);
  const xml = await res.text();
  for (const path of ['/', '/acervo', '/en', '/it/']) assert.ok(xml.includes('<loc>' + origin + path + '</loc>'));
});

test('Italian introduction distinguishes the research project, atlas and thesis in the page and its previews', async () => {
  const page = await worker.fetch(new Request(origin + '/it/'), env);
  const html = await page.text();
  const body = html.split('<body>')[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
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
  assert.match(html, /href="\/marmore-a-margem" hreflang="pt-BR"/);
});
