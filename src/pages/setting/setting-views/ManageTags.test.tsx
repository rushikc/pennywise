/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter} from 'react-router-dom';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import ManageTags from './ManageTags';
import expenseReducer from '../../../store/expenseSlice';
import {ExpenseAPI} from '../../../api/ExpenseAPI';

jest.mock('../../../api/ExpenseAPI', () => ({
  ExpenseAPI: {
    getTagConfig: jest.fn().mockResolvedValue({
      tagList: ['food', 'rent'],
      legacyTagList: ['tech'],
      excludedTags: [],
    }),
    updateTagConfig: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../../../api/FinanceIndexDB', () => ({
  FinanceIndexDB: {addVendorTag: jest.fn()},
}));

const renderManageTags = () => {
  const store = configureStore({
    reducer: {expense: expenseReducer},
    preloadedState: {
      expense: {
        ...configureStore({reducer: {expense: expenseReducer}}).getState().expense,
        tagList: ['food', 'rent'],
        legacyTagList: ['tech'],
        excludedTags: [],
      },
    },
  });
  return {
    store,
    ...render(
      <Provider store={store}>
        <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
          <ManageTags/>
        </MemoryRouter>
      </Provider>,
    ),
  };
};

describe('ManageTags', () => {
  it('writes the stored tagList spelling into legacyTagList', async () => {
    (ExpenseAPI.getTagConfig as jest.Mock).mockResolvedValueOnce({
      tagList: ['Food', 'rent'],
      legacyTagList: [],
      excludedTags: [],
    });
    const store = configureStore({
      reducer: {expense: expenseReducer},
      preloadedState: {
        expense: {
          ...configureStore({reducer: {expense: expenseReducer}}).getState().expense,
          tagList: ['Food', 'rent'],
          legacyTagList: [],
          excludedTags: [],
        },
      },
    });
    render(
      <Provider store={store}>
        <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
          <ManageTags/>
        </MemoryRouter>
      </Provider>,
    );
    await userEvent.click(screen.getAllByTestId('chip-delete')[0]);
    await userEvent.click(screen.getByRole('button', {name: /^delete$/i}));
    expect(store.getState().expense.legacyTagList).toEqual(['Food']);
    expect(ExpenseAPI.updateTagConfig).toHaveBeenCalledWith({
      tagList: ['rent'],
      legacyTagList: ['Food'],
      excludedTags: [],
    });
  });

  it('retires a deleted tag to legacyTagList', async () => {
    const {store} = renderManageTags();
    await userEvent.click(screen.getAllByTestId('chip-delete')[0]);
    await userEvent.click(screen.getByRole('button', {name: /^delete$/i}));
    expect(store.getState().expense.tagList).toEqual(['rent']);
    expect(store.getState().expense.legacyTagList).toEqual(['tech', 'food']);
    expect(ExpenseAPI.updateTagConfig).toHaveBeenCalledWith({
      tagList: ['rent'],
      legacyTagList: ['tech', 'food'],
      excludedTags: [],
    });
  });

  it('writes excludedTags when Exclude from totals is toggled', async () => {
    const {store} = renderManageTags();
    await userEvent.click(screen.getByRole('checkbox', {name: /exclude food from totals/i}));
    expect(store.getState().expense.excludedTags).toEqual(['food']);
    expect(ExpenseAPI.updateTagConfig).toHaveBeenCalledWith({
      tagList: ['food', 'rent'],
      legacyTagList: ['tech'],
      excludedTags: ['food'],
    });
  });

  it('restores a retired tag back to tagList', async () => {
    const {store} = renderManageTags();
    await userEvent.click(screen.getByRole('button', {name: /retired tags/i}));
    await userEvent.click(screen.getByRole('button', {name: /restore tag tech/i}));
    expect(store.getState().expense.tagList).toEqual(['food', 'rent', 'tech']);
    expect(store.getState().expense.legacyTagList).toEqual([]);
  });
});
