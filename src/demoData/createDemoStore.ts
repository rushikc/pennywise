/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {BankConfig, BankEmailParsingEntry, Budget, Expense, PaymentSourceCatalogEntry, VendorTag} from '../Types';
import {adaptExpense} from '../domain/tags';
import {JSONCopy} from '../utility/utility';
import {BUDGET_LIST} from './budgetList';
import {GET_LATEST_EXPENSE} from './expenseFunctions';
import {SAMPLE_BANKS} from './sampleBanks';
import {SAMPLE_PAYMENT_SOURCES} from './samplePaymentSources';
import {DEFAULT_EXCLUDED_TAGS} from '../domain/exclusion';
import {TAG_LIST} from './tagList';
import {PENDING_PAIRS} from './pendingPairs';
import {VendorTags} from './vendorTag';

export type DemoStore = {
  expenses: Expense[];
  budgets: Budget[];
  tags: string[];
  legacyTags: string[];
  excludedTags: string[];
  vendorTags: VendorTag[];
  bankConfig: BankConfig;
  emailParseBanks: BankEmailParsingEntry[];
  paymentSources: PaymentSourceCatalogEntry[];
  darkMode: boolean;
  docs: Record<string, unknown>;
};

const markPendingDuplicates = (expenses: Expense[]): void => {
  for (const [keepMailId, dropMailId] of PENDING_PAIRS) {
    const keep = expenses.find((item) => item.mailId === keepMailId);
    const drop = expenses.find((item) => item.mailId === dropMailId);
    if (!keep || !drop) {
      continue;
    }
    if (drop.id === keep.id) {
      drop.id = `${drop.id} ${drop.mailId.slice(-4)}`;
    }
    drop.dupeCandidateOf = keep.id;
    drop.dupeStatus = 'pending';
    drop.dupeRule = 'review';
  }
};

export const createDemoStore = (): DemoStore => {
  const expenses = GET_LATEST_EXPENSE().map((item) => adaptExpense(item));
  markPendingDuplicates(expenses);

  return {
    expenses,
    budgets: JSONCopy(BUDGET_LIST),
    tags: JSONCopy(TAG_LIST),
    legacyTags: [],
    excludedTags: JSONCopy(DEFAULT_EXCLUDED_TAGS),
    vendorTags: JSONCopy(VendorTags),
    bankConfig: {
      enableUpi: false,
      creditCards: [],
    },
    emailParseBanks: JSONCopy(SAMPLE_BANKS),
    paymentSources: JSONCopy(SAMPLE_PAYMENT_SOURCES),
    darkMode: false,
    docs: {},
  };
};
