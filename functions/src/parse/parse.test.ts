/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  E_MANDATE_TAG,
  buildGeminiPrompt,
  callGemini,
  canonicalizeVendor,
  extractEmailAddress,
  extractPlainTextFromHtml,
  extractUsername,
  findEmailParseBankMatch,
  messagePlainText,
  parseExpenseWithGemini,
  gmailSearchQuery,
  getMailSenderReceiver,
  getMailSubject,
  isOutsideExpenseWindow,
  isValidExpenseGeminiShape,
  mailDateFromMessage,
  normalizeGeminiExpense,
  resolveVendorTag,
  selectVendorHints,
  validateGeminiResponse,
} from './index';

const valid = {
  isTransaction: true,
  cost: 10.5,
  costType: 'debit',
  vendor: 'Shop',
  type: 'upi',
  tags: ['food'],
  confidence: 0.9,
};

describe('isValidExpenseGeminiShape', () => {
  it('accepts a valid debit expense', () => {
    assert.equal(isValidExpenseGeminiShape(valid), true);
  });

  it('accepts CREDIT / Debit with extra type', () => {
    assert.equal(isValidExpenseGeminiShape({...valid, costType: 'CREDIT', type: 'upi'}), true);
    assert.equal(isValidExpenseGeminiShape({...valid, costType: ' Debit '}), true);
  });

  it('rejects null, arrays, and missing keys', () => {
    assert.equal(isValidExpenseGeminiShape(null), false);
    assert.equal(isValidExpenseGeminiShape([]), false);
    assert.equal(isValidExpenseGeminiShape({costType: 'debit', vendor: 'X'}), false);
  });

  it('rejects non-positive or non-numeric cost', () => {
    assert.equal(isValidExpenseGeminiShape({...valid, cost: 0}), false);
    assert.equal(isValidExpenseGeminiShape({...valid, cost: -1}), false);
    assert.equal(isValidExpenseGeminiShape({...valid, cost: 'abc'}), false);
  });

  it('rejects blank vendor and unknown costType', () => {
    assert.equal(isValidExpenseGeminiShape({...valid, vendor: '   '}), false);
    assert.equal(isValidExpenseGeminiShape({...valid, costType: 'transfer'}), false);
  });
});

describe('normalizeGeminiExpense', () => {
  it('rounds cost to two decimals', () => {
    assert.equal(normalizeGeminiExpense({...valid, cost: 10.999}).cost, 11);
  });

  it('lowercases costType and type', () => {
    const n = normalizeGeminiExpense({...valid, costType: ' CREDIT ', type: ' UPI '});
    assert.equal(n.costType, 'credit');
    assert.equal(n.type, 'upi');
  });

  it('trims tags to three and keeps a numeric confidence', () => {
    const n = normalizeGeminiExpense({
      ...valid,
      tags: ['food', 'snacks', 'drinks', 'extra'],
      confidence: 0.86,
    });
    assert.deepEqual(n.tags, ['food', 'snacks', 'drinks']);
    assert.equal(n.confidence, 0.86);
    assert.equal(normalizeGeminiExpense({...valid, confidence: 'high'}).confidence, undefined);
  });

  it('trims vendor', () => {
    assert.equal(normalizeGeminiExpense({...valid, vendor: '  Shop  '}).vendor, 'Shop');
  });

  it('normalises paymentSource last4 and drops extra digits', () => {
    const kept = normalizeGeminiExpense({
      ...valid,
      paymentSource: {kind: 'credit_card', last4: 'XX1234'},
    });
    assert.deepEqual(kept.paymentSource, {kind: 'credit_card', last4: '1234'});
    const dropped = normalizeGeminiExpense({
      ...valid,
      paymentSource: {kind: 'credit_card', last4: '12345'},
    });
    assert.equal(dropped.paymentSource && dropped.paymentSource.last4, undefined);
    const stripped = normalizeGeminiExpense({
      ...valid,
      paymentSource: {
        kind: 'credit_card',
        last4: 'XX5667',
        bank: 'HDFC',
        upiHandle: 'pay@okhdfcbank',
      },
    });
    assert.deepEqual(stripped.paymentSource, {kind: 'credit_card', last4: '5667'});
    assert.equal('bank' in (stripped.paymentSource || {}), false);
    assert.equal('upiHandle' in (stripped.paymentSource || {}), false);
    const withNote = normalizeGeminiExpense({
      ...valid,
      description: 'Gemini should not write this',
    });
    assert.equal('description' in withNote, false);
    assert.equal(isValidExpenseGeminiShape({
      ...valid,
      paymentSource: {kind: 'credit_card', last4: '12345'},
    }), true);
  });
});

describe('findEmailParseBankMatch', () => {
  const banks = [
    {displayName: 'HDFC', matchStrings: ['HDFC Bank', '']},
    {displayName: 'SBI', matchStrings: ['State Bank']},
    {displayName: '', matchStrings: ['Mystery Bank']},
  ];

  it('returns null for empty text or banks', () => {
    assert.equal(findEmailParseBankMatch('', banks), null);
    assert.equal(findEmailParseBankMatch('HDFC Bank', []), null);
  });

  it('matches case-insensitively and prefers the first bank', () => {
    assert.equal(findEmailParseBankMatch('debited by hdfc bank today', banks), 'HDFC');
    assert.equal(
      findEmailParseBankMatch('HDFC Bank and State Bank both mentioned', banks),
      'HDFC',
    );
  });

  it('falls back to Bank when displayName is empty', () => {
    assert.equal(findEmailParseBankMatch('Mystery Bank alert', banks), 'Bank');
  });

  it('matches substrings, not whole words', () => {
    assert.equal(findEmailParseBankMatch('xxHDFC Bankyy', banks), 'HDFC');
  });
});

describe('gmailSearchQuery', () => {
  it('includes an after: bound when afterMs is set', () => {
    const q = gmailSearchQuery(
      [{matchStrings: ['HDFC Bank']}],
      Date.UTC(2026, 8, 25),
    );
    assert.match(q, /after:2026\/09\/25/);
    assert.match(q, /"HDFC Bank"/);
  });
});

describe('email header helpers', () => {
  it('extracts angle-bracket emails without lowercasing', () => {
    assert.equal(extractEmailAddress('HDFC <Alerts@HDFC.com>'), 'Alerts@HDFC.com');
  });

  it('lowercases a bare email', () => {
    assert.equal(extractEmailAddress('A@B.com'), 'a@b.com');
  });

  it('reads Subject case-insensitively', () => {
    const res = {payload: {headers: [{name: 'SUBJECT', value: 'Txn'}]}};
    assert.equal(getMailSubject(res), 'Txn');
    assert.equal(getMailSubject({}), '');
  });

  it('reads From/To with exact header names', () => {
    const res = {
      payload: {
        headers: [
          {name: 'From', value: 'Bank <a@b.com>'},
          {name: 'To', value: 'Me <me@x.com>'},
        ],
      },
    };
    const out = getMailSenderReceiver(res);
    assert.equal(out.senderEmail, 'a@b.com');
    assert.equal(out.receiverEmail, 'me@x.com');
  });

  it('extracts username before @, and empty for invalid input', () => {
    assert.equal(extractUsername('SAMPLE123@example.com'), 'sample123');
    assert.equal(extractUsername('nonesuch'), 'nonesuch');
    assert.equal(extractUsername(null), '');
  });
});

describe('vendor helpers', () => {
  it('skips hours 8 and 23', () => {
    assert.equal(isOutsideExpenseWindow(8), true);
    assert.equal(isOutsideExpenseWindow(23), true);
  });

  it('runs at hours 9 and 22', () => {
    assert.equal(isOutsideExpenseWindow(9), false);
    assert.equal(isOutsideExpenseWindow(22), false);
  });

  it('reorders UPI id-then-name to NAME ID', () => {
    assert.equal(canonicalizeVendor('user@ybl Shop Name'), 'SHOP NAME USER@YBL');
  });

  it('does not reorder a vendor without a trailing name', () => {
    assert.equal(canonicalizeVendor('user@ybl'), 'USER@YBL');
  });

  it('truncates to 100 characters', () => {
    const long = 'a'.repeat(120);
    assert.equal(canonicalizeVendor(long).length, 100);
  });

  it('matches the truncated uppercase vendor', () => {
    const vendor = canonicalizeVendor('user@ybl Shop');
    const tag = resolveVendorTag(vendor, [{vendor: 'SHOP USER@YBL', tag: 'food'}]);
    assert.equal(tag, 'food');
  });

  it('matches vendors case-insensitively', () => {
    assert.equal(
      resolveVendorTag(canonicalizeVendor('shop'), [{vendor: 'Shop', tag: 'mystery'}]),
      'mystery',
    );
  });

  it('treats a non-array tag list as empty', () => {
    assert.equal(resolveVendorTag('SHOP', null), undefined);
  });

  it('skips entries without vendor', () => {
    assert.equal(resolveVendorTag('SHOP', [{tag: 'food'}]), undefined);
  });
});

describe('mailDateFromMessage', () => {
  const now = 1_700_000_000_000;
  it('uses numeric internalDate', () => {
    assert.equal(mailDateFromMessage({internalDate: '1700000000000'}, now), 1700000000000);
  });
  it('falls back to now for invalid or missing dates', () => {
    assert.equal(mailDateFromMessage({internalDate: 'not-a-number'}, now), now);
    assert.equal(mailDateFromMessage({}, now), now);
  });
});

describe('validateGeminiResponse', () => {
  it('returns ignored when isTransaction is false', () => {
    assert.deepEqual(validateGeminiResponse({isTransaction: false, cost: null}), {ignored: true});
  });

  it('rejects a bad costType, non-positive cost, empty vendor, and non-array tags', () => {
    assert.equal(validateGeminiResponse({...valid, costType: 'transfer'}), null);
    assert.equal(validateGeminiResponse({...valid, cost: 0}), null);
    assert.equal(validateGeminiResponse({...valid, vendor: '  '}), null);
    assert.equal(validateGeminiResponse({...valid, tags: 'food'}), null);
  });

  it('accepts more than three tags and trims them', () => {
    const result = validateGeminiResponse({...valid, tags: ['a', 'b', 'c', 'd']});
    assert.ok(result && !('ignored' in result));
    if (result && !('ignored' in result)) {
      assert.deepEqual(result.tags, ['a', 'b', 'c']);
    }
  });

  it('normalises a bracketed vendor via canonicalizeVendor', () => {
    const result = validateGeminiResponse({
      ...valid,
      vendor: 'ACME STORE (UPI: x@bank)',
    });
    assert.ok(result && !('ignored' in result));
    if (result && !('ignored' in result)) {
      assert.equal(canonicalizeVendor(result.vendor), 'ACME STORE X@BANK');
    }
  });
});

describe('buildGeminiPrompt and vendor hints', () => {
  it('includes the tag list and only relevant capped hints', () => {
    const text = 'Paid CAFE AMUDHAM via 9999@ybl';
    const hints = selectVendorHints(text, [
      {vendor: 'CAFE AMUDHAM', tag: 'food'},
      {vendor: 'UNRELATED MART', tag: 'groceries'},
      {vendor: 'PAYEE ****9999@ybl', tag: 'snacks'},
    ]);
    assert.deepEqual(hints.map((item) => item.vendor).sort(), ['CAFE AMUDHAM', 'PAYEE ****9999@YBL'].sort());
    const many = Array.from({length: 50}, (_, index) => ({vendor: `CAFE ${index}`, tag: 'food'}));
    assert.equal(selectVendorHints('CAFE bill', many, 40).length, 40);
    const prompt = buildGeminiPrompt({
      subject: 'alert',
      text,
      tagList: ['food', 'rent'],
      vendorHints: hints,
    });
    assert.match(prompt, /"food","rent"/);
    assert.match(prompt, /CAFE AMUDHAM/);
    assert.doesNotMatch(prompt, /UNRELATED MART/);
  });
});

describe('buildGeminiPrompt e-mandate guidance', () => {
  it('tells Gemini to tag e-mandate confirmations and pre-debit notices, not charge alerts', () => {
    const prompt = buildGeminiPrompt({subject: 's', text: 't', tagList: ['food'], vendorHints: []});
    assert.equal(E_MANDATE_TAG, 'e-mandate');
    assert.match(prompt, /e-mandate, auto-pay, or standing-instruction email/);
    assert.match(prompt, /first tag is "e-mandate", even when that tag is not on the user list/);
    assert.match(prompt, /upcoming or pre-debit notices/);
    assert.match(prompt, /isTransaction true/);
    assert.match(prompt, /charge alert .* never gets the "e-mandate" tag/);
  });
});

describe('extractPlainTextFromHtml', () => {
  it('strips style, script, and comments', () => {
    const html = '<style>p{}</style><script>x()</script><!-- hi --><p>Hello</p>';
    assert.equal(extractPlainTextFromHtml(html), 'Hello');
  });

  it('decodes entities and collapses whitespace', () => {
    const html = 'A&nbsp;&amp;&nbsp;B<br/>C&#8364;';
    const text = extractPlainTextFromHtml(html);
    assert.match(text, /A & B/);
    assert.match(text, /€/);
  });

  it('returns empty string for non-string input', () => {
    assert.equal(extractPlainTextFromHtml(null), '');
    assert.equal(extractPlainTextFromHtml(''), '');
  });

  it('keeps inner text of nested tags', () => {
    assert.equal(extractPlainTextFromHtml('<div><b>Shop</b> bill</div>'), 'Shop bill');
  });

  it('reads nested tables, entities, and line breaks', () => {
    const html = '<table><tr><td><table><tr><td>City&nbsp;Cafe<br/>bill &quot;lunch&quot;</td></tr></table></td></tr></table>';
    assert.equal(extractPlainTextFromHtml(html), 'City Cafe bill "lunch"');
  });
});

describe('messagePlainText', () => {
  it('reads an HTML-only body', () => {
    const data = Buffer.from('<p>Hello&nbsp;shop</p>').toString('base64url');
    assert.equal(messagePlainText({payload: {mimeType: 'text/html', body: {data}}}), 'Hello shop');
  });
});

describe('mocked Gemini parse', () => {
  function geminiResponse(body: unknown, ok = true, status = ok ? 200 : 500) {
    return async (_url?: string, init?: {body?: string}) => {
      if (init && init.body) {
        const payload = JSON.parse(init.body) as {generationConfig?: unknown; contents?: unknown};
        assert.ok(payload.generationConfig);
        assert.ok((payload.generationConfig as {responseSchema?: unknown}).responseSchema);
      }
      return {
        ok,
        status,
        json: async () => ({
          candidates: [{content: {parts: [{text: typeof body === 'string' ? body : JSON.stringify(body)}]}}],
        }),
      };
    };
  }

  it('parses a credit refund and includes the tag list in the request', async () => {
    let body = '';
    const parsed = await parseExpenseWithGemini(
      'SBI reversal of ₹50.00 to shop@oksbi was refunded',
      'alert',
      'key',
      async (_url, init) => {
        body = String(init && init.body);
        return geminiResponse({
          isTransaction: true,
          cost: 50,
          costType: 'credit',
          vendor: 'shop',
          type: 'upi',
          tags: ['food'],
        })();
      },
      undefined,
      {tagList: ['food', 'rent']},
    );
    assert.ok(parsed && !('ignored' in parsed));
    if (parsed && !('ignored' in parsed)) {
      assert.equal(parsed.costType, 'credit');
      assert.equal(parsed.cost, 50);
    }
    assert.match(body, /responseSchema/);
    assert.match(body, /food/);
    assert.match(body, /rent/);
  });

  it('keeps the e-mandate tag first for an auto-pay confirmation even when it is not listed', async () => {
    let body = '';
    const parsed = await parseExpenseWithGemini(
      'Your NETFLIX bill, set up through E-mandate (Auto payment), has been successfully paid using your Credit Card ending 0000.',
      'View: Account update for your Bank A/c',
      'key',
      async (_url, init) => {
        body = String(init && init.body);
        return geminiResponse({
          isTransaction: true,
          cost: 649,
          costType: 'debit',
          vendor: 'NETFLIX',
          type: 'e-mandate',
          tags: [E_MANDATE_TAG, 'subscriptions'],
        })();
      },
      undefined,
      {tagList: ['food', 'subscriptions']},
    );
    assert.ok(parsed && !('ignored' in parsed));
    if (parsed && !('ignored' in parsed)) {
      assert.deepEqual(parsed.tags, [E_MANDATE_TAG, 'subscriptions']);
      assert.equal(parsed.cost, 649);
    }
    assert.match(body, /E-mandate exception/);
  });

  it('retries once on an invalid shape then succeeds', async () => {
    let calls = 0;
    const parsed = await parseExpenseWithGemini('t', 's', 'key', async () => {
      calls += 1;
      if (calls === 1) {
        return geminiResponse({isTransaction: true, cost: 0, costType: 'debit', vendor: 'X', type: 'upi', tags: []})();
      }
      return geminiResponse(valid)();
    });
    assert.equal(calls, 2);
    assert.ok(parsed && !('ignored' in parsed));
  });

  it('does not retry on HTTP 429', async () => {
    let calls = 0;
    const statuses: string[] = [];
    const parsed = await parseExpenseWithGemini('t', 's', 'key', async () => {
      calls += 1;
      return geminiResponse('', false, 429)();
    }, (code) => statuses.push(code));
    assert.equal(calls, 1);
    assert.equal(parsed, null);
    assert.deepEqual(statuses, ['429']);
  });

  it('does not throw on network failure', async () => {
    const statuses: string[] = [];
    const parsed = await parseExpenseWithGemini('t', 's', 'key', async () => {
      throw new Error('offline');
    }, (code) => statuses.push(code));
    assert.equal(parsed, null);
    assert.deepEqual(statuses, ['network']);
  });

  it('returns ignored for a non-transaction', async () => {
    const parsed = await parseExpenseWithGemini('otp', 's', 'key', geminiResponse({isTransaction: false}));
    assert.deepEqual(parsed, {ignored: true});
  });
});

describe('callGemini status reporting', () => {
  const body = {
    isTransaction: true,
    cost: 10,
    costType: 'debit',
    vendor: 'Shop',
    type: 'upi',
    tags: [],
  };

  function response(status: number, text: string, ok = status >= 200 && status < 300) {
    return async () => ({
      ok,
      status,
      json: async () => ({candidates: [{content: {parts: [{text}]}}]}),
    });
  }

  it('returns the parsed body on OK and reports no status', async () => {
    const statuses: string[] = [];
    const value = await callGemini('prompt', 'k', response(200, JSON.stringify(body)), (s) => statuses.push(s));
    assert.equal(value.kind, 'ok');
    if (value.kind === 'ok') {
      assert.deepEqual(value.body, body);
    }
    assert.deepEqual(statuses, []);
  });

  it('fails without retry for 429, 403 and 500 and reports the status', async () => {
    for (const status of [429, 403, 500]) {
      const statuses: string[] = [];
      const value = await callGemini('prompt', 'k', response(status, '', false), (s) => statuses.push(s));
      assert.equal(value.kind, 'fail');
      if (value.kind === 'fail') {
        assert.equal(value.retryable, false);
        assert.equal(value.status, String(status));
      }
      assert.deepEqual(statuses, [String(status)]);
    }
  });

  it('marks bad JSON as retryable', async () => {
    const statuses: string[] = [];
    const value = await callGemini('prompt', 'k', response(200, '{bad'), (s) => statuses.push(s));
    assert.equal(value.kind, 'fail');
    if (value.kind === 'fail') {
      assert.equal(value.status, 'badJson');
      assert.equal(value.retryable, true);
    }
    assert.deepEqual(statuses, ['badJson']);
  });
});
