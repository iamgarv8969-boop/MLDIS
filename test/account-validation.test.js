import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidContactNumber, isValidFullName } from '../shared/account-validation.js';

test('contact number accepts exactly ten decimal digits', () => {
  for (const value of ['9876543210', '7979836501', '0123456789']) {
    assert.equal(isValidContactNumber(value), true, `${value} should be accepted as ten digits`);
  }
});

test('contact number rejects short, long, formatted and non-numeric values', () => {
  for (const value of ['', '79798365', '797983650', '79798365012', '+91 9876543210', '98765 43210', '98765abc10', '123-456-7890']) {
    assert.equal(isValidContactNumber(value), false, `${JSON.stringify(value)} should be rejected`);
  }
});

test('full name requires at least two valid name parts', () => {
  assert.equal(isValidFullName('Priya Sharma'), true);
  assert.equal(isValidFullName('Mary Anne-Smith'), true);
  assert.equal(isValidFullName("Ravi O'Neil"), true);
  assert.equal(isValidFullName('A'), false);
  assert.equal(isValidFullName('Priya123 Sharma'), false);
  assert.equal(isValidFullName('Priya Sharma!'), false);
});
