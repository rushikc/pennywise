/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {initializeApp} from 'firebase/app';
import {collection, deleteDoc, deleteField, doc, getDoc, getDocs, getFirestore, query, setDoc, where} from 'firebase/firestore/lite';
import {
  BUDGET_LAST_UPDATE,
  EMAIL_PARSE_BANKS_CACHE_KEY,
  PAYMENT_SOURCES_CACHE_KEY,
  EXPENSE_LAST_UPDATE,
  EXPENSE_SCHEMA_VERSION,
  EXPENSE_SCHEMA_VERSION_KEY,
  expenseSchemaNeedsFullRefetch,
  SYNC_RESET_VERSION,
  SYNC_RESET_VERSION_KEY,
  syncNeedsFullRefetch,
  TAG_LAST_UPDATE,
} from '../utility/constants';
import {firebaseConfig} from '../firebase/firebase-public';
import {connectEmulators, connectFullFirestoreEmulator} from '../firebase/e2eEmulators';
import {getDateJsIdFormat, getUnixTimestamp, JSONCopy, sleep} from '../utility/utility';
import {FinanceIndexDB} from './FinanceIndexDB';
import {ErrorHandlers} from '../components/ErrorHandlers';
import {BankConfig, BankEmailParsingEntry, Budget, DuplicateCandidatePair, Expense, PaymentSourceCatalogEntry, TagConfig, VendorTag} from '../Types';
import {
  adaptExpense,
  applyExpenseEdit,
  extraTags,
  isPersistedExpenseId,
  normalizeDescription,
  normalizeTags,
  primaryTag,
  readTags,
  vendorKey,
  withTags,
  type ExpenseEdit,
} from '../domain/tags';
import {migratePaymentSourceCatalog} from '../domain/paymentSource';
import {resolveTagConfig} from '../domain/exclusion';
import {normalizeShare} from '../domain/share';
import {isHiddenDuplicate} from './duplicateLogic';
import type {ClientUserCollection} from './firestorePaths';
import {userCollectionSegments, userDocSegments} from './firestorePaths';
import {currentUid} from './liveCurrentUid';

// DocumentDB from Firebase document types
// eslint-disable-next-line
export type DocumentData = { [field: string]: unknown };


const app = initializeApp(firebaseConfig);
connectEmulators(app);
const db = getFirestore(app);

const loadFullFirestore = async () => {
  const firestore = await import('firebase/firestore');
  const fullDb = firestore.getFirestore(app);
  connectFullFirestoreEmulator(firestore, fullDb);
  return {firestore, fullDb};
};

// The delete sentinel must come from the same SDK that writes the patch.
const toFirestorePatch = (
  patch: Record<string, unknown>,
  removeField: () => unknown,
): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  Object.entries(patch).forEach(([key, value]) => {
    out[key] = value === null && key !== 'tag' ? removeField() : value;
  });
  return out;
};

const userCol = (collectionName: ClientUserCollection) =>
  collection(db, ...userCollectionSegments(currentUid(), collectionName));

const userDoc = (collectionName: ClientUserCollection, key: string) =>
  doc(db, ...userDocSegments(currentUid(), collectionName, key));

// Utility for CRUD operations on single docs
const fireStoreDoc = {
  // eslint-disable-next-line
  set: async (collectionName: ClientUserCollection, key: string, val: unknown) => {
    try {
      await setDoc(userDoc(collectionName, key), val);
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error adding document:', e);
    }
  },
  get: async (collectionName: ClientUserCollection, key: string) => {
    try {
      const snap = await getDoc(userDoc(collectionName, key));
      return snap.exists() ? snap.data() : null;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error getting document:', e);
      return null;
    }
  },
  delete: async (collectionName: ClientUserCollection, key: string) => {
    try {
      await deleteDoc(userDoc(collectionName, key));
      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error deleting document:', e);
      return false;
    }
  }
};

export class LiveExpenseAPI {

  private static readonly EMAIL_PARSE_BANKS_DOC_ID = 'emailParseBanks';
  private static readonly PAYMENT_SOURCES_DOC_ID = 'paymentSources';

  /**
   * Reads cached bank config from IndexedDB, then loads Firestore `config/emailParseBanks`.
   * Updates IndexedDB when the remote doc is newer or missing locally; on Firestore failure,
   * returns the last cached list if available.
   */
  static getEmailParseBankList = async (): Promise<BankEmailParsingEntry[]> => {
    let parsedCache: { banks: BankEmailParsingEntry[]; modifiedDate: number } | null = null;
    try {
      const row = await FinanceIndexDB.getData('config', EMAIL_PARSE_BANKS_CACHE_KEY);
      if (row?.value != null) {
        const raw = typeof row.value === 'string' ? row.value : String(row.value);
        const parsed = JSON.parse(raw) as { banks?: BankEmailParsingEntry[]; modifiedDate?: number };
        if (Array.isArray(parsed.banks)) {
          parsedCache = {
            banks: parsed.banks,
            modifiedDate: typeof parsed.modifiedDate === 'number' ? parsed.modifiedDate : 0,
          };
        }
      }
    } catch {
      // ignore corrupt cache
    }

    try {
      const remote = await LiveExpenseAPI.getOneDoc(LiveExpenseAPI.EMAIL_PARSE_BANKS_DOC_ID, 'config') as {
        banks?: BankEmailParsingEntry[];
        modifiedDate?: number;
      } | null;

      if (remote === null) {
        if (parsedCache) {
          return parsedCache.banks;
        }
        const empty: BankEmailParsingEntry[] = [];
        await FinanceIndexDB.addConfig([{
          key: EMAIL_PARSE_BANKS_CACHE_KEY,
          value: JSON.stringify({banks: empty, modifiedDate: 0}),
        }]);
        return empty;
      }

      const remoteBanks = Array.isArray(remote.banks) ? remote.banks : [];
      const remoteModified = typeof remote.modifiedDate === 'number' ? remote.modifiedDate : 0;

      if (parsedCache && parsedCache.modifiedDate > remoteModified) {
        return parsedCache.banks;
      }

      await FinanceIndexDB.addConfig([{
        key: EMAIL_PARSE_BANKS_CACHE_KEY,
        value: JSON.stringify({banks: remoteBanks, modifiedDate: remoteModified}),
      }]);
      return remoteBanks;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      if (parsedCache) {
        return parsedCache.banks;
      }
      return [];
    }
  };

  /**
   * Saves bank list to Firestore and IndexedDB (write-through cache).
   */
  static updateEmailParseBankList = async (banks: BankEmailParsingEntry[]): Promise<boolean> => {
    try {
      const modifiedDate = Date.now();
      const payload = {banks, modifiedDate};
      await LiveExpenseAPI.setOneDoc(LiveExpenseAPI.EMAIL_PARSE_BANKS_DOC_ID, payload, 'config');
      await FinanceIndexDB.addConfig([{
        key: EMAIL_PARSE_BANKS_CACHE_KEY,
        value: JSON.stringify({banks, modifiedDate}),
      }]);
      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      return false;
    }
  };

  static getPaymentSources = async (): Promise<PaymentSourceCatalogEntry[]> => {
    let parsedCache: {sources: PaymentSourceCatalogEntry[]; modifiedDate: number} | null = null;
    try {
      const row = await FinanceIndexDB.getData('config', PAYMENT_SOURCES_CACHE_KEY);
      if (row?.value != null) {
        const raw = typeof row.value === 'string' ? row.value : String(row.value);
        const parsed = JSON.parse(raw) as {sources?: PaymentSourceCatalogEntry[]; modifiedDate?: number};
        if (Array.isArray(parsed.sources)) {
          parsedCache = {
            sources: parsed.sources,
            modifiedDate: typeof parsed.modifiedDate === 'number' ? parsed.modifiedDate : 0,
          };
        }
      }
    } catch {
      // ignore corrupt cache
    }

    try {
      const remote = await LiveExpenseAPI.getOneDoc(LiveExpenseAPI.PAYMENT_SOURCES_DOC_ID, 'config') as {
        sources?: PaymentSourceCatalogEntry[];
        modifiedDate?: number;
      } | null;

      if (remote === null) {
        if (parsedCache) {
          return migratePaymentSourceCatalog(parsedCache.sources);
        }
        const empty: PaymentSourceCatalogEntry[] = [];
        await FinanceIndexDB.addConfig([{
          key: PAYMENT_SOURCES_CACHE_KEY,
          value: JSON.stringify({sources: empty, modifiedDate: 0}),
        }]);
        return empty;
      }

      const remoteSources = migratePaymentSourceCatalog(
        Array.isArray(remote.sources) ? remote.sources : [],
      );
      const remoteModified = typeof remote.modifiedDate === 'number' ? remote.modifiedDate : 0;

      if (parsedCache && parsedCache.modifiedDate > remoteModified) {
        return migratePaymentSourceCatalog(parsedCache.sources);
      }

      await FinanceIndexDB.addConfig([{
        key: PAYMENT_SOURCES_CACHE_KEY,
        value: JSON.stringify({sources: remoteSources, modifiedDate: remoteModified}),
      }]);
      return remoteSources;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      if (parsedCache) {
        return migratePaymentSourceCatalog(parsedCache.sources);
      }
      return [];
    }
  };

  static updatePaymentSources = async (sources: PaymentSourceCatalogEntry[]): Promise<boolean> => {
    try {
      const modifiedDate = Date.now();
      const payload = {sources, modifiedDate};
      await LiveExpenseAPI.setOneDoc(LiveExpenseAPI.PAYMENT_SOURCES_DOC_ID, payload, 'config');
      await FinanceIndexDB.addConfig([{
        key: PAYMENT_SOURCES_CACHE_KEY,
        value: JSON.stringify({sources, modifiedDate}),
      }]);
      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      return false;
    }
  };

  /**
   * Sets a single document in a specified Firestore collection.
   * If no collection is specified, it defaults to the 'config' collection.
   */
  static setOneDoc = async (
    key: string,
    // eslint-disable-next-line
    val: unknown,
    collectionName: ClientUserCollection = 'config') =>
    fireStoreDoc.set(collectionName, key, val);

  /**
   * Retrieves a single document from a specified Firestore collection.
   * If no collection is specified, it defaults to the 'config' collection.
   */
  static getOneDoc = async (
    key: string,
    collectionName: ClientUserCollection = 'config',
  ) => fireStoreDoc.get(collectionName, key);

  /**
   * Deletes a single document from a specified Firestore collection.
   * If no collection is specified, it defaults to the 'config' collection.
   * Returns true on successful deletion, false otherwise.
   */
  static deleteOneDoc = async (
    key: string,
    collectionName: ClientUserCollection = 'config',
  ) => fireStoreDoc.delete(collectionName, key);

  /**
   * A utility function for processing and migrating data in Firestore.
   * This function is typically used for one-off data manipulation tasks.
   */
  static processData = async () => {
    // console.log('ExpenseAPI processData ::::::::::::::::::::');
    // ProcessData.processExpenseData();
  };

  /**
   * After a back-dated import, bump SYNC_RESET_VERSION so existing devices
   * refetch expenses, vendor tags, and budgets once from 2020-01-01.
   */
  static resetSyncWatermarksIfNeeded = async (): Promise<void> => {
    const stored = await FinanceIndexDB.getData('config', SYNC_RESET_VERSION_KEY);
    if (!syncNeedsFullRefetch(stored?.value)) {
      return;
    }
    const lastUpdatedDate = getUnixTimestamp('2020-01-01');
    await FinanceIndexDB.addConfig([
      {key: EXPENSE_LAST_UPDATE, value: lastUpdatedDate},
      {key: TAG_LAST_UPDATE, value: lastUpdatedDate},
      {key: BUDGET_LAST_UPDATE, value: lastUpdatedDate},
      {key: SYNC_RESET_VERSION_KEY, value: SYNC_RESET_VERSION},
    ]);
  };


  /**
   * Adds a new expense to Firestore and IndexedDB.
   * It generates a unique key for the expense based on its date and vendor,
   * updates the modified date, and then saves the expense.
   * Returns the expense object with the generated ID.
   */
  static addExpense = async (_expense: Expense, operation = 'update'): Promise<Expense> => {

    try {

      const expense = JSONCopy(_expense);
      const persisted = isPersistedExpenseId(expense.id);
      const key = persisted
        ? String(expense.id).trim()
        : getDateJsIdFormat(new Date(expense.date)) + ' ' + expense.vendor.slice(0, 10);

      expense.modifiedDate = Date.now(); // date to epoch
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

      const docRef = userDoc('expense', key);
      if (persisted) {
        const patch: Record<string, unknown> = {
          tags: expense.tags || [],
          tag: expense.tag ?? null,
          cost: expense.cost,
          vendor: expense.vendor,
          date: expense.date,
          type: expense.type,
          costType: expense.costType,
          operation: expense.operation,
          modifiedDate: expense.modifiedDate,
        };
        if (Object.prototype.hasOwnProperty.call(_expense, 'description')) {
          patch.description = normalizeDescription(_expense.description) ?? deleteField();
        }
        if (Object.prototype.hasOwnProperty.call(_expense, 'share')) {
          patch.share = share ?? deleteField();
        }
        await setDoc(docRef, patch, {merge: true});
      } else {
        // eslint-disable-next-line
        const {id, ...expenseWithoutId} = expense;
        await setDoc(docRef, expenseWithoutId);
      }

      expense.id = key;
      await FinanceIndexDB.addExpenseList([expense]);

      // Return a new object with the updated ID instead of modifying the original
      return expense;

    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error adding document: ', e, _expense);
      return _expense;
    }
  };

  static updateExpense = async (id: string, edit: ExpenseEdit): Promise<Expense> => {
    const key = String(id).trim();
    try {
      const {firestore, fullDb} = await loadFullFirestore();
      const ref = firestore.doc(fullDb, ...userDocSegments(currentUid(), 'expense', key));
      const merged = await firestore.runTransaction(fullDb, async (transaction) => {
        const snap = await transaction.get(ref);
        if (!snap.exists()) {
          throw new Error('Expense no longer exists');
        }
        const server = adaptExpense({id: snap.id, ...snap.data()} as Expense);
        const {next, patch} = applyExpenseEdit(server, edit);
        transaction.update(ref, toFirestorePatch(patch, firestore.deleteField) as never);
        return next as Expense;
      });
      await FinanceIndexDB.addExpenseList([merged]);
      return merged;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      throw e;
    }
  };


  /**
   * Deletes an expense from both Firestore and IndexedDB.
   * The IndexedDB deletion is based on the expense's mailId.
   * Returns true on successful deletion, false otherwise.
   */
  static deleteExpense = async (expense: Expense): Promise<boolean> => {
    try {
      // First, delete from Firebase
      const docRef = userDoc('expense', expense.id);
      await deleteDoc(docRef);
      // console.debug('Expense deleted from Firebase with key: ', expense.id);

      // Then, delete from IndexedDB
      if (expense.mailId) {
        await FinanceIndexDB.deleteExpense(expense.mailId);
        // console.debug('Expense deleted from IndexedDB with mailId: ', expense.mailId);
      } else {
        // console.warn('No mailId found for expense, skipping IndexedDB deletion');
      }

      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error deleting expense:', e);
      return false;
    }
  };


  /**
   * Retrieves a list of expenses from Firestore and IndexedDB.
   * It fetches expenses modified after the last update timestamp stored in IndexedDB,
   * updates the local database, and returns the complete list of expenses.
   * An optional date can be provided to override the last update check.
   */
  static getExpenseList = async (overrideLastDate: number | undefined = undefined): Promise<Expense[]> => {
    try {
      const table = 'expense';
      let indexDocList: Expense[];
      const fireDocList: Expense[] = [];
      let lastUpdatedDate = getUnixTimestamp('2020-01-01');

      const schemaConfig = await FinanceIndexDB.getData('config', EXPENSE_SCHEMA_VERSION_KEY);
      if (expenseSchemaNeedsFullRefetch(schemaConfig?.value)) {
        lastUpdatedDate = getUnixTimestamp('2020-01-01');
        await FinanceIndexDB.addConfig([
          {key: EXPENSE_LAST_UPDATE, value: lastUpdatedDate},
          {key: EXPENSE_SCHEMA_VERSION_KEY, value: EXPENSE_SCHEMA_VERSION},
        ]);
      }

      const configData = await FinanceIndexDB.getData('config', EXPENSE_LAST_UPDATE);
      if (configData) lastUpdatedDate = Number(configData.value);
      if (overrideLastDate) lastUpdatedDate = overrideLastDate;

      const q = query(userCol(table), where('modifiedDate', '>=', lastUpdatedDate));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.docs.length) {
        fireDocList.push(...querySnapshot.docs.map(docSnap => adaptExpense({
          id: docSnap.id,
          ...docSnap.data()
        } as Expense)));
        await FinanceIndexDB.addExpenseList(fireDocList);
      }

      await FinanceIndexDB.addConfig([{key: EXPENSE_LAST_UPDATE, value: Date.now() - 3600000}]);
      indexDocList = await FinanceIndexDB.getAllData('expense');
      indexDocList = indexDocList.filter(item => item.operation !== 'delete');
      indexDocList = indexDocList.filter(item => !LiveExpenseAPI.isHiddenDuplicate(item));
      return indexDocList.map((item) => adaptExpense(item));
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error fetching expense list: ', e);
      return [];
    }
  };

  /**
   * Expenses merged automatically or confirmed by the user should not appear in lists.
   */
  static isHiddenDuplicate = isHiddenDuplicate;

  /**
   * Pending duplicate pairs flagged by the nightly dedupe job.
   */
  static getDuplicateCandidates = async (): Promise<DuplicateCandidatePair[]> => {
    try {
      const all = await FinanceIndexDB.getAllData('expense');
      const pending = all.filter(
        (item) => item.dupeStatus === 'pending' && Boolean(item.dupeCandidateOf),
      );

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
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      return [];
    }
  };

  /**
   * Confirm or reject a pending duplicate pair.
   */
  static resolveDuplicate = async (
    keep: Expense,
    drop: Expense,
    action: 'confirmed' | 'rejected',
  ): Promise<Expense> => {
    if (action === 'confirmed') {
      return LiveExpenseAPI.updateExpense(drop.id, {
        dupe: {
          duplicateOf: keep.id,
          dupeStatus: 'confirmed',
          dupeCandidateOf: null,
        },
      });
    }
    return LiveExpenseAPI.updateExpense(drop.id, {
      dupe: {
        dupeStatus: 'rejected',
        duplicateOf: null,
        dupeCandidateOf: null,
        dupeRule: null,
      },
    });
  };

  /**
   * Retrieves the list of tags from the 'tags' document in the 'config' collection.
   * Returns an array of strings representing the tags.
   */
  static getTagConfig = async (): Promise<TagConfig> => {
    try {
      const tagObject = await LiveExpenseAPI.getOneDoc('tags', 'config');
      return resolveTagConfig(tagObject);
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      return resolveTagConfig(null);
    }
  };

  static getTagList = async () => {
    return (await LiveExpenseAPI.getTagConfig()).tagList;
  };

  static updateTagConfig = async (config: TagConfig) => {
    try {
      await LiveExpenseAPI.setOneDoc('tags', {
        tagList: config.tagList,
        legacyTagList: config.legacyTagList || [],
        excludedTags: config.excludedTags || [],
      }, 'config');
    } catch (e) {
      ErrorHandlers.handleApiError(e);
    }
  };

  /**
   * Updates tagList while preserving legacyTagList on the config/tags document.
   */
  static updateTagList = async (tags: string[]) => {
    const current = await LiveExpenseAPI.getTagConfig();
    await LiveExpenseAPI.updateTagConfig({
      tagList: tags,
      legacyTagList: current.legacyTagList,
      excludedTags: current.excludedTags,
    });
  };

  /**
   * Retrieves the bank configuration from the 'bankConfig' document in the 'config' collection.
   * This includes settings for UPI and credit card expense tracking.
   */
  static getBankConfig = async (): Promise<BankConfig> => {
    try {
      const bankConfig = await LiveExpenseAPI.getOneDoc('bankConfig', 'config');

      // Return default config if not found
      if (!bankConfig) {
        return {
          enableUpi: false,
          creditCards: []
        };
      }

      return {
        enableUpi: bankConfig.enableUpi ?? false,
        creditCards: bankConfig.creditCards ?? []
      };

    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error getting bank config:', e);
      return {
        enableUpi: false,
        creditCards: [],
      };
    }
  };

  /**
   * Updates the bank configuration in the 'bankConfig' document in the 'config' collection.
   * Returns true on success, false on failure.
   */
  static updateBankConfig = async (config: BankConfig) => {
    try {
      await LiveExpenseAPI.setOneDoc('bankConfig', config, 'config');
      // console.debug('Updated bank config:', config);
      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error updating bank config:', e);
      return false;
    }
  };

  /**
   * Retrieves the dark mode setting from the 'darkMode' document in the 'config' collection.
   * Returns true if dark mode is enabled, false otherwise.
   */
  static getDarkModeConfig = async (): Promise<boolean> => {

    try {
      const darkModeConfig = await LiveExpenseAPI.getOneDoc('darkMode', 'config');
      // Return default config if not found
      if (!darkModeConfig) {
        return false; // Default to light mode
      }
      // console.debug('Retrieved dark mode config:', darkModeConfig);
      return darkModeConfig.value;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error getting dark mode config:', e);
      return false; // Default to light mode on error
    }
  };

  /**
   * Updates the dark mode setting in the 'darkMode' document in the 'config' collection.
   * Returns true on success, false on failure.
   */
  static updateDarkMode = async (val: boolean) => {
    try {
      const config = {
        value: val,
      };
      await LiveExpenseAPI.setOneDoc('darkMode', config, 'config');
      // console.debug('Updated darkMode config:', config);
      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error updating bank config:', e);
      return false;
    }
  };

  /**
   * Retrieves the list of vendor-to-tag mappings.
   * It fetches new or updated mappings from Firestore since the last check,
   * updates the local IndexedDB, and returns the full list.
   */
  static getVendorTagList = async (overrideLastDate: number | undefined = undefined): Promise<VendorTag[]> => {
    try {
      const table = 'vendorTag';
      const fireDocList: VendorTag[] = [];
      let lastUpdatedDate = getUnixTimestamp('2020-01-01');

      const configData = await FinanceIndexDB.getData('config', TAG_LAST_UPDATE);
      if (configData) {
        lastUpdatedDate = Number(configData.value);
      }
      if (overrideLastDate) lastUpdatedDate = overrideLastDate;

      const q = query(userCol(table), where('date', '>', lastUpdatedDate));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.docs.length) {
        fireDocList.push(...querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        } as VendorTag)));
        await Promise.all(fireDocList.map((val) => FinanceIndexDB.addVendorTag(val)));
      }

      await FinanceIndexDB.addConfig([{key: TAG_LAST_UPDATE, value: Date.now() - 3600000}]);
      return await FinanceIndexDB.getAllData('vendorTag');
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error getting vendor tag list: ', e);
      return [];
    }
  };


  /**
   * Updates a vendor-to-tag mapping in Firestore.
   * It sets the modified date to the current time before updating.
   * Returns true on success, false on failure.
   */
  static updateVendorTag = async (vendorTag: VendorTag) => {
    try {
      // Extract ID for use as the document key
      const {id, ...vendorTagWithoutId} = vendorTag;
      vendorTagWithoutId.date = Date.now();

      // Update in Firestore
      const docRef = userDoc('vendorTag', id);
      await setDoc(docRef, vendorTagWithoutId);
      // console.debug('VendorTag updated in Firestore with ID:', id);
      return true;

    } catch (e) {
      ErrorHandlers.handleApiError(e);
      // console.error('Error updating vendorTag:', e);
      return false;
    }
  };

  /**
   * Deletes a vendor-to-tag mapping from Firestore.
   * Returns true on successful deletion, false otherwise.
   */
  static deleteVendorTag = async (vendorTagId: string): Promise<boolean> => {
    try {
      // Delete from Firestore
      const docRef = userDoc('vendorTag', vendorTagId);
      await deleteDoc(docRef);
      // console.debug('VendorTag deleted from Firestore with ID:', vendorTagId);

      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error deleting vendorTag:', e);
      return false;
    }
  };


  /**
   * Automatically applies tags to past expenses based on vendor-to-tag mappings.
   * It fetches untagged expenses from a specified start date, matches them against
   * existing vendor tags, and updates them in batches.
   * Returns the number of expenses that were successfully tagged.
   */
  static autoTagPastExpenses = async (startDate: number): Promise<number> => {
    try {
      // console.log(`Auto-tagging expenses from ${new Date(startDate).toISOString()}`);

      // 1. Fetch all vendor tags from IndexDB
      const vendorTags: VendorTag[] = await FinanceIndexDB.getAllData('vendorTag');
      const vendorTagMap = new Map(vendorTags
        .filter((vt) => vendorKey(vt?.vendor))
        .map((vt) => [vendorKey(vt.vendor), vt.tag]));

      if (vendorTagMap.size === 0) {
        // console.log('No vendor tags found. Aborting auto-tagging.');
        return 0;
      }

      // 2. Fetch expenses from Firestore starting from the given date
      const expenseQuery = query(userCol('expense'),
        where('modifiedDate', '>=', startDate));
      const querySnapshot = await getDocs(expenseQuery);

      let processedCount = 0;
      const expensesToUpdate: Array<{id: string; vendorTag: string}> = [];

      querySnapshot.forEach((docSnap) => {
        const expense = {id: docSnap.id, ...docSnap.data()} as Expense;
        if (primaryTag(expense)) {
          return;
        }
        const key = vendorKey(expense.vendor);
        if (!key) {
          return;
        }
        const newTag = vendorTagMap.get(key);
        if (newTag) {
          expensesToUpdate.push({id: expense.id, vendorTag: newTag});
        }
      });

      if (expensesToUpdate.length > 0) {
        const batchSize = 400;
        const tagged: Expense[] = [];

        for (let i = 0; i < expensesToUpdate.length; i += batchSize) {
          const batch = expensesToUpdate.slice(i, batchSize + i);
          const {firestore, fullDb} = await loadFullFirestore();
          const updatePromises = batch.map(async ({id, vendorTag}) => {
            const ref = firestore.doc(fullDb, ...userDocSegments(currentUid(), 'expense', id));
            return firestore.runTransaction(fullDb, async (transaction) => {
              const snap = await transaction.get(ref);
              if (!snap.exists()) {
                return null;
              }
              const server = adaptExpense({id: snap.id, ...snap.data()} as Expense);
              if (primaryTag(server)) {
                return null;
              }
              const {tags} = normalizeTags(vendorTag, extraTags(server));
              const modifiedDate = Date.now();
              transaction.update(ref, {
                tags,
                tag: tags[0] ?? null,
                modifiedDate,
              });
              return {...server, tags, tag: tags[0] ?? null, modifiedDate} as Expense;
            });
          });
          const written = (await Promise.all(updatePromises)).filter((item): item is Expense => Boolean(item));
          tagged.push(...written);
          processedCount += written.length;
          if (written.length > 0) {
            await FinanceIndexDB.addExpenseList(written);
          }
          if (i + batchSize < expensesToUpdate.length) {
            await sleep(1500);
          }
        }
      }

      return processedCount;

    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error during auto-tagging process: ', e);
      return 0;
    }
  };

  /**
   * Adds a new budget to Firestore and IndexedDB.
   * It generates a unique key for the budget based on its name,
   * updates the modified date, and then saves the budget.
   * Returns the budget object with the generated ID.
   */
  static addBudget = async (_budget: Budget, operation = 'update'): Promise<Budget> => {
    try {
      const budget = JSONCopy(_budget);
      const key = budget.name.toLowerCase().replace(/\s+/g, '_') + '_' + Date.now();

      budget.modifiedDate = Date.now();
      budget.operation = operation;

      const docRef = userDoc('budget', key);

      // eslint-disable-next-line
      const {id, ...budgetWithoutId} = budget;
      await setDoc(docRef, budgetWithoutId);

      budget.id = key;
      await FinanceIndexDB.addBudgetList([budget]);

      return budget;

    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error adding budget: ', e, _budget);
      return _budget;
    }
  };

  /**
   * Updates an existing budget in Firestore and IndexedDB.
   * Returns the updated budget object.
   */
  static updateBudget = async (_budget: Budget): Promise<Budget> => {
    try {
      const budget = JSONCopy(_budget);
      budget.modifiedDate = Date.now();
      budget.operation = 'update';

      const docRef = userDoc('budget', budget.id);

      // eslint-disable-next-line
      const {id, ...budgetWithoutId} = budget;
      await setDoc(docRef, budgetWithoutId);

      await FinanceIndexDB.addBudgetList([budget]);

      return budget;

    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error updating budget: ', e, _budget);
      return _budget;
    }
  };

  /**
   * Deletes a budget from both Firestore and IndexedDB.
   * Returns true on successful deletion, false on failure.
   */
  static deleteBudget = async (budget: Budget): Promise<boolean> => {
    try {
      // First, delete from Firebase
      const docRef = userDoc('budget', budget.id);
      await deleteDoc(docRef);
      // console.debug('Budget deleted from Firebase with key: ', budget.id);

      // Then, delete from IndexedDB
      await FinanceIndexDB.deleteBudget(budget.id);
      // console.debug('Budget deleted from IndexedDB with id: ', budget.id);

      return true;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error deleting budget:', e);
      return false;
    }
  };

  /**
   * Retrieves a list of budgets from Firestore and IndexedDB.
   * It fetches budgets modified after the last update timestamp stored in IndexedDB,
   * updates the local database, and returns the complete list of budgets.
   * An optional date can be provided to override the last update check.
   */
  static getBudgetList = async (overrideLastDate: number | undefined = undefined): Promise<Budget[]> => {
    try {
      const table = 'budget';
      let indexDocList: Budget[];
      const fireDocList: Budget[] = [];
      let lastUpdatedDate = getUnixTimestamp('2020-01-01');

      const configData = await FinanceIndexDB.getData('config', BUDGET_LAST_UPDATE);
      if (configData) lastUpdatedDate = Number(configData.value);
      if (overrideLastDate) lastUpdatedDate = overrideLastDate;

      const q = query(userCol(table), where('modifiedDate', '>=', lastUpdatedDate));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.docs.length) {
        fireDocList.push(...querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        } as Budget)));
        await FinanceIndexDB.addBudgetList(fireDocList);
      }

      await FinanceIndexDB.addConfig([{key: BUDGET_LAST_UPDATE, value: Date.now() - 3600000}]);
      indexDocList = await FinanceIndexDB.getAllData('budget');
      indexDocList = indexDocList.filter(item => item.operation !== 'delete');
      return indexDocList;
    } catch (e) {
      ErrorHandlers.handleApiError(e);
      console.error('Error fetching budget list: ', e);
      return [];
    }
  };
}
