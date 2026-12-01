const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/password-policy.js'), 'utf8'), context);
const missing = value => Array.from(context.window.AtelierPasswordPolicy.missing(value));

test('requires length, uppercase, lowercase, a digit and a special character independently', () => {
  assert(missing('Abc!').includes('8 caractères minimum'));
  assert(missing('abcdefg1!').includes('une majuscule (A–Z)'));
  assert(missing('ABCDEFG1!').includes('une minuscule (a–z)'));
  assert(missing('Abcdefgh1').includes('un caractère spécial (ex. : !, ?, @)'));
  assert(missing('Abcdefg!').includes('un chiffre'));
  assert.equal(missing('').length, 5);
});

test('accepts eight characters with all categories and recognises underscore', () => {
  assert.deepEqual(missing('Abcdef1!'), []);
  assert.deepEqual(missing('Abcdef1_'), []);
});

test('matches Supabase character groups while allowing accented letters elsewhere', () => {
  assert(missing('Abcdef1é').includes('un caractère spécial (ex. : !, ?, @)'));
  assert(missing('Abcdef1 ').includes('un caractère spécial (ex. : !, ?, @)'));
  assert(missing('Ébcdef1!').includes('une majuscule (A–Z)'));
  assert.deepEqual(missing('Abcdéé1!'), []);
  assert(missing('Abcdef1😀').includes('un caractère spécial (ex. : !, ?, @)'));
  assert(missing('Aabcd😀!').includes('8 caractères minimum'));
});
