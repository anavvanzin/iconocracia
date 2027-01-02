import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
});

test('Italian route takes precedence over a stored English preference', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('iconocracia-lang', 'en'));
  await page.goto('/it/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
  await expect(page.locator('#atlas-lens')).toContainText('REGIMI INTERPRETATIVI');
  await page.locator('#night-toggle').click();
  await expect(page.locator('#night-toggle')).toHaveAttribute('aria-label', /Passa alla modalità/);
  await expect(page.locator('a[href="/it/presentazione"]')).toHaveCount(1);
});

test('Italian 404 shows the message and both recovery links in Italian', async ({ page }) => {
  const response = await page.goto('/it/inesistente');
  expect(response.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Questa pagina non esiste.', { useInnerText: true });
  await expect(main.getByRole('link', { name: 'Esplora l’archivio', exact: true })).toHaveAttribute('href', '/it/acervo');
  await expect(main.getByRole('link', { name: 'Torna alla pagina iniziale', exact: true })).toHaveAttribute('href', '/it/');
});

test('Italian filters preserve the thesis scope across editions', async ({ page }) => {
  await page.goto('/it/acervo?recorte=tese');
  const count = page.locator('#result-count');
  await expect(count).toContainText('53 di 337 schede');
  await expect(page.locator('#f-pais option[value="Brasil"]')).toHaveText('Brasile');
  await expect(page.locator('#ex-metadata')).toContainText('Filtro della tesi');
  const english = page.locator('a.ex-lang[hreflang="en"]');
  await expect(english).toHaveAttribute('href', /recorte=tese/);
  await page.locator('#f-pais').selectOption('Brasil');
  await expect(english).toHaveAttribute('href', /pais=Brasil/);
  await english.click();
  await expect(page.locator('#result-count')).toContainText('53 of 337 records');
  await page.locator('a.ex-lang[hreflang="it"]').click();
  await expect(count).toContainText('53 di 337 schede');
});

test('Italian curatorial text, research links and timeline', async ({ page }) => {
  await page.goto('/it/constelacoes');
  await expect(page.locator('#constellation-intro')).toContainText('Due appelli della nazione');
  await expect(page.locator('#constellation-items')).toContainText('Apri la scheda');
  await page.goto('/it/sobre');
  await expect(page.locator('.rl-list')).toContainText('Riscontro empirico');
  await expect(page.locator('.cm-btn').first()).toContainText('Contratto sessuale visivo');
  await page.goto('/it/marmore-a-margem');
  expect(await page.locator('.dossier-num').first().evaluate(el => getComputedStyle(el, '::before').content)).toContain('DOSSIER');
  await expect(page.locator('.lm-tabs')).toContainText('Atto I · Impero');
  await expect(page.locator('.lm-track--law')).toContainText('PIANO NORMATIVO');
});

test('Italian plates retain the Latin-only variant and downloadable captions', async ({ page, request }) => {
  await page.goto('/it/nachleben');
  const img = page.locator('.plate-card img').first();
  await expect(img).toHaveAttribute('src', /-italiano-/);
  const response = await request.get(await img.getAttribute('src'));
  expect(await response.text()).toContain('Dall’immagine, la mente.');
  await page.locator('#btn-lang-lat').click();
  await expect(img).toHaveAttribute('src', /-latin-/);
});

test('Italian Foundry displays the ten levers without changing the manifest', async ({ page }) => {
  await page.goto('/it/jogo');
  await expect(page.locator('#jogo-alavancas button')).toHaveCount(10);
  await expect(page.locator('#jogo-alavancas')).toContainText('disincorporazione');
  await expect(page.locator('#jogo-etapa-nome')).toHaveText('Fondativo');
  await expect(page.locator('#jogo-acao')).toHaveText('AVVIA LA FONDERIA');
});

test('Italian comparison includes translated media and access to individual records', async ({ page }) => {
  await page.goto('/it/acervo?comparar=BR-005,BR-003');
  await expect(page.locator('#compare-dialog-title')).toHaveText('Confronto tra opere');
  await expect(page.locator('.ex-compare-dialog')).toContainText('Olio su tela');
  await expect(page.locator('.ex-compare-dialog')).toContainText('Apri la scheda completa');
  await expect(page.locator('.ex-compare-dialog')).toContainText('Berretto frigio');
  await expect(page.locator('.ex-compare-dialog')).toContainText('Dare un volto alla Repubblica brasiliana');
});

test('All language controls fit in the header', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/it/acervo');
  await expect(page.locator('#result-count')).toContainText('337 di 337');
  const fits = await page.locator('.ex-header').evaluate(async header => {
    await document.fonts.ready;
    return header.scrollWidth <= header.clientWidth + 1;
  });
  expect(fits).toBe(true);
});

test('Italian atlas and plates fit narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  for (const path of ['/it/', '/it/nachleben']) {
    await page.goto(path);
    if (path === '/it/') await expect(page.locator('#atlas-lens')).toContainText('Fondativo');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('Italian search terms keep their matches across languages', async ({ page, request }) => {
  const catalog = await (await request.get('/data/acervo.json')).json();
  const expected = catalog.filter(item => item.regime === 'Fundacional').length;
  await page.goto('/it/acervo?q=Fondativo');
  const count = page.locator('#result-count');
  await expect(count).toContainText(expected + ' di ' + catalog.length);
  await page.locator('a.ex-lang[hreflang="en"]').click();
  await expect(count).toContainText(expected + ' of ' + catalog.length);
  await page.goto('/acervo?q=Fondativo&lang=pt');
  await expect(count).toContainText(expected + ' de ' + catalog.length);
});

test('Italian record translates the reading while preserving the original title and citation', async ({ page, request }) => {
  const catalog = await (await request.get('/data/acervo.json')).json();
  const work = catalog.find(item => item.id === 'BR-005');
  await page.goto('/it/acervo?visao=palco&item=BR-005');
  await expect(page.locator('#ex-title')).toContainText('Alegoria da República');
  await page.locator('#ex-open').click();
  await expect(page.locator('#dialog-title')).toHaveText(work.titulo);
  const details = page.locator('.ex-dialog-details');
  await expect(details).toContainText(work.citacao);
  await expect(details).toContainText('Dipinto allegorico della Repubblica brasiliana');
  await expect(details).toContainText('Nota sulla riproduzione');
  await expect(details).toContainText('Dare un volto alla Repubblica brasiliana');
  await expect(details).not.toContainText(work.descricao);
});

test('Translated motifs filter the same archive across editions', async ({ page }) => {
  await page.goto('/it/acervo?visao=palco&item=BR-009');
  await expect(page.locator('#ex-title')).toContainText('A Justiça');
  await page.locator('#ex-open').click();
  const justice = page.getByRole('button', { name: 'Giustizia', exact: true });
  await expect(justice).toHaveCount(1);
  await justice.click();
  await expect(page.locator('#q')).toHaveValue('Giustizia');
  await expect(page.locator('#ex-title')).toContainText('A Justiça');
  const count = page.locator('#result-count');
  const total = (await count.innerText()).split(' ')[0];
  await page.getByRole('link', { name: 'Leggi in inglese' }).click();
  await expect(count).toContainText(total + ' of 337');
  await expect(page.locator('#ex-title')).toContainText('A Justiça');
});

test('Italian dossier notes retain the source citation and title', async ({ page, request }) => {
  const { lotes } = await (await request.get('/data/jogo.json')).json();
  const work = lotes.find(lote => lote.id === 'BR-009');
  await page.goto('/it/jogo?lote=BR-009');
  await expect(page.locator('#jogo-lote-titulo')).toContainText('A Justiça');
  await page.locator('#jogo-acao').click();
  const drawer = page.locator('#jogo-gaveta');
  if (await drawer.isVisible() && await page.locator('#jogo-matriz').getAttribute('data-aberta') !== '1') {
    await drawer.click();
  }
  for (const [axis, target] of Object.entries(work.matriz)) {
    const lever = page.locator('#jogo-alavancas button[data-eixo="' + axis + '"]');
    if ((await lever.locator('.jogo-alavanca__alvo').textContent()) === 'da leggere') await lever.click();
    for (let n = 0; n < target; n++) await lever.click();
  }
  const dossier = page.locator('#jogo-dossie-corpo');
  await expect(dossier).toBeVisible();
  await expect(dossier.locator('h2')).toHaveText(work.titulo);
  await expect(dossier).toContainText(work.citacao);
  await expect(dossier).toContainText('Fuori dal periodo 1822–1922');
  await expect(dossier).toContainText('Opera chiave. Il confronto con BR-010');
});
