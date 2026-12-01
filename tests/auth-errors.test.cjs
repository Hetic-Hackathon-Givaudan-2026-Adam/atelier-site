const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/auth-errors.js'), 'utf8'), context);
const message = context.window.AtelierAuthErrors.message;

test('invalid credentials remain generic and are translated with and without a code', () => {
  assert.equal(message({ code: 'invalid_credentials' }), 'Email ou mot de passe incorrect.');
  assert.equal(message({ message: 'Invalid login credentials' }), 'Email ou mot de passe incorrect.');
  assert.equal(message({ code: 'user_not_found' }), message({ code: 'invalid_credentials' }));
});

test('confirmation, password strength, network failures and rate limits have useful messages', () => {
  assert.match(message({ code: 'email_not_confirmed' }), /Confirmez/);
  assert.match(message({ code: 'weak_password' }), /critères/);
  assert.match(message({ name: 'AuthRetryableFetchError' }), /connexion internet/);
  assert.match(message({ status: 429 }), /Patientez/);
});

test('sign-up failures explain the next action without exposing service details', () => {
  assert.match(message({ code: 'email_address_invalid' }), /adresse valide/);
  assert.match(message({ code: 'user_already_exists' }), /connectez-vous/);
  assert.match(message({ code: 'unexpected_failure' }), /problème technique/);
});

test('unknown errors cannot expose English or internal details to users', () => {
  const internal = 'Database error: table private.internal is missing';
  assert.equal(message({ message: internal }), 'Impossible de poursuivre pour le moment. Réessayez dans quelques instants.');
  assert(!message({ message: internal }).includes('private'));
});
