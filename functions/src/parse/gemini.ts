/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {GEMINI_COST_TYPES, GEMINI_TYPES, validateGeminiResponse} from './geminiShape';
import type {GeminiParseResult} from './geminiShape';
import type {VendorHint} from './vendorKey';
import {PAYMENT_SOURCE_KINDS} from './paymentSource';

export const GEMINI_MODEL = 'gemini-3-flash-preview';

export const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    isTransaction: {type: 'BOOLEAN'},
    cost: {type: 'NUMBER', nullable: true},
    costType: {type: 'STRING', nullable: true, enum: [...GEMINI_COST_TYPES]},
    vendor: {type: 'STRING', nullable: true},
    type: {type: 'STRING', nullable: true, enum: [...GEMINI_TYPES]},
    tags: {type: 'ARRAY', items: {type: 'STRING'}},
    confidence: {type: 'NUMBER', nullable: true},
    paymentSource: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        kind: {type: 'STRING', enum: [...PAYMENT_SOURCE_KINDS]},
        last4: {type: 'STRING', nullable: true},
        network: {type: 'STRING', nullable: true},
      },
    },
  },
  required: ['isTransaction'],
};

export type GeminiPromptInput = {
  subject: string;
  text: string;
  tagList?: string[] | null;
  vendorHints?: VendorHint[] | null;
};

export type GeminiCallFail = {
  kind: 'fail';
  status: string;
  retryable: boolean;
};

export type GeminiCallOk = {
  kind: 'ok';
  body: unknown;
};

export type GeminiCallResult = GeminiCallOk | GeminiCallFail;

/** Tag for e-mandate / auto-pay confirmations and pre-debit notices; the user marks these non-expense later. */
export const E_MANDATE_TAG = 'e-mandate';

export function buildGeminiPrompt({
  subject,
  text,
  tagList,
  vendorHints,
}: GeminiPromptInput): string {
  const tags = Array.isArray(tagList) ? tagList.filter((item) => typeof item === 'string') : [];
  const hints = Array.isArray(vendorHints) ? vendorHints : [];
  const hintLines = hints.map((hint) => `- ${hint.vendor}: ${hint.tag}`).join('\n');
  return [
    'Analyze this Indian bank or card alert email and return JSON matching the schema.',
    'Amounts are in INR. Alerts look like HDFC or SBI UPI, card, mandate, ATM, or net-banking notices.',
    'isTransaction is true only for a completed debit or credit. OTP, statements, promos, mandate setup, and failed transactions are not expenses (isTransaction false). Other fields may be null then.',
    `E-mandate exception: an e-mandate, auto-pay, or standing-instruction email that is not the primary charge alert is still an expense (isTransaction true) and its first tag is "${E_MANDATE_TAG}", even when that tag is not on the user list. This covers payment-successful confirmations (for example "Your NETFLIX bill, set up through E-mandate (Auto payment), has been successfully paid") and upcoming or pre-debit notices that state an amount. Keep the merchant as vendor; other tags may follow.`,
    `A normal card, UPI, or account charge alert (for example "A charge just happened on your Credit Card without OTP") never gets the "${E_MANDATE_TAG}" tag, even when the charge is a recurring merchant.`,
    'vendor is the human merchant or payee name, not wrapped in brackets. Include the UPI id only when there is no name.',
    'costType is debit or credit. type is one of upi, credit-card, debit-card, e-mandate, net-banking, atm, other.',
    'paymentSource.kind is credit_card, debit_card, bank_account, upi, wallet, or unknown.',
    'paymentSource.last4 is only the last four digits from forms like XX1234, ****1234, or ending 1234. Never return a full card or account number.',
    'paymentSource.network is Visa, Mastercard, RuPay, or similar only when the email states it.',
    'Do not return a bank name, UPI handle, or description.',
    'Credit Card XX1234 is credit_card. Debit card wording is debit_card. A/c XX5678 is bank_account.',
    'UPI that also shows account digits is bank_account plus last4. kind upi only when there are no account digits.',
    'If the email does not state a card or account, paymentSource.kind is unknown and last4 is null.',
    `tags has 0-3 entries, primary first, chosen from the user tag list (except "${E_MANDATE_TAG}" as described above). Return [] when unsure instead of guessing.`,
    'Credit card bill payments and person-to-person loan transfers get a tag only when that tag exists on the user list.',
    `User tag list: ${JSON.stringify(tags)}`,
    'Previous tags for similar vendors — prefer these when the merchant clearly matches:',
    hintLines || '(none)',
    `Email Subject: ${subject || ''}`,
    `Email: ${text || ''}`,
  ].join('\n');
}

export async function callGemini(
  prompt: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  onStatus?: (status: string) => void,
): Promise<GeminiCallResult> {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const payload = {
    contents: [{parts: [{text: prompt}]}],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: GEMINI_RESPONSE_SCHEMA,
    },
  };
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    if (onStatus) {
      onStatus('network');
    }
    return {kind: 'fail', status: 'network', retryable: false};
  }
  if (!response.ok) {
    const status = String(response.status);
    if (onStatus) {
      onStatus(status);
    }
    return {kind: 'fail', status, retryable: false};
  }
  const json = await response.json() as {
    candidates?: Array<{content?: {parts?: Array<{text?: string}>}}>;
  };
  const resultText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!resultText) {
    if (onStatus) {
      onStatus('empty');
    }
    return {kind: 'fail', status: 'empty', retryable: true};
  }
  try {
    return {kind: 'ok', body: JSON.parse(resultText)};
  } catch {
    if (onStatus) {
      onStatus('badJson');
    }
    return {kind: 'fail', status: 'badJson', retryable: true};
  }
}

export async function parseExpenseWithGemini(
  text: string,
  subject: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  onStatus?: (status: string) => void,
  opts?: {tagList?: string[] | null; vendorHints?: VendorHint[] | null},
): Promise<GeminiParseResult | null> {
  const prompt = buildGeminiPrompt({
    subject,
    text,
    tagList: opts?.tagList,
    vendorHints: opts?.vendorHints,
  });
  const first = await callGemini(prompt, apiKey, fetchImpl, onStatus);
  if (first.kind === 'ok') {
    const validated = validateGeminiResponse(first.body);
    if (validated) {
      return validated;
    }
  } else if (!first.retryable) {
    return null;
  }
  const second = await callGemini(prompt, apiKey, fetchImpl, onStatus);
  if (second.kind !== 'ok') {
    return null;
  }
  return validateGeminiResponse(second.body);
}
