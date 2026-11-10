/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import React, {useEffect, useMemo, useState} from 'react';
import {
  Button,
  Chip,
  ClickAwayListener,
  Divider,
  Drawer,
  IconButton,
  Popover,
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import {
  calculationOptions,
  filterOptions,
  groupByOptions,
  GroupByOption,
  SortByOption,
} from '../../pages/dataValidations';
import {
  clearMonths,
  FilterTab,
  groupBySubtitle,
  HOME_SORT_OPTIONS,
  HomeFilter,
  InsightsFilter,
  isFutureMonth,
  istParts,
  MONTH_SHORT,
  monthKeyId,
  monthsWithExpenses,
  paidFromSubtitle,
  periodSubtitle,
  sameMonth,
  selectAllPaymentSources,
  selectHomeGroupBy,
  selectHomeSortBy,
  selectPeriod,
  sortBySubtitle,
  statisticSubtitle,
  toggleMonth,
  togglePaymentSource,
  yearsForMonthPicker,
} from '../../domain/listFilter';
import './FilterPopup.scss';

const TAB_LABEL: Record<FilterTab, string> = {
  period: 'Period',
  groupBy: 'Group by',
  statistic: 'Statistic',
  sort: 'Sort',
  paidFrom: 'Paid from',
};

type PaidFromOption = {
  value: string;
  label: string;
};

export type FilterPopupDraft = InsightsFilter | HomeFilter;

type Props<T extends FilterPopupDraft> = {
  open: boolean;
  anchorEl: HTMLElement | null;
  isDesktop: boolean;
  tabs: FilterTab[];
  testIdPrefix: string;
  draft: T;
  expenses: {date: number}[];
  nowMs: number;
  paidFromOptions: PaidFromOption[];
  onDraftChange: (next: T) => void;
  onReset: () => void;
  onApply: () => void;
  onCancel: () => void;
};

const isHomeDraft = (draft: FilterPopupDraft): draft is HomeFilter => {
  return 'sortBy' in draft;
};

const tabSubtitle = (tab: FilterTab, draft: FilterPopupDraft): string => {
  if (tab === 'period') return periodSubtitle(draft);
  if (tab === 'groupBy') return groupBySubtitle(draft);
  if (tab === 'statistic' && 'statistic' in draft) return statisticSubtitle(draft);
  if (tab === 'sort' && isHomeDraft(draft)) return sortBySubtitle(draft);
  return paidFromSubtitle(draft);
};

function FilterPopup<T extends FilterPopupDraft>({
  open,
  anchorEl,
  isDesktop,
  tabs,
  testIdPrefix,
  draft,
  expenses,
  nowMs,
  paidFromOptions,
  onDraftChange,
  onReset,
  onApply,
  onCancel,
}: Props<T>): React.ReactElement {
  const [tab, setTab] = useState<FilterTab>(tabs[0] || 'period');
  const [pickingYear, setPickingYear] = useState(false);
  const [viewYear, setViewYear] = useState(() => istParts(nowMs).year);
  const years = useMemo(() => yearsForMonthPicker(expenses, nowMs), [expenses, nowMs]);
  const spentMonths = useMemo(() => monthsWithExpenses(expenses), [expenses]);
  const currentYear = istParts(nowMs).year;

  useEffect(() => {
    if (open) {
      setTab(tabs[0] || 'period');
      setPickingYear(false);
      setViewYear(istParts(nowMs).year);
    }
  }, [open, nowMs, tabs]);

  useEffect(() => {
    if (!pickingYear) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setPickingYear(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [pickingYear]);

  const onTabKeyDown = (event: React.KeyboardEvent) => {
    const index = tabs.findIndex((item) => item === tab);
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      setTab(tabs[(index + 1) % tabs.length]);
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setTab(tabs[(index - 1 + tabs.length) % tabs.length]);
    }
  };

  const changeDraft = (next: FilterPopupDraft) => {
    onDraftChange(next as T);
  };

  const periodPanel = (
    <div className="insights-filter-period">
      <p className="insights-filter-section-label">Quick range</p>
      <div className="insights-filter-options">
        {filterOptions.map((option) => (
          <Chip
            key={option.id}
            label={option.label}
            color="primary"
            variant={draft.dateMode === 'period' && draft.period === option.id ? 'filled' : 'outlined'}
            onClick={() => changeDraft(selectPeriod(draft, option.id))}
            className="filter-chip"
          />
        ))}
      </div>
      <Divider className="insights-filter-divider"/>
      <p className="insights-filter-section-label">Specific months</p>
      <div className="insights-filter-months">
        <div className="insights-filter-year-row">
          <IconButton
            size="small"
            aria-label="Previous year"
            onClick={() => {
              setPickingYear(false);
              setViewYear((year) => year - 1);
            }}
          >
            <ChevronLeftIcon/>
          </IconButton>
          <ClickAwayListener onClickAway={() => setPickingYear(false)}>
            <div className="insights-filter-year-picker">
              <button
                type="button"
                className="insights-filter-year-header"
                aria-expanded={pickingYear}
                aria-haspopup="listbox"
                onClick={() => setPickingYear((openYear) => !openYear)}
              >
                <span>{viewYear}</span>
                <KeyboardArrowDownIcon fontSize="small"/>
              </button>
              {pickingYear && (
                <div className="insights-year-overlay" role="listbox" aria-label="Years">
                  {years.map((year) => (
                    <button
                      key={year}
                      type="button"
                      role="option"
                      aria-selected={year === viewYear}
                      className={`insights-year-option${year === viewYear ? ' insights-year-option--active' : ''}`}
                      onClick={() => {
                        setViewYear(year);
                        setPickingYear(false);
                      }}
                    >
                      {year}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </ClickAwayListener>
          <IconButton
            size="small"
            aria-label="Next year"
            disabled={viewYear >= currentYear}
            onClick={() => {
              setPickingYear(false);
              setViewYear((year) => Math.min(currentYear, year + 1));
            }}
          >
            <ChevronRightIcon/>
          </IconButton>
        </div>
        {draft.dateMode === 'months' && draft.months.length > 0 && (
          <div className="insights-month-meta">
            <span>{draft.months.length} months selected</span>
            <Button
              size="small"
              onClick={() => changeDraft(clearMonths(draft))}
              sx={{textTransform: 'none'}}
            >
              Clear
            </Button>
          </div>
        )}
        <div className={`insights-month-grid${isDesktop ? ' insights-month-grid--desktop' : ''}`}>
          {MONTH_SHORT.map((label, index) => {
            const key = {year: viewYear, month: index + 1};
            const selected = draft.dateMode === 'months' && draft.months.some((item) => sameMonth(item, key));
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
                onClick={() => changeDraft(toggleMonth(draft, key))}
                className={`filter-chip${empty && !selected ? ' insights-month-chip--empty' : ''}`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );

  const body = (
    <div
      className={`insights-filter-popup${isDesktop ? ' insights-filter-popup--desktop' : ' insights-filter-popup--phone'}`}
      data-testid={`${testIdPrefix}-filter-popup`}
    >
      {!isDesktop && (
        <>
          <div className="insights-filter-handle" aria-hidden="true"/>
          <div className="insights-filter-sheet-header">
            <h2 className="insights-filter-sheet-title">Filters</h2>
            <IconButton aria-label="Close filters" onClick={onCancel} size="small">
              <CloseIcon/>
            </IconButton>
          </div>
        </>
      )}
      <div className="insights-filter-body">
        <div
          className="insights-filter-tabs"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Filter categories"
          onKeyDown={onTabKeyDown}
        >
          {tabs.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              id={`${testIdPrefix}-filter-tab-${item}`}
              aria-selected={tab === item}
              aria-controls={`${testIdPrefix}-filter-panel-${item}`}
              tabIndex={tab === item ? 0 : -1}
              className={`insights-filter-tab${tab === item ? ' insights-filter-tab--active' : ''}`}
              onClick={() => {
                setTab(item);
                setPickingYear(false);
              }}
            >
              <span className="insights-filter-tab-label">{TAB_LABEL[item]}</span>
              <span className="insights-filter-tab-value">{tabSubtitle(item, draft)}</span>
            </button>
          ))}
        </div>

        <div
          className="insights-filter-panel"
          role="tabpanel"
          id={`${testIdPrefix}-filter-panel-${tab}`}
          aria-labelledby={`${testIdPrefix}-filter-tab-${tab}`}
        >
          {tab === 'period' && periodPanel}

          {tab === 'groupBy' && (
            <div className="insights-filter-options">
              {groupByOptions.map((option) => (
                <Chip
                  key={option.id}
                  label={option.label}
                  color="primary"
                  variant={draft.groupBy === option.id ? 'filled' : 'outlined'}
                  onClick={() => {
                    if (isHomeDraft(draft)) {
                      changeDraft(selectHomeGroupBy(draft, option.id as GroupByOption));
                      return;
                    }
                    changeDraft({...draft, groupBy: option.id});
                  }}
                  className="filter-chip"
                />
              ))}
            </div>
          )}

          {tab === 'statistic' && 'statistic' in draft && (
            <div className="insights-filter-options">
              {calculationOptions.map((option) => (
                <Chip
                  key={option.id}
                  label={option.label}
                  color="primary"
                  variant={draft.statistic === option.id ? 'filled' : 'outlined'}
                  onClick={() => changeDraft({...draft, statistic: option.id})}
                  className="filter-chip"
                />
              ))}
            </div>
          )}

          {tab === 'sort' && isHomeDraft(draft) && (
            <div className="insights-filter-options">
              {HOME_SORT_OPTIONS.map((option) => {
                const value: SortByOption = option.id === 'default' ? null : option.id;
                const selected = draft.sortBy === value;
                return (
                  <Chip
                    key={option.id}
                    label={option.label}
                    color="primary"
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => changeDraft(selectHomeSortBy(draft, value))}
                    className="filter-chip"
                  />
                );
              })}
            </div>
          )}

          {tab === 'paidFrom' && (
            <div className="insights-paid-from-list" data-testid={`${testIdPrefix}-paid-from`}>
              <button
                type="button"
                className={`insights-paid-from-row${draft.paymentSourceKeys.length === 0 ? ' insights-paid-from-row--active' : ''}`}
                aria-pressed={draft.paymentSourceKeys.length === 0}
                onClick={() => changeDraft(selectAllPaymentSources(draft))}
              >
                All sources
              </button>
              {paidFromOptions.map((option) => {
                const selected = draft.paymentSourceKeys.includes(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={`insights-paid-from-row${selected ? ' insights-paid-from-row--active' : ''}`}
                    aria-pressed={selected}
                    onClick={() => changeDraft(togglePaymentSource(draft, option.value))}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="insights-filter-footer">
        <Button onClick={onReset} sx={{textTransform: 'none'}}>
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
        slotProps={{
          paper: {
            className: 'insights-filter-paper',
            sx: {mt: 'var(--space-sm)'},
          },
        }}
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
}

export default FilterPopup;
