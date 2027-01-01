import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFile(new URL('../site/' + path, import.meta.url), 'utf8');

async function italianLabels(...scripts) {
  const context = { window: {} };
  for (const script of ['archive-terms', ...scripts, 'italiano']) {
    runInNewContext(await read('assets/' + script + '.js'), context);
  }
  return context.window.IconocraciaIT.label;
}

test('Italian archive covers narrative descriptions and readings without matching on record IDs', async () => {
  const label = await italianLabels('italiano-schede');
  const records = JSON.parse(await read('data/acervo.json'));
  for (const item of records) {
    // A repeated title is bibliographic copy. Britannia is also the Italian name.
    if (item.descricao && item.descricao !== item.titulo && item.descricao !== 'Britannia') {
      assert.notEqual(label(item.descricao), item.descricao, item.id + ' description');
    }
    for (const { claim_text } of item.iconographic_metadata?.panofsky?.interpretation || []) {
      if (claim_text) assert.notEqual(label(claim_text), claim_text, item.id + ' reading');
    }
    for (const value of [item.credito, item.notas_curatoriais]) {
      if (value) assert.notEqual(label(value), value, item.id + ' reproduction metadata');
    }
  }
  const revised = records.find(item => item.id === 'BR-005').descricao + ' [revised]';
  assert.equal(label(revised), revised);
});

test('Italian Foundry translates all dossier prose independently of the archive script', async () => {
  const label = await italianLabels();
  const { lotes } = JSON.parse(await read('data/jogo.json'));
  for (const item of lotes) {
    for (const value of [item.descricao, item.nota_escopo, item.codificacao.notas, item.codificacao.regime_justificativa]) {
      if (value) assert.notEqual(label(value), value, item.id + ' dossier');
    }
  }
});
