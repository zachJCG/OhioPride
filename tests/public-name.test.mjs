// The "First L." roster rule. public.founding_member_public_name() in
// supabase/migrations/20261203000000_founding_members_safe_display_name.sql
// is its SQL twin and was checked against these same full_name cases.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { publicDisplayName } from '../lib/public-name.mjs';

describe('publicDisplayName (full_name only, the SQL twin cases)', () => {
  const cases = [
    ['Zachary V Smith', 'Zachary S.'],
    ['Jesse Shepherd', 'Jesse S.'],
    ['Cher', 'Cher'],
    ['john doe jr.', 'john D.'],
    ['Smith, Jr., Bob', 'Smith B.'],
    ['  ana   de la cruz ', 'ana C.'],
    ['someone@example.com', null],
    ['', null],
    [null, null],
  ];
  for (const [full, want] of cases) {
    it(`${JSON.stringify(full)} -> ${JSON.stringify(want)}`, () => {
      assert.equal(publicDisplayName({ full_name: full }), want);
    });
  }
});

describe('publicDisplayName never publishes an email or a legal surname', () => {
  it('ignores an email in first_name and uses full_name instead', () => {
    assert.equal(publicDisplayName({ first_name: 'a@b.co', full_name: 'Test Person' }), 'Test P.');
  });
  it('drops a suffix from last_name', () => {
    assert.equal(publicDisplayName({ first_name: 'Test', last_name: 'Person Jr.' }), 'Test P.');
  });
  it('keeps a two-word first name', () => {
    assert.equal(publicDisplayName({ first_name: 'Mary Ann', last_name: 'Lee' }), 'Mary Ann L.');
  });
});
