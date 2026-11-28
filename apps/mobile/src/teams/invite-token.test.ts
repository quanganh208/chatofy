import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inviteTokenFrom } from './invite-token.ts';

const TOKEN = 'a'.repeat(40) + '_-Z';

describe('inviteTokenFrom', () => {
  it('reads the token from a web link, an app link, or on its own', () => {
    assert.equal(inviteTokenFrom(`https://chatofy.app/invite?token=${TOKEN}`), TOKEN);
    assert.equal(inviteTokenFrom(`chatofy://invite?lang=vi&token=${TOKEN}#x`), TOKEN);
    assert.equal(inviteTokenFrom(`  ${TOKEN}\n`), TOKEN);
  });

  it('refuses anything without a token of the right shape', () => {
    assert.equal(inviteTokenFrom('https://chatofy.app/invite?token=short'), null);
    assert.equal(inviteTokenFrom('hello'), null);
    assert.equal(inviteTokenFrom(undefined), null);
  });
});
