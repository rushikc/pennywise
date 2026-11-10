/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

export const EXPENSE_LAST_UPDATE = 'expenseLastUpdate';
export const TAG_LAST_UPDATE = 'tagLastUpdate';
export const BUDGET_LAST_UPDATE = 'budgetLastUpdate';
export const EXPENSE_SCHEMA_VERSION_KEY = 'expenseSchemaVersion';
export const EXPENSE_SCHEMA_VERSION = 'tags-v1';
export const SYNC_RESET_VERSION_KEY = 'syncResetVersion';
export const SYNC_RESET_VERSION = 'import-2026-11';

export function expenseSchemaNeedsFullRefetch(stored: string | number | undefined | null): boolean {
  return String(stored ?? '') !== EXPENSE_SCHEMA_VERSION;
}

export function syncNeedsFullRefetch(stored: string | number | undefined | null): boolean {
  return String(stored ?? '') !== SYNC_RESET_VERSION;
}

/** IndexedDB config key; mirrors Firestore `users/{uid}/config/emailParseBanks`. */
export const EMAIL_PARSE_BANKS_CACHE_KEY = 'emailParseBanks';
/** IndexedDB config key; mirrors Firestore `users/{uid}/config/paymentSources`. */
export const PAYMENT_SOURCES_CACHE_KEY = 'paymentSources';

export {chartColors as CHART_COLORS} from '../styles/designTokens';
export const OFFLINE_SAVE_MESSAGE = 'You\'re offline, the save needs a connection';
