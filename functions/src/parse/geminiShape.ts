/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {normalizePaymentSource, type PaymentSource} from './paymentSource';

export const GEMINI_COST_TYPES = ['debit', 'credit'] as const;
export const GEMINI_TYPES = [
  'upi',
  'credit-card',
  'debit-card',
  'e-mandate',
  'net-banking',
  'atm',
  'other',
] as const;

export type GeminiExpense = {
  cost: number;
  costType: string;
  vendor: string;
  type: string;
  tags: string[];
  confidence?: number;
  paymentSource?: PaymentSource;
};

export type GeminiParseResult = {ignored: true} | GeminiExpense;

const COST_TYPE_SET = new Set<string>(GEMINI_COST_TYPES);
const TYPE_SET = new Set<string>(GEMINI_TYPES);

function asRecord(o: unknown): Record<string, unknown> | null {
  if (o === null || o === undefined) {
    return null;
  }
  if (typeof o !== 'object' || Array.isArray(o)) {
    return null;
  }
  return o as Record<string, unknown>;
}

export function isIgnoredGeminiShape(o: unknown): boolean {
  const rec = asRecord(o);
  return Boolean(rec) && rec!.isTransaction === false;
}

export function isValidExpenseGeminiShape(o: unknown): boolean {
  const rec = asRecord(o);
  if (!rec) {
    return false;
  }
  if (rec.isTransaction !== true) {
    return false;
  }
  const costNum = Number(rec.cost);
  if (isNaN(costNum) || costNum <= 0) {
    return false;
  }
  const ct = String(rec.costType ?? '').toLowerCase().trim();
  if (!COST_TYPE_SET.has(ct)) {
    return false;
  }
  const vendorStr = rec.vendor === null || rec.vendor === undefined ? '' : String(rec.vendor).trim();
  if (!vendorStr) {
    return false;
  }
  const type = String(rec.type ?? '').toLowerCase().trim();
  if (!TYPE_SET.has(type)) {
    return false;
  }
  return Array.isArray(rec.tags);
}

function normalizeTagsField(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const tags: string[] = [];
  for (const item of raw) {
    if (tags.length >= 3) {
      break;
    }
    if (typeof item !== 'string') {
      continue;
    }
    const trimmed = item.trim();
    if (trimmed) {
      tags.push(trimmed);
    }
  }
  return tags;
}

export function normalizeGeminiExpense(o: Record<string, unknown>): GeminiExpense {
  const expense: GeminiExpense = {
    cost: Number(Number(o.cost).toFixed(2)),
    costType: String(o.costType).toLowerCase().trim(),
    vendor: String(o.vendor).trim(),
    type: String(o.type).toLowerCase().trim(),
    tags: normalizeTagsField(o.tags),
  };
  if (typeof o.confidence === 'number' && !isNaN(o.confidence)) {
    expense.confidence = o.confidence;
  }
  const paymentSource = normalizePaymentSource(o.paymentSource);
  if (paymentSource) {
    expense.paymentSource = paymentSource;
  }
  return expense; // description is never copied from Gemini
}

export function validateGeminiResponse(geminiBody: unknown): GeminiParseResult | null {
  if (geminiBody === null || geminiBody === undefined) {
    return null;
  }
  if (isIgnoredGeminiShape(geminiBody)) {
    return {ignored: true};
  }
  if (isValidExpenseGeminiShape(geminiBody)) {
    return normalizeGeminiExpense(geminiBody as Record<string, unknown>);
  }
  return null;
}

/** @deprecated Use validateGeminiResponse. Kept for a single-body validate without retry. */
export function validateExpense(geminiBody: unknown): GeminiParseResult | null {
  return validateGeminiResponse(geminiBody);
}
