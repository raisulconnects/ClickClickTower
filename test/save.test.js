import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSave, plural, resultMessage } from '../src/shared/save.js';

function withStorage(entries, run) {
  const store = new Map(Object.entries(entries));
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  try { return run(store); } finally { delete globalThis.localStorage; }
}

test('the single-game save moves into the tower section', () => {
  withStorage({ 'click-click-tower': '{"best":77,"bestHeight":41,"style":"marble","music":false,"sound":true}' }, (store) => {
    const save = loadSave();
    assert.deepEqual(save.data, { music: false, sound: true, games: { tower: { best: 77, bestHeight: 41, style: 'marble' } } });
    assert.equal(save.best('tower'), 77);
    save.persist();
    assert.deepEqual(JSON.parse(store.get('click-click-arcade')), save.data);
  });
});
test('an arcade save wins over the old one', () => {
  withStorage({ 'click-click-tower': '{"best":77}', 'click-click-arcade': '{"games":{"tower":{"best":90}}}' }, () => {
    const { data, best } = loadSave();
    assert.equal(best('tower'), 90);
    assert.equal(data.music, true);
  });
});
test('game sections keep saved values, gain defaults and stay live', () => {
  withStorage({ 'click-click-arcade': '{"games":{"helix":{"best":5}}}' }, () => {
    const save = loadSave();
    const helix = save.game('helix', { best: 0, style: 'a' });
    assert.deepEqual(helix, { best: 5, style: 'a' });
    helix.best = 9;
    assert.equal(save.best('helix'), 9);
    assert.equal(save.best('unknown'), 0);
  });
});
test('a record is written straight away, and a lower score never replaces it', () => {
  withStorage({}, (store) => {
    const save = loadSave();
    save.game('merge', { best: 0 });
    save.record('merge', 40);
    save.record('merge', 25);
    assert.equal(JSON.parse(store.get('click-click-arcade')).games.merge.best, 40);
  });
});
test('broken or blocked storage starts fresh instead of crashing', () => {
  for (const bad of ['{oops', 'null', '7', '{"games":null}']) {
    withStorage({ 'click-click-arcade': bad }, () => assert.deepEqual(loadSave().data, { music: true, sound: true, games: {} }));
  }
  const save = loadSave(); // no localStorage at all
  assert.equal(save.game('tower', { best: 0 }).best, 0);
  save.persist();
});
test('result messages', () => {
  assert.equal(resultMessage(10, 0), 'Great first run!');
  assert.equal(resultMessage(31, 30), 'New best score!');
  assert.equal(resultMessage(30, 30), 'You matched your best!');
  assert.equal(resultMessage(29, 30), 'Just 1 point from your best!');
  assert.equal(resultMessage(10, 100), '90 points from your best');
  assert.equal(plural(2, 'block'), '2 blocks');
});
