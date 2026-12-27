import test from 'node:test';
import assert from 'node:assert/strict';
import { places, topics, treemap } from '../site/tags.js';

const story = (...titles) => ({ items: titles.map(title => ({ title, summary: '' })) });

test('topics finds recurring names and phrases, not ordinary words or countries', () => {
  const t = topics([
    story('Ministers debate capability centres in India', 'New rules for capability centres'), story('Banks open capability centers in Pune'),
    story('Why Trump wants a review'), story('Senate says Trump will sign'), story('Markets wait as Trump speaks'),
    story('A big Hit for theatre'), story('Storms hit the coast'), story('Floods hit the valley'),
  ], { min: 3 });
  const names = t.map(x => x.name.toLowerCase());
  assert.ok(names.some(n => /^capability cent(re|er)s$/.test(n)));
  assert.ok(names.includes('trump'));
  assert.ok(!names.includes('hit') && !names.includes('india'));
  assert.equal(t.find(x => x.name === 'Trump').articles, 3);
});

test('places matches countries, cities and nationalities as whole words', () => {
  const p = places([story('Protests in Tel Aviv', 'Israeli police respond'), story('Nigerian banks grow'), story('The Indiana Jones museum opens')]);
  assert.deepEqual(p.map(x => [x.name, x.articles]), [['Israel', 2], ['Nigeria', 1]]);
});

test('treemap fills its box with areas in proportion', () => {
  const r = treemap([6, 3, 2, 1], 400, 300), area = r.map(x => x.w * x.h);
  assert.ok(Math.abs(area.reduce((a, b) => a + b) - 120000) < 1e-6);
  assert.ok(Math.abs(area[0] / area[3] - 6) < 1e-6);
  assert.ok(r.every(x => x.x >= -1e-9 && x.y >= -1e-9 && x.x + x.w <= 400 + 1e-6 && x.y + x.h <= 300 + 1e-6));
});

test('player plays through its queue sentence by sentence, and resumes where it paused', async () => {
  const said = [];
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  let live; globalThis.speechSynthesis = { cancel() { live = null; }, speak(u) { said.push(u.text); live = u; } };
  const { Player } = await import('../site/player.js');
  const done = [], p = new Player({ text: s => [s.a, s.b], onchange() {}, onfinish: s => done.push(s.a), onerror() {} });
  const end = () => live.onend();
  p.load([{ a: 'One.', b: 'Rates rose 2.5% today. More soon.' }, { a: 'Two.', b: '' }]);
  end(); p.pause(); assert.equal(p.playing, false); p.play(); end(); end(); end();
  assert.deepEqual(said, ['One.', 'Rates rose 2.5% today.', 'Rates rose 2.5% today.', 'More soon.', 'Two.']);
  assert.deepEqual(done, ['One.', 'Two.']); assert.equal(p.playing, false);
});
