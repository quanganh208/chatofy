import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { greetingKey } from './greeting.ts';

describe('greetingKey', () => {
  it('greets the morning from five until noon', () => {
    assert.equal(greetingKey(5), 'mobile.home.greetingMorning');
    assert.equal(greetingKey(11), 'mobile.home.greetingMorning');
  });

  it('greets the afternoon from noon until six', () => {
    assert.equal(greetingKey(12), 'mobile.home.greetingAfternoon');
    assert.equal(greetingKey(17), 'mobile.home.greetingAfternoon');
  });

  it('greets the evening after six and through the small hours', () => {
    assert.equal(greetingKey(18), 'mobile.home.greetingEvening');
    assert.equal(greetingKey(0), 'mobile.home.greetingEvening');
    assert.equal(greetingKey(4), 'mobile.home.greetingEvening');
  });
});
