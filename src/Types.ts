/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import type {PaymentSource} from './domain/paymentSource';

export type {PaymentSource, PaymentSourceCatalogEntry, PaymentSourceKind} from './domain/paymentSource';

export interface Expense {
  id: string,
  /** Ordered tags. tags[0] is the primary category; tags[1..] are extras. [] means untagged. */
  tags?: string[],
  /**
   * @deprecated Mirror of tags[0] ?? null. Kept for old clients and deployed functions.
   * Always write tags[0] ?? null while this field exists.
   */
  tag?: string | null,
  /** Optional note for rare/one-off expenses. Omit when empty. Max 280 chars. */
  description?: string,
  /** Epoch ms set by the external local enrichment process. App displays and preserves only. */
  enrichedAt?: number,
  mailId: string, // unique identifier for the expense from mail id
  cost: number, // original expense amount
  /** Part of `cost` that is yours, 0 to 1. Omitted means 1. See domain/share.ts. */
  share?: number,
  costType: 'credit' | 'debit',
  // unix timestamp
  // ex => 1752566845000, unix timestamp
  // to get JS Date object, new Date(1752566845000)
  date: number,
  modifiedDate: number,
  // date: Date,
  user: string, // user who created the expense
  type: string, // payment medium - upi, credit, e-mandate, cash, etc.
  vendor: string, // vendor name for the expense
  operation: string, // add, update, delete
  duplicateOf?: string, // id of surviving expense when marked duplicate
  dupeCandidateOf?: string, // id of partner expense pending review
  dupeStatus?: 'auto' | 'pending' | 'confirmed' | 'rejected',
  dupeRule?: string,
  /** Optional card/account used to pay. last4 is four digits only. */
  paymentSource?: PaymentSource,
}

export interface DuplicateCandidatePair {
  keep: Expense,
  drop: Expense,
  rule: string,
}

export interface VendorTag {
  id: string,
  vendor: string,
  /** Primary tag only. extraTags on VendorTag is a future extension, not implemented. */
  tag: string,
  date: number // unix timestamp
}


export interface Alert {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

export interface BankConfig {
  enableUpi: boolean;
  creditCards: string[];
}

/** Banks used to detect transaction emails before sending text to Gemini (Gmail ingest + UI config). */
export interface BankEmailParsingEntry {
  id: string;
  displayName: string;
  matchStrings: string[];
}


// used to store the configuration for the app in IndexedDB
export interface Config {
  key: string,
  value: string | number
}

export interface AppConfig {
  darkMode: boolean;
}

export interface TagConfig {
  tagList: string[];
  legacyTagList: string[];
  /** Names omitted from Insights math. Empty means none; missing on read uses defaults. */
  excludedTags: string[];
}

export interface Budget {
  id: string;
  name: string;
  amount: number;
  tagList: string[];
  modifiedDate: number;
  operation?: string; // Add operation property for consistency with other entities
}

export interface BudgetProgress {
  budget: Budget;
  spent: number;
  remaining: number;
  percentage: number;
}

export type MonthYear = {
  month: number; // 0-11 (January = 0)
  year: number;
  label: string; // e.g., "Jan 2024"
  value: string; // e.g., "2024-01" for filtering
};
