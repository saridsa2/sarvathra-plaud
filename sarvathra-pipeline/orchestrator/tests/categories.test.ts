import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { validateCategories } from '../categories.js';
test('copies only classification fields and rejects duplicate or unbounded categories', () => {
  const c = { id: 'reading', name: 'Reading', description: 'Book discussions', icon: 'faFileLines', revision: 1 };
  assert.deepEqual(validateCategories([c]), [{ id: c.id, name: c.name, description: c.description }]);
  assert.throws(() => validateCategories([c,c]));
  assert.throws(() => validateCategories([{...c, description: 'x'.repeat(1001)}]));
  assert.throws(() => validateCategories([{...c, id: '../secret'}]));
});
