import test from 'node:test';
import assert from 'node:assert/strict';
import { arcs, compare, contenders, fill, MEASURES, PLANS } from '../site/facts.js';
import { growThreads, mergeThreads, steps } from '../site/threads.js';

const HOUR = 36e5, now = Date.parse('2026-01-10T12:00:00Z');
let n = 0;
const art = (source, title, summary = '', hoursAgo = 1, extra = {}) => ({ id: `a${n++}`, source, title, summary, at: now - hoursAgo * HOUR, url: `https://n.test/${n}`, section: 'world', ...extra });
const story = (items, extra = {}) => ({ id: items[0].id, section: 'world', outlets: new Set(items.map(a => a.source)).size, score: 1, items, ...extra });
const name = a => a.source.toUpperCase(), find = (c, text) => c.facts.find(f => f.text === text);

test('compare counts who mentions a name, matching a surname to the full name', () => {
  const c = compare(story([art('a', 'Voters across the country back Maria Lopez in Chile'), art('b', 'Chile picks its leader', 'Ms Lopez won 52% of the vote.'), art('c', 'Polls close in Chile')]), name);
  assert.equal(find(c, 'Chile').n, 3);
  assert.equal(find(c, 'Maria Lopez').n, 2);
  assert.equal(find(c, '52%').n, 1);
});

test('compare flags tolls that differ, but not years or another country’s toll', () => {
  const differ = compare(story([art('a', 'Fire in Peru kills 13'), art('b', 'At least 15 people killed in Peru fire'), art('c', 'Peru fire: 13 dead')]), name).facts.find(f => f.differ);
  assert.equal(differ.text, '13 killed'); assert.equal(differ.n, 2);
  assert.deepEqual(differ.says.map(s => s.state), [1, 2, 1]);
  assert.ok(!compare(story([art('a', 'Heat in Bolivia kills 13'), art('b', 'Floods in Ecuador kill 17')]), name).facts.some(f => f.differ));
  assert.ok(!compare(story([art('a', 'Two brothers killed 2024 bill in Peru'), art('b', 'Peru vote held 2025')]), name).facts.some(f => f.differ));
});

test('plans add up to their minutes and are filled without repeats', () => {
  for (const [total, , sizes] of PLANS) assert.equal(sizes.reduce((a, b) => a + b), total);
  const stories = ['world', 'world', 'world', 'india', 'science', 'climate'].map((section, i) => story([art('a', `Story ${i}`)], { section }));
  const set = fill([4, 3, 1, 1, 1], stories, s => s === stories[0]);
  assert.equal(new Set(set.map(x => x.s)).size, 5);
  assert.ok(set.filter(x => x.s.section === 'world').length <= 2);
  assert.ok(!set.some(x => x.s === stories[0]), 'unread stories come first');
});

test('weight mixes the leaders of every measure', () => {
  const wide = story([art('a', 'Summit opens', '', 30), art('b', 'Summit begins', '', 30), art('c', 'Leaders meet', '', 30)]), india = story([art('a', 'Rains reach Kerala', '', 30)]), quick = story([art('a', 'Storm nears', '', 1), art('a', 'Storm lands', '', 2)]);
  const rest = Array.from({ length: 12 }, (_, i) => story([art('a', `Quiet item ${i}`, '', 40)]));
  const picks = contenders([...rest, wide, india, quick], now);
  assert.equal(picks.length, 9);
  for (const s of [wide, india, quick]) assert.ok(picks.includes(s));
  assert.ok(MEASURES[1][1](india, now) > MEASURES[1][1](wide, now));
});

test('dial rings never hold two stories at once', () => {
  const list = arcs(Array.from({ length: 9 }, (_, i) => story([art('a', 'x', '', 20 - i), art('b', 'y', '', 12 - i)])), now);
  assert.ok(list.length > 3);
  for (const x of list) for (const y of list) if (x !== y && x.lane === y.lane) assert.ok(x.a > y.b || y.a > x.b);
});

test('threads outlive the edition, grow, and never store an article twice', () => {
  const first = art('a', 'Bridge closes after cracks found', '', 90), second = art('b', 'Engineers inspect closed bridge', '', 60), third = art('a', 'Bridge may reopen in spring', '', 2);
  const day1 = growThreads([], [story([first, second])], now - 50 * HOUR), day2 = growThreads(day1, [story([third, second])], now);
  assert.equal(day2.length, 1); assert.equal(day2[0].id, day1[0].id);
  assert.deepEqual(day2[0].items.map(a => a.id), [first.id, second.id, third.id]);
  assert.equal(growThreads(day2, [], now + 46 * 24 * HOUR).length, 0);
});

test('merging archives keeps everything from both', () => {
  const [a, b, c, d] = [80, 60, 40, 20].map((h, i) => art('a', `Development number ${i}`, '', h));
  const merged = mergeThreads(growThreads([], [story([b, a])], now), growThreads([], [story([d, c, b])], now), now);
  assert.equal(merged.length, 1); assert.equal(merged[0].items.length, 4);
  assert.equal(mergeThreads(merged, merged, now)[0].items.length, 4);
  assert.equal(mergeThreads([], merged, now)[0].items.length, 4);
});

test('steps folds near-identical reports together', () => {
  const s = steps([art('a', 'Transport chief resigns over bridge', '', 9), art('b', 'Transport chief resigns over bridge letters', '', 8), art('a', 'One lane could open in January', '', 2)]);
  assert.deepEqual(s.map(x => x.also.length), [1, 0]);
});
