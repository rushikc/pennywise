/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeVendor, resolveVendorTagTiered, vendorParts} from './vendorKey';
import {canonicalizeVendor, resolveVendorTag} from './vendor';

describe('normalizeVendor', () => {
  const rows: Array<[string, string]> = [
    ['(JOHN DOE) ****1234@ybl', 'JOHN DOE ****1234@YBL'],
    ['(SHOP) 9876543210@paytm', 'SHOP 9876543210@PAYTM'],
    ['ACME STORE (UPI: *acme-1@okicici)', 'ACME STORE *ACME-1@OKICICI'],
    ['****1234@axl', '****1234@AXL'],
    ['JOHN DOE', 'JOHN DOE'],
    ['ACME STORE', 'ACME STORE'],
    ['user@ybl Shop Name', 'SHOP NAME USER@YBL'],
    ['user@ybl', 'USER@YBL'],
    ['  NAME   (UPI: x@bank)  ', 'NAME X@BANK'],
    ['()', ''],
  ];

  for (const [input, expected] of rows) {
    it(`normalises ${JSON.stringify(input)}`, () => {
      assert.equal(normalizeVendor(input), expected);
    });
  }

  it('truncates to 100 characters', () => {
    const long = 'a'.repeat(120);
    assert.equal(normalizeVendor(long).length, 100);
    assert.equal(canonicalizeVendor(long).length, 100);
  });

  it('is the canonicalizeVendor implementation', () => {
    assert.equal(canonicalizeVendor('(JOHN DOE) ****1234@ybl'), 'JOHN DOE ****1234@YBL');
  });
});

describe('vendorParts', () => {
  it('reads a masked id last4 and handle', () => {
    assert.deepEqual(vendorParts('(JOHN DOE) ****1234@ybl'), {
      name: 'JOHN DOE',
      upiId: null,
      maskedLast4: '1234',
      handle: 'YBL',
    });
  });

  it('reads a full VPA as upiId', () => {
    assert.deepEqual(vendorParts('(SHOP) 9876543210@paytm'), {
      name: 'SHOP',
      upiId: '9876543210@PAYTM',
      maskedLast4: null,
      handle: 'PAYTM',
    });
  });

  it('does not treat a starred id as a full VPA or last4', () => {
    assert.deepEqual(vendorParts('ACME STORE (UPI: *acme-1@okicici)'), {
      name: 'ACME STORE',
      upiId: null,
      maskedLast4: null,
      handle: 'OKICICI',
    });
  });

  it('reads a masked id with no name', () => {
    assert.deepEqual(vendorParts('****1234@axl'), {
      name: '',
      upiId: null,
      maskedLast4: '1234',
      handle: 'AXL',
    });
  });

  it('reads a bare name', () => {
    assert.deepEqual(vendorParts('JOHN DOE'), {
      name: 'JOHN DOE',
      upiId: null,
      maskedLast4: null,
      handle: null,
    });
  });
});

describe('resolveVendorTagTiered', () => {
  const tags = [
    {vendor: 'JOHN DOE JOHNDOE12@okaxis', tag: 'food'},
    {vendor: 'SHOP 9876543210@paytm', tag: 'groceries'},
    {vendor: 'ACME STORE', tag: 'shopping'},
    {vendor: 'PAYEE SOMEONE1234@YBL', tag: 'snacks'},
  ];

  it('matches an exact canonical key first', () => {
    const match = resolveVendorTagTiered('SHOP 9876543210@PAYTM', tags);
    assert.deepEqual(match, {tag: 'groceries', tier: 'exact'});
  });

  it('matches a full UPI id when the names differ', () => {
    const match = resolveVendorTagTiered('OTHER 9876543210@paytm', tags);
    assert.deepEqual(match, {tag: 'groceries', tier: 'upi'});
  });

  it('matches a name or bare-name key before masked last4', () => {
    const match = resolveVendorTagTiered('(JOHN DOE) ****1234@ybl', tags);
    assert.deepEqual(match, {tag: 'food', tier: 'name'});
  });

  it('matches a bare name key', () => {
    const match = resolveVendorTagTiered('ACME STORE (UPI: *acme-1@okicici)', tags);
    assert.deepEqual(match, {tag: 'shopping', tier: 'name'});
  });

  it('matches masked last4 plus handle when the name is missing', () => {
    const match = resolveVendorTagTiered('****1234@ybl', tags);
    assert.deepEqual(match, {tag: 'snacks', tier: 'masked'});
  });

  it('does not match masked last4 with a different handle', () => {
    const match = resolveVendorTagTiered('****1234@axl', tags);
    assert.equal(match, null);
  });

  it('skips a tier when two keys share a name but not a tag', () => {
    const match = resolveVendorTagTiered('JOHN DOE ****9999@ybl', [
      {vendor: 'JOHN DOE A@okaxis', tag: 'food'},
      {vendor: 'JOHN DOE B@okaxis', tag: 'rent'},
    ]);
    assert.deepEqual(match, {tag: null, tier: 'name', ambiguous: true});
  });

  it('treats several keys with the same tag as unique', () => {
    const match = resolveVendorTagTiered('JOHN DOE ****9999@ybl', [
      {vendor: 'JOHN DOE A@okaxis', tag: 'food'},
      {vendor: 'JOHN DOE B@okaxis', tag: 'food'},
    ]);
    assert.deepEqual(match, {tag: 'food', tier: 'name'});
  });

  it('does not fall through after an ambiguous name tier', () => {
    const match = resolveVendorTagTiered('(JOHN DOE) ****1234@ybl', [
      {vendor: 'JOHN DOE A@okaxis', tag: 'food'},
      {vendor: 'JOHN DOE B@okaxis', tag: 'rent'},
      {vendor: 'PAYEE SOMEONE1234@YBL', tag: 'snacks'},
    ]);
    assert.equal(match && match.ambiguous, true);
    assert.equal(match && match.tier, 'name');
  });
});

describe('resolveVendorTag compatibility', () => {
  it('returns the tag string from a unique match', () => {
    assert.equal(
      resolveVendorTag(canonicalizeVendor('shop'), [{vendor: 'Shop', tag: 'mystery'}]),
      'mystery',
    );
  });

  it('returns undefined for a non-array list', () => {
    assert.equal(resolveVendorTag('SHOP', null), undefined);
  });
});
