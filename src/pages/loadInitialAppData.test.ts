/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

const mockProcessData = jest.fn();
const mockResetSync = jest.fn();
const mockGetVendorTagList = jest.fn();
const mockGetExpenseList = jest.fn();
const mockGetBudgetList = jest.fn();
const mockGetTagConfig = jest.fn();
const mockGetDarkModeConfig = jest.fn();
const mockGetPaymentSources = jest.fn();
const mockSetExpenseState = jest.fn();
const mockSetBudgetList = jest.fn();
const mockSetTagConfig = jest.fn();
const mockSetAppLoadError = jest.fn();

jest.mock('../api/ExpenseAPI', () => ({
  ExpenseAPI: {
    processData: (...args: unknown[]) => mockProcessData(...args),
    resetSyncWatermarksIfNeeded: (...args: unknown[]) => mockResetSync(...args),
    getVendorTagList: (...args: unknown[]) => mockGetVendorTagList(...args),
    getExpenseList: (...args: unknown[]) => mockGetExpenseList(...args),
    getBudgetList: (...args: unknown[]) => mockGetBudgetList(...args),
    getTagConfig: (...args: unknown[]) => mockGetTagConfig(...args),
    getDarkModeConfig: (...args: unknown[]) => mockGetDarkModeConfig(...args),
    getPaymentSources: (...args: unknown[]) => mockGetPaymentSources(...args),
  },
}));

jest.mock('../store/expenseActions', () => ({
  setExpenseState: (...args: unknown[]) => mockSetExpenseState(...args),
  setBudgetList: (...args: unknown[]) => mockSetBudgetList(...args),
  setTagConfig: (...args: unknown[]) => mockSetTagConfig(...args),
  setPaymentSources: jest.fn(),
  setAppLoadError: (...args: unknown[]) => mockSetAppLoadError(...args),
}));

let dataMode: 'demo' | 'live' | 'checking' = 'live';

jest.mock('./login/dataMode', () => ({
  getDataMode: () => dataMode,
}));

import {loadInitialAppData} from './dataValidations';
import {makeExpense} from '../testUtils';

describe('loadInitialAppData', () => {
  beforeEach(() => {
    dataMode = 'live';
    mockProcessData.mockReset().mockResolvedValue(undefined);
    mockResetSync.mockReset().mockResolvedValue(undefined);
    mockGetVendorTagList.mockReset().mockResolvedValue([]);
    mockGetExpenseList.mockReset().mockResolvedValue([makeExpense({id: 'e1'})]);
    mockGetBudgetList.mockReset().mockResolvedValue([]);
    mockGetTagConfig.mockReset().mockResolvedValue({tagList: ['food'], legacyTagList: [], excludedTags: []});
    mockGetDarkModeConfig.mockReset().mockResolvedValue(false);
    mockGetPaymentSources.mockReset().mockResolvedValue([]);
    mockSetExpenseState.mockReset();
    mockSetBudgetList.mockReset();
    mockSetTagConfig.mockReset();
    mockSetAppLoadError.mockReset();
  });

  it('clears loading with an error when the sync-watermark reset rejects', async () => {
    mockResetSync.mockRejectedValue(new Error('IndexedDB failed'));
    await loadInitialAppData();
    expect(mockSetAppLoadError).toHaveBeenCalledWith('IndexedDB failed');
    expect(mockSetExpenseState).not.toHaveBeenCalled();
    expect(mockGetExpenseList).not.toHaveBeenCalled();
  });

  it('clears loading with an error when the initial data fetch rejects', async () => {
    mockGetExpenseList.mockRejectedValue(new Error('Firestore unavailable'));
    await loadInitialAppData();
    expect(mockResetSync).toHaveBeenCalled();
    expect(mockSetAppLoadError).toHaveBeenCalledWith('Firestore unavailable');
    expect(mockSetExpenseState).not.toHaveBeenCalled();
  });

  it('loads expenses after a successful reset', async () => {
    await loadInitialAppData();
    expect(mockSetAppLoadError).not.toHaveBeenCalled();
    expect(mockSetExpenseState).toHaveBeenCalled();
  });
});
