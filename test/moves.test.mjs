// Tests for worker/moves.js: teams the newest schedule has moved before the standings show it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMoves } from '../worker/moves.js';

const rows = (...teams) => teams.map((t) => `<tr><td>${t}</td></tr>`).join('');
const league = (name, group = 'Male') => ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, group });

/** `divisions`: { name: [standings teams, { group: scheduled teams }] }. Returns a function giving a division's moves. */
function setup(divisions) {
  const leagues = Object.keys(divisions).map((name) => league(name, /Female/.test(name) ? 'Female' : 'Male'));
  const loads = [];
  const load = async (l) => {
    loads.push(l.name);
    const [teams, groups] = divisions[l.name];
    if (!groups) return null;
    return {
      teams,
      groups: Object.fromEntries(Object.entries(groups).map(([name, g]) => [name, rows(...g)])),
      scheduled: [...new Set(Object.values(groups).flat())],
    };
  };
  const moves = (name) => findMoves(leagues.find((l) => l.name === name), leagues, load);
  return { moves, loads };
}

test('a moved team is noted in both its old and new division', async () => {
  const { moves, loads } = setup({
    'U13 A2': [['Kings', 'Stonewall'], { 'U13 A2': ['Kings'] }],
    'U13 A3': [['Kings', 'Bruins'], { 'U13 A3': ['Kings', 'Bruins', 'Stonewall'] }],
    'U13 A4': [['Stonewall'], { 'U13 A4': ['Stonewall'] }], // another Stonewall, staying put
    'U15 A2': [['Kings'], { 'U15 A2': ['Kings', 'Stonewall'] }], // another age
    'U13 Female A1': [['Kings'], { 'U13 Female A1': ['Kings', 'Stonewall'] }],
  });
  const move = { team: 'Stonewall', from: { id: 'u13-a2', name: 'U13 A2' }, to: { id: 'u13-a3', names: ['U13 A3'] } };
  assert.deepEqual(await moves('U13 A2'), [move]);
  assert.deepEqual(await moves('U13 A3'), [move]);
  loads.length = 0;
  assert.deepEqual(await moves('U13 A4'), []);
  assert.deepEqual(loads, ['U13 A4'], 'nothing out of place: no other division read');
});

test('a team that could be in either of two split-off groups names both; one split off its own division has not moved', async () => {
  const { moves } = setup({
    'U11 Female A1': [['Polar Bears', 'Chill'], { 'U11 Female A1 - A': ['Polar Bears'], 'U11 Female A1 - B': ['Polar Bears', 'Chill'] }],
    'U11 Female A2': [['Polar Bears', 'Storm'], { 'U11 Female A2': ['Storm'] }],
  });
  const expected = [{
    team: 'Polar Bears',
    from: { id: 'u11-female-a2', name: 'U11 Female A2' },
    to: { id: 'u11-female-a1', names: ['U11 Female A1 - A', 'U11 Female A1 - B'] },
  }];
  assert.deepEqual(await moves('U11 Female A1'), expected);
  assert.deepEqual(await moves('U11 Female A2'), expected);
});

test('no guess when it is unclear where a team went, or a division has no schedule rows', async () => {
  const { moves } = setup({
    'U13 A1': [['Stonewall'], { 'U13 A1': ['Kings'] }],
    'U13 A2': [['Kings'], { 'U13 A2': ['Kings', 'Stonewall'] }],
    'U13 A3': [['Bruins'], { 'U13 A3': ['Bruins', 'Stonewall'] }],
    'U13 A4': [['Stonewall'], null],
  });
  assert.deepEqual(await moves('U13 A1'), []);
  assert.deepEqual(await moves('U13 A4'), []);
});
