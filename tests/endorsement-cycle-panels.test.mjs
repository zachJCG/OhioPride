/* tests/endorsement-cycle-panels.test.mjs
 *
 * The queue splits applications into Next cycle, current, Previous cycle and
 * Not endorsed by the election year against today's date. Made-up rows only.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { cyclePanelOf, isPastCycle, currentCycleYear } from '../lib/endorsement-race.mjs';

// Dec 4, 2026: the 2026 general (Nov 3) is over, so 2027 is current.
const afterElection = new Date(2026, 11, 4, 12);
// Sep 1, 2026: 2026 is still current and 2027 is next.
const beforeElection = new Date(2026, 8, 1, 12);

test('current cycle rolls over after the general election', () => {
  assert.equal(currentCycleYear(beforeElection), 2026);
  assert.equal(currentCycleYear(afterElection), 2027);
});

test('a past cycle splits into Previous cycle and Not endorsed', () => {
  const at = afterElection;
  assert.equal(cyclePanelOf({ election_year: 2026, status: 'endorsed' }, at), 'previous');
  assert.equal(cyclePanelOf({ election_year: 2026, status: 'declined' }, at), 'not_endorsed');
  assert.equal(cyclePanelOf({ election_year: 2026, status: 'withdrawn' }, at), 'not_endorsed');
  // Never decided by the board: still not endorsed once the election is over.
  assert.equal(cyclePanelOf({ election_year: 2026, status: 'submitted' }, at), 'not_endorsed');
  assert.equal(cyclePanelOf({ election_year: 2026, status: 'under_review' }, at), 'not_endorsed');
  assert.equal(isPastCycle({ election_year: 2026 }, at), true);
});

test('current and next cycles stay in the working queue', () => {
  assert.equal(cyclePanelOf({ election_year: 2027, status: 'submitted' }, afterElection), 'current');
  assert.equal(cyclePanelOf({ election_year: 2028, status: 'submitted' }, afterElection), 'next');
  assert.equal(cyclePanelOf({ election_year: 2027, status: 'submitted' }, beforeElection), 'next');
  assert.equal(cyclePanelOf({ election_year: 2026, status: 'endorsed' }, beforeElection), 'current');
});

test('a row with no year counts as the current cycle', () => {
  assert.equal(cyclePanelOf({ election_year: null, status: 'submitted' }, afterElection), 'current');
  assert.equal(isPastCycle({}, afterElection), false);
});
