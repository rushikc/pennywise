/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {render, screen} from '@testing-library/react';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import BudgetPage from './Budget';
import {useIsDesktop} from '../../hooks/useIsDesktop';
import expenseReducer, {expenseSlice} from '../../store/expenseSlice';
import {Budget} from '../../Types';

jest.mock('../../api/ExpenseAPI', () => ({
  ExpenseAPI: {addBudget: jest.fn(), updateBudget: jest.fn(), deleteBudget: jest.fn()},
}));

jest.mock('../../store/alertActions', () => ({
  createTimedAlert: jest.fn(),
}));

jest.mock('../../api/FinanceIndexDB', () => ({
  FinanceIndexDB: {addVendorTag: jest.fn()},
}));

jest.mock('../../hooks/useIsDesktop', () => ({
  useIsDesktop: jest.fn(),
}));

const mockedDesktop = useIsDesktop as jest.Mock;

const foodBudget = (): Budget => ({
  id: 'b1',
  name: 'Food',
  amount: 1000,
  tagList: ['food'],
  modifiedDate: 1,
});

const renderBudget = (budgets: Budget[]) => {
  const store = configureStore({reducer: {expense: expenseReducer}});
  store.dispatch(expenseSlice.actions.setExpenseState({
    expenseList: [],
    vendorTagList: [],
    darkMode: false,
  }));
  store.dispatch(expenseSlice.actions.setBudgetList(budgets));
  return render(
    <Provider store={store}>
      <BudgetPage/>
    </Provider>,
  );
};

describe('Budget page empty and zero-spent states', () => {
  beforeEach(() => {
    mockedDesktop.mockReturnValue(false);
  });

  it('renders budget cards with zero spent when there are no expenses', async () => {
    renderBudget([foodBudget()]);
    const card = await screen.findByTestId('budget-card');
    expect(card).toHaveTextContent('Food');
    expect(screen.getByTestId('spent-amount')).toHaveTextContent('Spent: ₹0');
  });

  it('shows an empty state when there are no budgets', async () => {
    renderBudget([]);
    expect(await screen.findByTestId('budget-empty')).toHaveTextContent('No budgets yet');
    expect(screen.queryByTestId('budget-card')).not.toBeInTheDocument();
  });
});

describe('Budget page chrome', () => {
  it('keeps the bottom month chip and add FAB on phone', async () => {
    mockedDesktop.mockReturnValue(false);
    renderBudget([foodBudget()]);
    await screen.findByTestId('budget-card');
    expect(screen.getByRole('button', {name: 'add'})).toBeInTheDocument();
    expect(screen.getByRole('button', {name: /Select Month|\d{4}/})).toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Add budget'})).not.toBeInTheDocument();
    expect(screen.queryByTestId('budget-month')).not.toBeInTheDocument();
  });

  it('puts the month filter and Add budget in the header on desktop', async () => {
    mockedDesktop.mockReturnValue(true);
    renderBudget([foodBudget()]);
    await screen.findByTestId('budget-card');
    expect(screen.getByRole('button', {name: 'Add budget'})).toBeInTheDocument();
    expect(screen.getByTestId('budget-month')).toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'add'})).not.toBeInTheDocument();
  });
});
