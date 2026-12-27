import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEdition } from '../scripts/edition.mjs';

test('an article listed under both World and India is filed under India', () => {
  const now = Date.now(), a = { id: 'a', source: 'bbc', url: 'https://b.test/1', title: 'Monsoon arrives early in Kerala', summary: '', at: now - 1000, rank: 0 };
  const config = { sections: [{ id: 'world', name: 'World' }, { id: 'india', name: 'India', prefer: true }], sources: { bbc: 'BBC' }, feeds: [] };
  for (const order of [['world', 'india'], ['india', 'world']]) {
    const e = buildEdition({ articles: order.map(section => ({ ...a, section })), config, now });
    assert.deepEqual(e.stories.map(s => s.section), ['india']);
  }
});
