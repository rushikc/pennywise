/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {expenseSlice} from './expenseSlice';
import {RootState, store} from './store';
import {Budget, Expense, PaymentSourceCatalogEntry, TagConfig, VendorTag} from '../Types';


export const selectExpense = (state: RootState) => state.expense;

export const setExpenseList = (expenses: Expense[]) => store.dispatch(expenseSlice.actions.setExpenseList(expenses));
export const setTagExpense = (expense: Expense) => store.dispatch(expenseSlice.actions.setTagExpense(expense));
export const setTagMap = (tag: VendorTag) => store.dispatch(expenseSlice.actions.setTagMap(tag));
export const updateExpense = (expense: Expense) => store.dispatch(expenseSlice.actions.updateExpense(expense));
export const hideTagExpense = () => store.dispatch(expenseSlice.actions.hideTagExpense());
export const setExpenseState = (expenseList: Expense[], vendorTagList: VendorTag[], darkMode: boolean) => store.dispatch(expenseSlice.actions.setExpenseState({
  expenseList,
  vendorTagList,
  darkMode
}));

export const setTagList = (tags: string[]) => store.dispatch(expenseSlice.actions.setTagList(tags));
export const setLegacyTagList = (tags: string[]) => store.dispatch(expenseSlice.actions.setLegacyTagList(tags));
export const setTagConfig = (config: TagConfig) => {
  store.dispatch(expenseSlice.actions.setTagList(config.tagList));
  store.dispatch(expenseSlice.actions.setLegacyTagList(config.legacyTagList || []));
  store.dispatch(expenseSlice.actions.setExcludedTags(config.excludedTags || []));
};
export const addTag = (tag: string) => store.dispatch(expenseSlice.actions.addTag(tag));
export const deleteTag = (tag: string) => store.dispatch(expenseSlice.actions.deleteTag(tag));
export const mergeSaveExpense = (originalExpenses: Expense[], mergedExpense: Expense) =>
  store.dispatch(expenseSlice.actions.mergeSaveExpense({originalExpenses, mergedExpense}));
export const deleteExpense = (expense: Expense) => store.dispatch(expenseSlice.actions.deleteExpense(expense));
export const toggleDarkMode = () => store.dispatch(expenseSlice.actions.toggleDarkMode());

// Budget actions following the same pattern
export const setBudgetList = (budgets: Budget[]) => store.dispatch(expenseSlice.actions.setBudgetList(budgets));
export const addBudget = (budget: Budget) => store.dispatch(expenseSlice.actions.addBudget(budget));
export const updateBudget = (budget: Budget) => store.dispatch(expenseSlice.actions.updateBudget(budget));
export const deleteBudget = (budgetId: string) => store.dispatch(expenseSlice.actions.deleteBudget(budgetId));
export const setPaymentSources = (sources: PaymentSourceCatalogEntry[]) =>
  store.dispatch(expenseSlice.actions.setPaymentSources(sources));
export const resetExpenseState = () => store.dispatch(expenseSlice.actions.resetExpenseState());
export const setAppLoadError = (message: string) => store.dispatch(expenseSlice.actions.setAppLoadError(message));
export const beginAppLoad = () => store.dispatch(expenseSlice.actions.beginAppLoad());
