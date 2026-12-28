import assert from 'node:assert/strict';
import test from 'node:test';
import { countText } from '../src/lib/i18n/counts.ts';

test('English quantities respect zero, singular, and plural', () => {
  assert.equal(countText('en','sales',1),'1 sale');
  assert.equal(countText('en','expenses',1),'1 expense');
  assert.equal(countText('en','expenses',0),'0 expenses');
  assert.equal(countText('en','returns',0),'0 returns');
  assert.equal(countText('en','units',2),'2 units');
});
test('Arabic counts use dual and plural forms', () => {
  assert.equal(countText('ar','products',2),'منتجان');
  assert.equal(countText('ar','expenses',2),'مصروفان');
  assert.equal(countText('ar','units',4),'4 وحدات');
  assert.equal(countText('ar','units',11),'11 وحدة');
});
