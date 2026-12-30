/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {Budget, BudgetProgress, Expense, MonthYear} from '../../Types';
import {expensesInMonth, selectStatsExpenses, spentAndReceived, sumSpend} from '../../domain/spend';
import {primaryTag} from '../../domain/tags';

export const filterExpensesByMonth = (expenses: Expense[], monthYear: MonthYear): Expense[] => {
  return expensesInMonth(expenses, monthYear.year, monthYear.month);
};

export const calculateBudgetProgress = (
  expenses: Expense[],
  budgets: Budget[],
  excludedTags: string[] = [],
): BudgetProgress[] => {
  const {included} = selectStatsExpenses(expenses, {excludedTags});
  const {debits} = spentAndReceived(included);
  return budgets.map(budget => {
    const counted = budget.tagList.includes('All')
      ? debits
      : debits.filter(expense => {
        const primary = primaryTag(expense);
        if (!primary) {
          return false;
        }
        return budget.tagList.some(tag => primary.toLowerCase() === tag.toLowerCase());
      });
    const spent = sumSpend(counted);

    const remaining = Math.max(0, budget.amount - spent);
    const percentage = (spent / budget.amount) * 100;

    return {
      budget,
      spent,
      remaining,
      percentage
    };
  });
};
