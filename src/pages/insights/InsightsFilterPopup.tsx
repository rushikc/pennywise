/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import React, {useEffect, useMemo, useState} from 'react';
import {Button, Chip, Drawer, Popover} from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import {
  calculationOptions,
  filterOptions,
  groupByOptions,
} from '../dataValidations';
import {
  clearMonths,
  groupBySubtitle,
  InsightsFilter,
  isFutureMonth,
  istParts,
  MONTH_SHORT,
  monthKeyId,
  monthsSubtitle,
  monthsWithExpenses,
  periodSubtitle,
  resetInsightsFilterDraft,
  sameMonth,
  selectPeriod,
  statisticSubtitle,
  toggleMonth,
  yearsForMonthPicker,
} from '../../domain/insightsFilter';

type FilterTab = 'period' | 'groupBy' | 'statistic' | 'months';

const TABS: {id: FilterTab; label: string}[] = [
  {id: 'period', label: 'Period'},
  {id: 'groupBy', label: 'Group by'},
  {id: 'statistic', label: 'Statistic'},
  {id: 'months', label: 'Months'},
];

type Props = {
  open: boolean;
  anchorEl: HTMLElement | null;
  isDesktop: boolean;
  draft: InsightsFilter;
  expenses: {date: number}[];
  nowMs: number;
  onDraftChange: (next: InsightsFilter) => void;
  onApply: () => void;
  onCancel: () => void;
};

const tabSubtitle = (tab: FilterTab, draft: InsightsFilter): string => {
  if (tab === 'period') return periodSubtitle(draft);
  if (tab === 'groupBy') return groupBySubtitle(draft);
  if (tab === 'statistic') return statisticSubtitle(draft);
  return monthsSubtitle(draft);
};

const InsightsFilterPopup: React.FC<Props> = ({
  open,
  anchorEl,
  isDesktop,
  draft,
  expenses,
  nowMs,
  onDraftChange,
  onApply,
  onCancel,
}) => {
  const [tab, setTab] = useState<FilterTab>('period');
  const [pickingYear, setPickingYear] = useState(false);
  const [viewYear, setViewYear] = useState(() => istParts(nowMs).year);
  const years = useMemo(() => yearsForMonthPicker(expenses, nowMs), [expenses, nowMs]);
  const spentMonths = useMemo(() => monthsWithExpenses(expenses), [expenses]);

  useEffect(() => {
    if (open) {
      setTab('period');
      setPickingYear(false);
      setViewYear(istParts(nowMs).year);
    }
  }, [open, nowMs]);

  const onTabKeyDown = (event: React.KeyboardEvent) => {
    const index = TABS.findIndex((item) => item.id === tab);
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      setTab(TABS[(index + 1) % TABS.length].id);
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setTab(TABS[(index - 1 + TABS.length) % TABS.length].id);
    }
  };

  const body = (
    <div
      className={`insights-filter-popup${isDesktop ? ' insights-filter-popup--desktop' : ' insights-filter-popup--phone'}`}
      data-testid="insights-filter-popup"
    >
      <div className="insights-filter-body">
        <div
          className="insights-filter-tabs"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Filter categories"
          onKeyDown={onTabKeyDown}
        >
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`insights-filter-tab-${item.id}`}
              aria-selected={tab === item.id}
              aria-controls={`insights-filter-panel-${item.id}`}
              tabIndex={tab === item.id ? 0 : -1}
              className={`insights-filter-tab${tab === item.id ? ' insights-filter-tab--active' : ''}`}
              onClick={() => {
                setTab(item.id);
                setPickingYear(false);
              }}
            >
              <span className="insights-filter-tab-label">{item.label}</span>
              <span className="insights-filter-tab-value">{tabSubtitle(item.id, draft)}</span>
            </button>
          ))}
        </div>

        <div
          className="insights-filter-panel"
          role="tabpanel"
          id={`insights-filter-panel-${tab}`}
          aria-labelledby={`insights-filter-tab-${tab}`}
        >
          {tab === 'period' && (
            <div className="insights-filter-options">
              {filterOptions.map((option) => (
                <Chip
                  key={option.id}
                  label={option.label}
                  color="primary"
                  variant={draft.dateMode === 'period' && draft.period === option.id ? 'filled' : 'outlined'}
                  onClick={() => onDraftChange(selectPeriod(draft, option.id))}
                  className="filter-chip"
                />
              ))}
            </div>
          )}

          {tab === 'groupBy' && (
            <div className="insights-filter-options">
              {groupByOptions.map((option) => (
                <Chip
                  key={option.id}
                  label={option.label}
                  color="primary"
                  variant={draft.groupBy === option.id ? 'filled' : 'outlined'}
                  onClick={() => onDraftChange({...draft, groupBy: option.id})}
                  className="filter-chip"
                />
              ))}
            </div>
          )}

          {tab === 'statistic' && (
            <div className="insights-filter-options">
              {calculationOptions.map((option) => (
                <Chip
                  key={option.id}
                  label={option.label}
                  color="primary"
                  variant={draft.statistic === option.id ? 'filled' : 'outlined'}
                  onClick={() => onDraftChange({...draft, statistic: option.id})}
                  className="filter-chip"
                />
              ))}
            </div>
          )}

          {tab === 'months' && (
            <div className="insights-filter-months">
              {pickingYear ? (
                <div className="insights-filter-years" role="listbox" aria-label="Years">
                  {years.map((year) => (
                    <Chip
                      key={year}
                      label={String(year)}
                      color="primary"
                      variant={year === viewYear ? 'filled' : 'outlined'}
                      onClick={() => {
                        setViewYear(year);
                        setPickingYear(false);
                      }}
                      className="filter-chip"
                    />
                  ))}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="insights-filter-year-header"
                    aria-expanded={false}
                    onClick={() => setPickingYear(true)}
                  >
                    <span>{viewYear}</span>
                    <KeyboardArrowDownIcon fontSize="small"/>
                  </button>
                  <div className="insights-month-meta">
                    <span>{draft.months.length} selected</span>
                    <Button
                      size="small"
                      onClick={() => onDraftChange(clearMonths(draft))}
                      sx={{textTransform: 'none'}}
                    >
                      Clear months
                    </Button>
                  </div>
                  <div className={`insights-month-grid${isDesktop ? ' insights-month-grid--desktop' : ''}`}>
                    {MONTH_SHORT.map((label, index) => {
                      const key = {year: viewYear, month: index + 1};
                      const selected = draft.months.some((item) => sameMonth(item, key));
                      const future = isFutureMonth(key, nowMs);
                      const empty = !spentMonths.has(monthKeyId(key));
                      return (
                        <Chip
                          key={label}
                          label={label}
                          color="primary"
                          variant={selected ? 'filled' : 'outlined'}
                          disabled={future}
                          aria-pressed={selected}
                          onClick={() => onDraftChange(toggleMonth(draft, key))}
                          className={`filter-chip${empty && !selected ? ' insights-month-chip--empty' : ''}`}
                        />
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="insights-filter-footer">
        <Button onClick={() => onDraftChange(resetInsightsFilterDraft(nowMs))} sx={{textTransform: 'none'}}>
          Reset
        </Button>
        <div className="insights-filter-footer-actions">
          <Button onClick={onCancel} sx={{textTransform: 'none'}}>Cancel</Button>
          <Button variant="contained" onClick={onApply} sx={{textTransform: 'none'}}>Apply</Button>
        </div>
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={onCancel}
        anchorOrigin={{vertical: 'bottom', horizontal: 'left'}}
        transformOrigin={{vertical: 'top', horizontal: 'left'}}
        slotProps={{paper: {className: 'insights-filter-paper'}}}
      >
        {body}
      </Popover>
    );
  }

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onCancel}
      slotProps={{paper: {className: 'insights-filter-drawer'}}}
    >
      {body}
    </Drawer>
  );
};

export default InsightsFilterPopup;
