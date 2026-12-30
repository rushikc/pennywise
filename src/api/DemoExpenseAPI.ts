/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {BankConfig, BankEmailParsingEntry, Budget, DuplicateCandidatePair, Expense, PaymentSourceCatalogEntry, TagConfig, VendorTag} from '../Types';
import {
  adaptExpense,
  applyExpenseEdit,
  extraTags,
  isPersistedExpenseId,
  normalizeTags,
  primaryTag,
  readTags,
  vendorKey,
  withTags,
  type ExpenseEdit,
} from '../domain/tags';
import {normalizeShare} from '../domain/share';
import {getDateJsIdFormat, JSONCopy} from '../utility/utility';
import {migratePaymentSourceCatalog} from '../domain/paymentSource';
import {resolveTagConfig} from '../domain/exclusion';
import {isHiddenDuplicate} from './duplicateLogic';
import {DemoStore} from '../demoData/createDemoStore';
import type {ClientUserCollection} from './firestorePaths';

export class DemoExpenseAPI {

  private static storePromise: Promise<DemoStore> | null = null;

  private static getStore = async (reseed = false): Promise<DemoStore> => {
    if (reseed || !DemoExpenseAPI.storePromise) {
      DemoExpenseAPI.storePromise = import(
        /* webpackChunkName: "demo-data" */
        '../demoData/createDemoStore'
      ).then((mod) => mod.createDemoStore());
    }
    return DemoExpenseAPI.storePromise;
  };

  private static docKey = (collectionName: ClientUserCollection, key: string) => `${collectionName}/${key}`;

  private static commitExpense = (
    store: DemoStore,
    index: number,
    next: Expense,
    patch: Record<string, unknown>,
    id = next.id,
  ): Expense => {
    const saved = JSONCopy(next) as Expense;
    Object.entries(patch).forEach(([field, value]) => {
      if (value === null && field !== 'tag') {
        delete saved[field as keyof Expense];
      }
    });
    saved.id = id;
    store.expenses[index] = saved;
    return JSONCopy(saved);
  };

  static isHiddenDuplicate = isHiddenDuplicate;

  static getEmailParseBankList = async (): Promise<BankEmailParsingEntry[]> => {
    const store = await DemoExpenseAPI.getStore();
    return JSONCopy(store.emailParseBanks);
  };

  static updateEmailParseBankList = async (banks: BankEmailParsingEntry[]): Promise<boolean> => {
    const store = await DemoExpenseAPI.getStore();
    store.emailParseBanks = JSONCopy(banks);
    return true;
  };

  static getPaymentSources = async (): Promise<PaymentSourceCatalogEntry[]> => {
    const store = await DemoExpenseAPI.getStore();
    return migratePaymentSourceCatalog(JSONCopy(store.paymentSources));
  };

  static updatePaymentSources = async (sources: PaymentSourceCatalogEntry[]): Promise<boolean> => {
    const store = await DemoExpenseAPI.getStore();
    store.paymentSources = JSONCopy(sources);
    return true;
  };

  static setOneDoc = async (key: string, val: unknown, collectionName: ClientUserCollection = 'config') => {
    const store = await DemoExpenseAPI.getStore();
    store.docs[DemoExpenseAPI.docKey(collectionName, key)] = JSONCopy(val);
  };

  static getOneDoc = async (key: string, collectionName: ClientUserCollection = 'config') => {
    const store = await DemoExpenseAPI.getStore();
    const saved = store.docs[DemoExpenseAPI.docKey(collectionName, key)];
    return saved == null ? null : JSONCopy(saved);
  };

  static deleteOneDoc = async (key: string, collectionName: ClientUserCollection = 'config') => {
    const store = await DemoExpenseAPI.getStore();
    delete store.docs[DemoExpenseAPI.docKey(collectionName, key)];
    return true;
  };

  static processData = async () => {
    return;
  };

  static addExpense = async (_expense: Expense, operation = 'update'): Promise<Expense> => {
    const store = await DemoExpenseAPI.getStore();
    const expense = JSONCopy(_expense);
    const persisted = isPersistedExpenseId(expense.id);
    const key = persisted
      ? String(expense.id).trim()
      : getDateJsIdFormat(new Date(expense.date)) + ' ' + expense.vendor.slice(0, 10);
    expense.modifiedDate = Date.now();
    expense.cost = Number(expense.cost.toFixed(2));
    expense.operation = operation;
    expense.id = key;
    Object.assign(expense, withTags(expense, readTags(expense)));
    const share = normalizeShare(expense.share);
    if (share === undefined) {
      delete expense.share;
    } else {
      expense.share = share;
    }

    const index = store.expenses.findIndex((item) => item.mailId === expense.mailId || item.id === expense.id);
    if (index > -1 && persisted) {
      const {next, patch} = applyExpenseEdit(store.expenses[index], {
        primary: primaryTag(expense),
        addExtras: extraTags(expense),
        cost: expense.cost,
        vendor: expense.vendor,
        date: expense.date,
        type: expense.type,
        costType: expense.costType,
        operation,
        ...(Object.prototype.hasOwnProperty.call(_expense, 'share') ? {share: share ?? null} : {}),
        ...(Object.prototype.hasOwnProperty.call(_expense, 'description')
          ? {description: expense.description ?? null}
          : {}),
      });
      return DemoExpenseAPI.commitExpense(store, index, next, patch, key);
    }
    if (index > -1) {
      store.expenses[index] = JSONCopy(expense);
    } else {
      store.expenses.push(JSONCopy(expense));
    }
    return JSONCopy(expense);
  };

  static updateExpense = async (id: string, edit: ExpenseEdit): Promise<Expense> => {
    const store = await DemoExpenseAPI.getStore();
    const index = store.expenses.findIndex((item) => item.id === id || item.mailId === id);
    if (index < 0) {
      throw new Error('Expense no longer exists');
    }
    const {next, patch} = applyExpenseEdit(store.expenses[index], edit);
    return DemoExpenseAPI.commitExpense(store, index, next, patch);
  };

  static deleteExpense = async (expense: Expense): Promise<boolean> => {
    const store = await DemoExpenseAPI.getStore();
    store.expenses = store.expenses.filter(
      (item) => item.id !== expense.id && item.mailId !== expense.mailId,
    );
    return true;
  };

  static getExpenseList = async (overrideLastDate: number | undefined = undefined): Promise<Expense[]> => {
    const store = await DemoExpenseAPI.getStore(overrideLastDate !== undefined);
    return store.expenses
      .filter((item) => item.operation !== 'delete')
      .filter((item) => !DemoExpenseAPI.isHiddenDuplicate(item))
      .map((item) => adaptExpense(item));
  };

  static getDuplicateCandidates = async (): Promise<DuplicateCandidatePair[]> => {
    const store = await DemoExpenseAPI.getStore();
    const all = store.expenses;
    const pending = all.filter((item) => item.dupeStatus === 'pending' && Boolean(item.dupeCandidateOf));
    const pairs: DuplicateCandidatePair[] = [];
    for (const drop of pending) {
      const keep = all.find((item) => item.id === drop.dupeCandidateOf);
      if (!keep) {
        continue;
      }
      pairs.push({
        keep,
        drop,
        rule: drop.dupeRule || 'review',
      });
    }
    return pairs;
  };

  static resolveDuplicate = async (
    keep: Expense,
    drop: Expense,
    action: 'confirmed' | 'rejected',
  ): Promise<Expense> => {
    if (action === 'confirmed') {
      return DemoExpenseAPI.updateExpense(drop.id, {
        dupe: {
          duplicateOf: keep.id,
          dupeStatus: 'confirmed',
          dupeCandidateOf: null,
        },
      });
    }
    return DemoExpenseAPI.updateExpense(drop.id, {
      dupe: {
        dupeStatus: 'rejected',
        duplicateOf: null,
        dupeCandidateOf: null,
        dupeRule: null,
      },
    });
  };

  static getTagConfig = async (): Promise<TagConfig> => {
    const store = await DemoExpenseAPI.getStore();
    return resolveTagConfig({
      tagList: store.tags,
      legacyTagList: store.legacyTags || [],
      excludedTags: store.excludedTags,
    });
  };

  static getTagList = async () => {
    return (await DemoExpenseAPI.getTagConfig()).tagList;
  };

  static updateTagConfig = async (config: TagConfig) => {
    const store = await DemoExpenseAPI.getStore();
    store.tags = JSONCopy(config.tagList);
    store.legacyTags = JSONCopy(config.legacyTagList || []);
    store.excludedTags = JSONCopy(config.excludedTags || []);
  };

  static updateTagList = async (tags: string[]) => {
    const current = await DemoExpenseAPI.getTagConfig();
    await DemoExpenseAPI.updateTagConfig({
      tagList: tags,
      legacyTagList: current.legacyTagList,
      excludedTags: current.excludedTags,
    });
  };

  static getBankConfig = async (): Promise<BankConfig> => {
    const store = await DemoExpenseAPI.getStore();
    return JSONCopy(store.bankConfig);
  };

  static updateBankConfig = async (config: BankConfig) => {
    const store = await DemoExpenseAPI.getStore();
    store.bankConfig = JSONCopy(config);
    return true;
  };

  static getDarkModeConfig = async (): Promise<boolean> => {
    const store = await DemoExpenseAPI.getStore();
    return store.darkMode;
  };

  static updateDarkMode = async (val: boolean) => {
    const store = await DemoExpenseAPI.getStore();
    store.darkMode = val;
    return true;
  };

  static resetSyncWatermarksIfNeeded = async (): Promise<void> => {
    return;
  };

  static getVendorTagList = async (overrideLastDate: number | undefined = undefined): Promise<VendorTag[]> => {
    void overrideLastDate;
    const store = await DemoExpenseAPI.getStore();
    return JSONCopy(store.vendorTags);
  };

  static updateVendorTag = async (vendorTag: VendorTag) => {
    const store = await DemoExpenseAPI.getStore();
    const next = JSONCopy(vendorTag);
    if (!next.id) {
      next.id = next.vendor;
    }
    next.date = Date.now();
    const index = store.vendorTags.findIndex((item) => item.id === next.id || item.vendor === next.vendor);
    if (index > -1) {
      store.vendorTags[index] = next;
    } else {
      store.vendorTags.push(next);
    }
    return true;
  };

  static deleteVendorTag = async (vendorTagId: string) => {
    const store = await DemoExpenseAPI.getStore();
    store.vendorTags = store.vendorTags.filter((item) => item.id !== vendorTagId && item.vendor !== vendorTagId);
    return true;
  };

  static autoTagPastExpenses = async (startDate: number): Promise<number> => {
    const store = await DemoExpenseAPI.getStore();
    const vendorTagMap = new Map(store.vendorTags
      .filter((vt) => vendorKey(vt?.vendor))
      .map((vt) => [vendorKey(vt.vendor), vt.tag]));
    if (vendorTagMap.size === 0) {
      return 0;
    }

    const candidateIds = store.expenses
      .filter((expense) => !primaryTag(expense) && expense.modifiedDate >= startDate)
      .filter((expense) => vendorKey(expense.vendor) && vendorTagMap.has(vendorKey(expense.vendor)))
      .map((expense) => expense.id);
    let processedCount = 0;
    for (const id of candidateIds) {
      const index = store.expenses.findIndex((item) => item.id === id);
      if (index < 0) {
        continue;
      }
      const current = store.expenses[index];
      if (primaryTag(current)) {
        continue;
      }
      const newTag = vendorTagMap.get(vendorKey(current.vendor));
      if (!newTag) {
        continue;
      }
      processedCount += 1;
      store.expenses[index] = {
        ...withTags(current, normalizeTags(newTag, extraTags(current)).tags),
        modifiedDate: Date.now(),
      };
    }
    return processedCount;
  };

  static addBudget = async (_budget: Budget, operation = 'update'): Promise<Budget> => {
    const store = await DemoExpenseAPI.getStore();
    const budget = JSONCopy(_budget);
    const key = budget.name.toLowerCase().replace(/\s+/g, '_') + '_' + Date.now();
    budget.modifiedDate = Date.now();
    budget.operation = operation;
    budget.id = key;
    store.budgets.push(budget);
    return budget;
  };

  static updateBudget = async (_budget: Budget): Promise<Budget> => {
    const store = await DemoExpenseAPI.getStore();
    const budget = JSONCopy(_budget);
    budget.modifiedDate = Date.now();
    const index = store.budgets.findIndex((item) => item.id === budget.id);
    if (index > -1) {
      store.budgets[index] = budget;
    } else {
      store.budgets.push(budget);
    }
    return budget;
  };

  static deleteBudget = async (budget: Budget): Promise<boolean> => {
    const store = await DemoExpenseAPI.getStore();
    store.budgets = store.budgets.filter((item) => item.id !== budget.id);
    return true;
  };

  static getBudgetList = async (overrideLastDate: number | undefined = undefined): Promise<Budget[]> => {
    void overrideLastDate;
    const store = await DemoExpenseAPI.getStore();
    return store.budgets.filter((item) => item.operation !== 'delete');
  };
}
