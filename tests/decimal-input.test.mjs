import assert from 'node:assert/strict';
import test from 'node:test';
import { previewLine, previewReturn, remainingUnits, validAmount } from '../src/lib/decimal-input.ts';

for (const price of ['10.20', '10.25', '19.99', '0.50']) {
  test('validates ' + price + ' at both supported scales', () => {
    assert.equal(validAmount(price, 2), true);
    assert.equal(validAmount(price, 4), true);
    assert.equal(previewLine(2, price, 4), Number(price) * 2);
  });
}
test('incomplete text is editable but cannot be submitted as zero', () => {
  for (const value of ['', '.', '10.', '10.00001', '1e2', '-1', '100000000', 'NaN']) {
    assert.equal(validAmount(value, 4, true), false);
  }
  assert.equal(validAmount('0', 4, true), true);
  assert.equal(validAmount('0', 2), false);
  assert.equal(validAmount('1.005', 2), false);
  assert.equal(validAmount('1.005', 4), true);
  assert.equal(previewLine(3, '0.335', 4), 1.01);
});

test('the credit preview uses the remaining booked cents after partial returns', () => {
  const purchase = { unitCost: '0.335', quantity: 3, lineTotal: '1.01' };
  for (const [returnedQuantity, returnedAmount, expected] of [
    [0, '0.00', 0.34], [1, '0.34', 0.33], [2, '0.67', 0.34], [3, '1.01', 0],
  ]) {
    const item = { ...purchase, returnedQuantity, returnedAmount };
    assert.equal(remainingUnits(item), 3 - returnedQuantity);
    assert.equal(previewReturn([{ item, quantity: 1 }]), expected);
  }
  assert.equal(previewReturn([
    { item: { ...purchase, returnedQuantity: 1, returnedAmount: '0.34' }, quantity: 2 },
    { item: { ...purchase, returnedQuantity: 0, returnedAmount: '0' }, quantity: 1 },
  ]), 1.01);
});

test('sales credits use the original sale price and cannot exceed the outstanding line', () => {
  const item = { unitPrice: '19.99', quantity: 3, lineTotal: '59.97', returnedQuantity: 1, returnedAmount: '19.99' };
  assert.equal(previewReturn([{ item, quantity: 1 }]), 19.99);
  assert.equal(previewReturn([{ item, quantity: 2 }]), 39.98);
  assert.equal(remainingUnits(item), 2);
});
