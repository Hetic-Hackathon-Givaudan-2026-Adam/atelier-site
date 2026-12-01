const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = {window:{}};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/proposal-review.js'), 'utf8'), context);
const review = context.window.AtelierProposalReview;
const state = {product:'Crème pour les mains', notes:['Fraise'], constraints:['Naturel']};
const strawberry = {id:'TEST-1', top:'Fraise', heart:'Fleurs', base:'Musc'};
const fresh = {id:'TEST-2', top:'Agrumes frais', heart:'Rose', base:'Bois'};
test('fresh citrus is not treated as strawberry and no match is explicit', () => {
  const original = {blends:[fresh], message:'Correspondance parfaite', projectUpdates:{}};
  const result = review.filterTurn(state, original);
  assert.equal(result.blends.length, 0);
  assert.equal(result.noMatch, true);
  assert.match(result.message, /pas reçu de référence/);
  assert.equal(original.blends.length, 1);
});
test('preserves actual catalogue IDs and only the qualifying proposal', () => {
  const result = review.filterTurn(state, {blends:[fresh, strawberry], projectUpdates:{}});
  assert.equal(result.blends.length, 1);
  assert.equal(result.blends[0].id, 'TEST-1');
  assert.equal(result.projectUpdates.blends[0].id, 'TEST-1');
});
test('explanation never asserts creaminess, naturalness or compatibility', () => {
  const description = review.describe(state, strawberry);
  assert.match(description.reason, /reste à confirmer/);
  assert.match(description.reason, /mentionne la fraise/);
  assert.equal(description.checks.length, 3);
});
test('does not reclassify simulation or unrelated products as validated catalogue searches', () => {
  const simulated = {simulated:true, blends:[fresh]};
  assert.equal(review.filterTurn(state, simulated), simulated);
  const unrelated = {blends:[fresh]};
  assert.equal(review.filterTurn({product:'Bougie', notes:['Rose']}, unrelated), unrelated);
});
