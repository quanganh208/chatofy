import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { accountInitials } from './account-initials.ts';

describe('accountInitials', () => {
  it('takes the first letters of the first and last words, as web does', () => {
    assert.equal(accountInitials('Parity Team', 'a@example.test'), 'PT');
    assert.equal(accountInitials('nguyễn văn an', 'a@example.test'), 'NA');
  });

  it('takes the first two characters of a one-word name', () => {
    assert.equal(accountInitials('Lan', 'a@example.test'), 'LA');
  });

  it('takes the first two characters when the first and last words are the same', () => {
    assert.equal(accountInitials('Anh Anh', 'a@example.test'), 'AN');
  });

  it('falls back to the email only when there is no name, as web does', () => {
    assert.equal(accountInitials(null, 'parity@example.test'), 'PA');
    assert.equal(accountInitials('   ', 'parity@example.test'), '');
  });

  it('never splits a character made of two code units', () => {
    assert.equal(accountInitials('😀 Smile', 'a@example.test'), '😀S');
  });
});
