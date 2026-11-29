import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRoomInput } from './parse-room-input.ts';

const ROOM = 'ckz1x2y3a0000qwer1234asdf';

describe('parseRoomInput', () => {
  it('reads the id on its own, trimmed', () => {
    assert.equal(parseRoomInput(`  ${ROOM}\n`), ROOM);
  });

  it('reads the id from web’s meeting link and the app’s', () => {
    assert.equal(parseRoomInput(`https://chatofy.app/conference/${ROOM}`), ROOM);
    assert.equal(parseRoomInput(`https://chatofy.app/conference/${ROOM}/ended?x=1`), ROOM);
    assert.equal(parseRoomInput(`chatofy://conference/${ROOM}`), ROOM);
    assert.equal(parseRoomInput(`https://chatofy.app/join?room=${ROOM}`), ROOM);
  });

  it('refuses text that is not a minted room id', () => {
    assert.equal(parseRoomInput('hello world'), null);
    assert.equal(parseRoomInput('https://chatofy.app/conference/'), null);
    assert.equal(parseRoomInput(''), null);
  });
});
