import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { asLocale, resolveLocale } from './resolve-locale.ts';

describe('asLocale', () => {
  it('reads the primary subtag of a tag in any common spelling', () => {
    assert.equal(asLocale('vi'), 'vi');
    assert.equal(asLocale('vi-VN'), 'vi');
    assert.equal(asLocale('zh-Hans-CN'), 'zh');
    assert.equal(asLocale('zh_TW'), 'zh');
    assert.equal(asLocale(' EN-gb '), 'en');
  });

  it('answers null for nothing or a language the app does not ship', () => {
    assert.equal(asLocale(null), null);
    assert.equal(asLocale(''), null);
    assert.equal(asLocale('fr-FR'), null);
  });
});

describe('resolveLocale', () => {
  it("prefers the account's choice over everything else", () => {
    assert.equal(resolveLocale({ account: 'vi', remembered: 'zh', device: ['en-US'] }), 'vi');
  });

  it('uses what this phone last applied until the account answers', () => {
    assert.equal(resolveLocale({ account: null, remembered: 'zh', device: ['vi-VN'] }), 'zh');
  });

  it("falls back to the first of the phone's languages the app ships", () => {
    assert.equal(resolveLocale({ device: ['fr-FR', 'vi-VN', 'en-US'] }), 'vi');
  });

  it('ignores an unknown stored value and ends at English', () => {
    assert.equal(resolveLocale({ account: 'xx', remembered: 'yy', device: ['fr'] }), 'en');
    assert.equal(resolveLocale({}), 'en');
  });
});
