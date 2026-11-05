const test = require('node:test');
const assert = require('node:assert');
const {planNormalize} = require('./normalizeVendors');
const {loadParse} = require('./lib');

test('skips case/whitespace-only vendor differences', () => {
  const parse = loadParse();
  const plan = planNormalize([
    {id: 'a', vendor: 'Acme  Store'},
    {id: 'b', vendor: '(JOHN DOE) ****1234@ybl'},
  ], parse, 1);
  assert.deepEqual(plan.updates.map((u) => u.id), ['b']);
});
