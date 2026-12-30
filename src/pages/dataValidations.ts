import {Budget, Expense, PaymentSourceCatalogEntry, TagConfig, VendorTag} from '../Types';
import dayjs from 'dayjs';
import {getDateMonth, sortByKey} from '../utility/utility';
import {ExpenseAPI} from '../api/ExpenseAPI';
import {getDataMode} from './login/dataMode';
import {setAppLoadError, setBudgetList, setExpenseState, setPaymentSources, setTagConfig} from '../store/expenseActions';
import {displayTag, groupKey, primaryTag, readTags, tagListStatus} from '../domain/tags';
import {isExcludedFromStats} from '../domain/exclusion';
import {matchesPaymentSourceFilter, migratePaymentSourceCatalog} from '../domain/paymentSource';

// Define date range options
export type DateRange = '1d' | '7d' | '14d' | '30d' | '60d' | '90d' | '180d' | '366d' | '732d' | '1800d';

export type GroupByOption = 'days' | 'vendor' | 'cost' | 'tags';
/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

export type SortByOption = 'cost' | 'count' | 'date' | null;

export type CalculationOption = 'average' | 'median';


export const loadInitialAppData = async (overrideLastDate?: number) => {
  void ExpenseAPI.processData();

  const applyResults = (
    vendorTagResult: VendorTag[],
    expenseResult: Expense[],
    budgetResult: Budget[],
    tagConfig: TagConfig,
    darkMode: boolean,
    paymentSources: PaymentSourceCatalogEntry[],
  ) => {
    const expenseList = sortByKey(expenseResult, 'date');
    setExpenseState(expenseList, vendorTagResult, darkMode);
    setBudgetList(budgetResult);
    setTagConfig(tagConfig);
    setPaymentSources(migratePaymentSourceCatalog(paymentSources));
  };

  try {
    if (getDataMode() === 'live') {
      await ExpenseAPI.resetSyncWatermarksIfNeeded();
    }

    if (overrideLastDate !== undefined) {
      const expenseResult = await ExpenseAPI.getExpenseList(overrideLastDate);
      const [vendorTagResult, budgetResult, tagConfig, darkMode, paymentSources] = await Promise.all([
        ExpenseAPI.getVendorTagList(overrideLastDate),
        ExpenseAPI.getBudgetList(overrideLastDate),
        ExpenseAPI.getTagConfig(),
        ExpenseAPI.getDarkModeConfig(),
        ExpenseAPI.getPaymentSources(),
      ]);
      applyResults(vendorTagResult, expenseResult, budgetResult, tagConfig, darkMode, paymentSources);
      return;
    }

    const [vendorTagResult, expenseResult, budgetResult, tagConfig, darkMode, paymentSources] = await Promise.all([
      ExpenseAPI.getVendorTagList(),
      ExpenseAPI.getExpenseList(),
      ExpenseAPI.getBudgetList(),
      ExpenseAPI.getTagConfig(),
      ExpenseAPI.getDarkModeConfig(),
      ExpenseAPI.getPaymentSources(),
    ]);
    applyResults(vendorTagResult, expenseResult, budgetResult, tagConfig, darkMode, paymentSources);
  } catch (error) {
    const message = error instanceof Error && error.message
      ? error.message
      : 'Unable to load your expenses.';
    setAppLoadError(message);
  }
};


// Define filter options
export const filterOptions: { id: DateRange, label: string }[] = [
  {id: '1d', label: '1 Day'},
  {id: '7d', label: '7 Days'},
  {id: '14d', label: '2 Weeks'},
  {id: '30d', label: '1 Month'},
  {id: '60d', label: '2 Month'},
  {id: '90d', label: '3 Month'},
  {id: '180d', label: '6 Month'},
  {id: '366d', label: '1 year'},
  {id: '732d', label: '2 year'},
  {id: '1800d', label: 'All Time'}
];

// Define group by options
export const groupByOptions: { id: GroupByOption, label: string }[] = [
  {id: 'days', label: 'Days'},
  {id: 'vendor', label: 'Vendor'},
  {id: 'tags', label: 'Tags'},
  {id: 'cost', label: 'Cost'},
];

// Define sort by options
export const sortByOptions: { id: SortByOption, label: string }[] = [
  {id: 'cost', label: 'Total Cost'},
  {id: 'count', label: 'Expenses Count'},
];

// Define sort by options
export const calculationOptions: { id: CalculationOption, label: string }[] = [
  {id: 'average', label: 'Average'},
  {id: 'median', label: 'Median'},
];

// Interface for grouped expenses
export interface GroupedExpenses {
  [groupKey: string]: {
    groupLabel: string;
    expenses: Expense[];
    totalAmount: number;
    unlisted?: boolean;
  };
}

// Filter expenses based on date range
export const filterExpensesByDate = (
  expenses: Expense[],
  selectedRange: DateRange
): Expense[] => {
  if (expenses.length === 0) {
    return [];
  }

  const now = dayjs();
  let startDate: dayjs.Dayjs;

  switch (selectedRange) {
  case '1d':
    startDate = now.subtract(1, 'day');
    break;
  case '7d':
    startDate = now.subtract(7, 'day');
    break;
  case '14d':
    startDate = now.subtract(14, 'day');
    break;
  case '30d':
    startDate = now.subtract(30, 'day');
    break;
  case '60d':
    startDate = now.subtract(60, 'day');
    break;
  case '90d':
    startDate = now.subtract(90, 'day');
    break;
  case '180d':
    startDate = now.subtract(180, 'day');
    break;
  case '366d':
    startDate = now.subtract(366, 'day');
    break;
  case '732d':
    startDate = now.subtract(732, 'day');
    break;
  case '1800d':
    startDate = now.subtract(1800, 'day');
    break;
  default:
    startDate = now.subtract(7, 'day');
  }

  return expenses.filter(expense => {
    const expenseDate = dayjs(new Date(expense.date));
    return expenseDate.isAfter(startDate) || expenseDate.isSame(startDate, 'day');
  });
};

// Filter expenses based on search term
export const searchExpenses = (
  expenses: Expense[],
  searchTerm: string
): Expense[] => {
  if (searchTerm.trim() === '') {
    return expenses;
  }

  const searchTermLower = searchTerm.toLowerCase();
  return expenses.filter(expense => {
    return (
      expense.vendor.toLowerCase().includes(searchTermLower) ||
      expense.cost.toString().includes(searchTermLower) ||
      readTags(expense).some((tag) => tag.toLowerCase().includes(searchTermLower)) ||
      (expense.description && expense.description.toLowerCase().includes(searchTermLower))
    );
  });
};

export const filterExpensesByPaymentSource = (
  expenses: Expense[],
  selectedKeys: string[],
): Expense[] => {
  return expenses.filter((expense) => matchesPaymentSourceFilter(expense.paymentSource, selectedKeys));
};

// Group expenses based on selected grouping option
export const groupExpenses = (
  expenses: Expense[],
  selectedGroupBy: GroupByOption,
  lists: {tagList?: string[]; legacyTagList?: string[]} = {},
  excludedTags: string[] = [],
): GroupedExpenses => {
  if (expenses.length === 0) {
    return {};
  }

  const grouped: GroupedExpenses = {};

  expenses.forEach(expense => {
    let key: string;
    let groupLabel: string;
    let unlisted = false;

    switch (selectedGroupBy) {
    case 'days':
      key = dayjs(new Date(expense.date)).format('YYYY-MM-DD');
      groupLabel = getDateMonth(expense.date);
      break;

    case 'vendor':
      key = expense.vendor.toLowerCase();
      groupLabel = expense.vendor;
      break;

    case 'cost': {
      const cost = Number(expense.cost);
      if (cost <= 100) {
        key = 'range_0_100';
        groupLabel = '₹0 - ₹100';
      } else if (cost <= 500) {
        key = 'range_100_500';
        groupLabel = '₹100 - ₹500';
      } else if (cost <= 1000) {
        key = 'range_500_1000';
        groupLabel = '₹500 - ₹1000';
      } else {
        key = 'range_1000_plus';
        groupLabel = '₹1000+';
      }
      break;
    }

    case 'tags': {
      const primary = primaryTag(expense);
      key = groupKey(primary) || 'untagged';
      groupLabel = primary
        ? (displayTag(primary, lists.tagList, lists.legacyTagList) || primary)
        : 'Untagged';
      unlisted = tagListStatus(primary, lists.tagList, lists.legacyTagList) === 'unlisted';
      break;
    }

    default:
      key = dayjs(new Date(expense.date)).format('YYYY-MM-DD');
      groupLabel = getDateMonth(expense.date);
    }

    if (!grouped[key]) {
      grouped[key] = {
        groupLabel,
        expenses: [],
        totalAmount: 0,
        ...(unlisted ? {unlisted: true} : {}),
      };
    }

    grouped[key].expenses.push(expense);
    if (!isExcludedFromStats(expense, excludedTags)) {
      grouped[key].totalAmount += expense.costType === 'debit' ? -Number(expense.cost) : Number(expense.cost);
    }
  });

  return grouped;
};

type ExpenseGroup = GroupedExpenses[string];

/** Home list order. Date groups are newest first. Cost and count are highest total first. */
export const compareExpenseGroups = (
  groupBy: GroupByOption,
  sortBy: SortByOption,
  [keyA, groupA]: [string, ExpenseGroup],
  [keyB, groupB]: [string, ExpenseGroup],
): number => {
  if (groupBy === 'days' && (sortBy === 'date' || sortBy == null)) {
    return keyB.localeCompare(keyA);
  }
  if (sortBy === 'cost') {
    return groupB.totalAmount - groupA.totalAmount;
  }
  return groupB.expenses.length - groupA.expenses.length;
};
