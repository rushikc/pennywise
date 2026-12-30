/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import dayjs from 'dayjs';
import {Budget, BudgetProgress, Expense, MonthYear} from '../../Types';
import {splitForStats} from '../../domain/exclusion';
import {primaryTag} from '../../domain/tags';

export const filterExpensesByMonth = (expenses: Expense[], monthYear: MonthYear): Expense[] => {
  return expenses.filter(expense => {
    const expenseDate = dayjs(new Date(expense.date));
    return expenseDate.year() === monthYear.year && expenseDate.month() === monthYear.month;
  });
};

export const calculateBudgetProgress = (
  expenses: Expense[],
  budgets: Budget[],
  excludedTags: string[] = [],
): BudgetProgress[] => {
  const {included} = splitForStats(expenses, excludedTags);
  return budgets.map(budget => {
    let spent: number;

    if (budget.tagList.includes('All')) {
      spent = included
        .filter(expense => expense.costType === 'debit')
        .reduce((sum, expense) => sum + expense.cost, 0);
    } else {
      spent = included
        .filter(expense => expense.costType === 'debit')
        .filter(expense => {
          const primary = primaryTag(expense);
          if (!primary) {
            return false;
          }
          return budget.tagList.some(tag => primary.toLowerCase() === tag.toLowerCase());
        })
        .reduce((sum, expense) => sum + expense.cost, 0);
    }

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
