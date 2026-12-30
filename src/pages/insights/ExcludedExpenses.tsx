/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import React, {useMemo, useState} from 'react';
import {Card, Table} from 'antd';
import type {TableColumnsType} from 'antd';
import {Expense} from '../../Types';
import {attributedExcludedTag, summarizeExcluded} from '../../domain/exclusion';
import {getDateMonth} from '../../utility/utility';
import {formatInr} from './insightsMath';
import YourShare from '../../components/YourShare';

type Props = {
  expenses: Expense[];
  excludedTags: string[];
  isDesktop: boolean;
};

type ExcludedRow = {
  id: string;
  date: number;
  vendor: string;
  cost: number;
  share?: number;
  costType: string;
  tag: string;
};

const ExcludedExpenses: React.FC<Props> = ({expenses, excludedTags, isDesktop}) => {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const summary = useMemo(
    () => summarizeExcluded(expenses, excludedTags),
    [expenses, excludedTags],
  );
  const rows: ExcludedRow[] = useMemo(
    () => expenses.map((expense) => ({
      id: expense.id,
      date: expense.date,
      vendor: expense.vendor,
      cost: expense.cost,
      share: expense.share,
      costType: expense.costType,
      tag: attributedExcludedTag(expense, excludedTags) || '',
    })),
    [expenses, excludedTags],
  );

  if (expenses.length === 0) {
    return null;
  }

  const columns: TableColumnsType<ExcludedRow> = [
    {title: 'Date', dataIndex: 'date', width: 100, render: (date: number) => getDateMonth(date)},
    {title: 'Vendor', dataIndex: 'vendor'},
    {
      title: 'Amount',
      dataIndex: 'cost',
      width: 140,
      align: 'right',
      render: (cost: number, row) => (
        <>
          {`${row.costType === 'credit' ? '+' : '−'}${formatInr(cost)}`}
          <YourShare expense={row}/>
        </>
      ),
    },
    {title: 'Tag', dataIndex: 'tag', width: 160},
  ];

  const toggle = (id: string) => {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <Card
      title="Excluded expenses"
      className="insights-section insights-excluded"
      data-testid="excluded-expenses"
    >
      <p className="excluded-caption">Not counted in the stats above.</p>
      <div className="excluded-summary">
        <span>{summary.count} {summary.count === 1 ? 'expense' : 'expenses'}</span>
        <span>Debit {formatInr(summary.debitTotal)}</span>
        <span>Credit {formatInr(summary.creditTotal)}</span>
      </div>
      {summary.byTag.length > 0 && (
        <ul className="excluded-tag-totals">
          {summary.byTag.map((item) => (
            <li key={item.tag}>
              {item.tag}: {item.count} · debit {formatInr(item.debit)}
              {item.credit > 0 ? ` · credit ${formatInr(item.credit)}` : ''}
            </li>
          ))}
        </ul>
      )}

      {isDesktop ? (
        <Table<ExcludedRow>
          rowKey="id"
          dataSource={rows}
          pagination={false}
          columns={columns}
          onRow={(row) => ({'data-testid': `excluded-row-${row.id}`} as React.HTMLAttributes<HTMLElement>)}
        />
      ) : (
        <div className="excluded-phone-list">
          {rows.map((row) => {
            const open = openIds.has(row.id);
            return (
              <button
                key={row.id}
                type="button"
                className="excluded-phone-card"
                data-testid={`excluded-row-${row.id}`}
                aria-expanded={open}
                onClick={() => toggle(row.id)}
              >
                <div className="excluded-phone-card-header">
                  <span className="excluded-phone-vendor">{row.vendor}</span>
                  <span className="excluded-phone-amount">
                    {row.costType === 'credit' ? '+' : '−'}{formatInr(row.cost)}
                    <YourShare expense={row}/>
                  </span>
                </div>
                {open && (
                  <div className="excluded-phone-card-body">
                    <span>{getDateMonth(row.date)}</span>
                    <span>{row.tag}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
};

export default ExcludedExpenses;
