/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Chip, Container, IconButton} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import FilterListIcon from '@mui/icons-material/FilterList';
import {Button, Card, Col, Row, Select, Statistic, Table} from 'antd';
import {DownloadOutlined} from '@ant-design/icons';
import {ExpenseAPI} from '../../api/ExpenseAPI';
import {sortByKey} from '../../utility/utility';
import {exportAsCSV, exportAsXLSX} from './exportReport';
import {LineGraph, PieGraph} from './Graph';
import Loading from '../../components/Loading';
import {GroupByOption} from '../dataValidations';
import '../home/Home.scss';
import './Insights.scss';
import {useSelector} from 'react-redux';
import {Expense} from '../../Types';
import {displayTag, groupKey, primaryTag} from '../../domain/tags';
import {
  applyInsightsFilter,
  cloneInsightsFilter,
  DEFAULT_INSIGHTS_FILTER,
  InsightsFilter,
  resolveDateRanges,
  summarizeFilter,
} from '../../domain/insightsFilter';
import {selectExpense} from '../../store/expenseActions';
import {useIsDesktop} from '../../hooks/useIsDesktop';
import {desktop, phone} from '../../styles/designTokens';
import {
  dailyFigure,
  dailyTrend,
  distributionSlices,
  expensesForFilter,
  formatInr,
  paymentSourceBreakdown,
  monthlyFigure,
  periodChange,
  sumCost,
  topVendors,
} from './insightsMath';
import type {VendorRow} from './insightsMath';
import {vendorTableBodyHeight, vendorTableColumns} from './vendorTable';
import {splitForStats} from '../../domain/exclusion';
import {filterExpensesByPaymentSource} from '../dataValidations';
import {formatPaidFrom, visiblePaymentSources} from '../../domain/paymentSource';
import ExcludedExpenses from './ExcludedExpenses';
import InsightsFilterPopup from './InsightsFilterPopup';

const Insights: React.FC = () => {
  const isDesktop = useIsDesktop();
  const {tagList, legacyTagList, excludedTags, paymentSources} = useSelector(selectExpense);
  const [selectedPaymentKeys, setSelectedPaymentKeys] = useState<string[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [applied, setApplied] = useState<InsightsFilter>(DEFAULT_INSIGHTS_FILTER);
  const [draft, setDraft] = useState<InsightsFilter>(DEFAULT_INSIGHTS_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterButtonRef = useRef<HTMLElement | null>(null);
  const [showSelectionPanel, setShowSelectionPanel] = useState(false);
  const selectionPanelRef = useRef<HTMLDivElement>(null);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [availableItems, setAvailableItems] = useState<string[]>([]);
  const nowMs = useMemo(() => Date.now(), []);

  useEffect(() => {
    const fetchExpenses = async () => {
      try {
        setLoading(true);
        const expenseResult = await ExpenseAPI.getExpenseList();
        setExpenses(sortByKey(expenseResult, 'date'));
      } catch (error) {
        console.error('Error fetching expenses:', error);
      } finally {
        setLoading(false);
      }
    };

    void fetchExpenses();
  }, []);

  const ranges = useMemo(() => resolveDateRanges(applied, nowMs), [applied, nowMs]);
  const filtered = useMemo(
    () => expensesForFilter(expenses, applied, nowMs),
    [expenses, applied, nowMs],
  );
  const {included: includedAll, excluded} = useMemo(
    () => splitForStats(filtered, excludedTags),
    [filtered, excludedTags],
  );
  const included = useMemo(
    () => filterExpensesByPaymentSource(includedAll, selectedPaymentKeys),
    [includedAll, selectedPaymentKeys],
  );
  const includedAllDates = useMemo(
    () => splitForStats(expenses, excludedTags).included,
    [expenses, excludedTags],
  );
  const spending = sumCost(included);
  const daily = dailyFigure(included, applied, applied.statistic);
  const monthly = monthlyFigure(included, applied, applied.statistic);
  const change = periodChange(includedAllDates, applied);
  const trend = dailyTrend(included, ranges);
  const slices = distributionSlices(included, applied.groupBy, {tagList, legacyTagList});
  const chartSlices = !isDesktop && selectedItems.length > 0
    ? slices.filter((slice) => selectedItems.includes(slice.name))
    : slices;
  const vendors = topVendors(included);
  const paidFromRows = paymentSourceBreakdown(included, paymentSources);
  const paidFromOptions = [
    {value: 'unknown', label: 'Unknown'},
    ...visiblePaymentSources(paymentSources).map((item) => ({
      value: `${item.bank}|${item.kind}|${item.last4}`,
      label: formatPaidFrom(item, paymentSources) || item.last4,
    })),
  ];
  const vendorBodyHeight = vendorTableBodyHeight(isDesktop);
  const vendorColumns = vendorTableColumns(isDesktop);
  const figureWord = applied.statistic === 'average' ? 'average' : 'median';
  const summaryLabel = summarizeFilter(applied);

  const getCostRange = useCallback((cost: number): string => {
    if (cost <= 100) return '₹0-₹100';
    if (cost <= 500) return '₹100-₹500';
    if (cost <= 1000) return '₹500-₹1000';
    return '₹1000+';
  }, []);

  const getAvailableItems = useCallback((rows: Expense[], groupBy: GroupByOption): string[] => {
    if (groupBy === 'days') return [];

    const getGroupMeta = (expense: Expense): {key: string; label: string} => {
      if (groupBy === 'vendor') {
        return {key: (expense.vendor || '').toLowerCase(), label: expense.vendor};
      }
      if (groupBy === 'tags') {
        const primary = primaryTag(expense);
        return {
          key: groupKey(primary) || 'untagged',
          label: primary
            ? (displayTag(primary, tagList, legacyTagList) || primary)
            : 'Untagged',
        };
      }
      if (groupBy === 'cost') {
        const label = getCostRange(expense.cost);
        return {key: label, label};
      }
      return {key: '', label: ''};
    };

    const groupMetrics = new Map<string, {label: string; amount: number}>();
    rows.forEach((expense) => {
      const meta = getGroupMeta(expense);
      if (meta.key) {
        const current = groupMetrics.get(meta.key);
        groupMetrics.set(meta.key, {
          label: current?.label || meta.label,
          amount: (current?.amount || 0) + Number(expense.cost),
        });
      }
    });

    let uniqueGroups = Array.from(groupMetrics.values())
      .sort((a, b) => b.amount - a.amount)
      .map((item) => item.label);
    if (groupBy === 'tags') {
      uniqueGroups = uniqueGroups.filter((group) => group !== 'Untagged');
    }
    return uniqueGroups;
  }, [getCostRange, tagList, legacyTagList]);

  useEffect(() => {
    if (applied.groupBy === 'days') {
      setAvailableItems([]);
      setSelectedItems([]);
      return;
    }
    const items = getAvailableItems(included, applied.groupBy);
    setAvailableItems(items);
    if (selectedItems.length === 0 && items.length > 0) {
      setSelectedItems(items.slice(0, 5));
    }
  }, [applied.groupBy, expenses, getAvailableItems, selectedItems.length, included]);

  const openFilter = (event: React.MouseEvent<HTMLElement>) => {
    filterButtonRef.current = event.currentTarget;
    setDraft(cloneInsightsFilter(applied));
    setFilterOpen(true);
    if (showSelectionPanel) setShowSelectionPanel(false);
  };

  const closeFilter = () => {
    setFilterOpen(false);
    filterButtonRef.current?.focus();
  };

  const applyFilter = () => {
    setApplied(applyInsightsFilter(draft));
    closeFilter();
  };

  const toggleSelectionPanel = () => {
    setShowSelectionPanel(!showSelectionPanel);
    if (filterOpen) setFilterOpen(false);
  };

  if (isLoading) {
    return <Loading/>;
  }

  const percentValue = change.percent === null ? '—' : `${Math.round(change.percent)} %`;
  const filterTrigger = (
    <Chip
      icon={<FilterListIcon/>}
      label={summaryLabel}
      clickable
      color="primary"
      onClick={openFilter}
      aria-haspopup="dialog"
      aria-expanded={filterOpen}
      data-testid="insights-filter-trigger"
    />
  );

  return (
    <Container
      maxWidth={isDesktop ? false : 'sm'}
      className={`statistics-container insights-page${isDesktop ? ' insights-page--desktop' : ' insights-page--phone'}`}
    >
      <h1 className="insights-title">Insights</h1>

      {isDesktop && (
        <div className="insights-filters">
          {filterTrigger}
          <Select
            data-testid="insights-paid-from"
            aria-label="Paid from"
            mode="multiple"
            allowClear
            placeholder="Paid from"
            value={selectedPaymentKeys}
            onChange={(value) => setSelectedPaymentKeys(value as string[])}
            options={paidFromOptions}
          />
        </div>
      )}

      <Row gutter={isDesktop ? desktop.space.lg : [phone.space.lg, phone.space.lg]}>
        <Col span={isDesktop ? 6 : 24}>
          <Card className="insights-stat-card" data-testid="insights-spending">
            <Statistic title={isDesktop ? 'Spending' : 'Total spending'} value={formatInr(spending)}/>
          </Card>
        </Col>
        <Col span={isDesktop ? 6 : 12}>
          <Card className="insights-stat-card">
            <Statistic title={`Daily ${figureWord}`} value={formatInr(daily)}/>
          </Card>
        </Col>
        <Col span={isDesktop ? 6 : 12}>
          <Card className="insights-stat-card">
            <Statistic title={`Monthly ${figureWord}`} value={formatInr(monthly)}/>
          </Card>
        </Col>
        <Col span={isDesktop ? 6 : 24}>
          <Card className="insights-stat-card">
            <Statistic
              title={change.label}
              value={percentValue}
              valueStyle={{color: change.percent !== null && change.percent < 0 ? 'var(--stat-negative)' : undefined}}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={isDesktop ? desktop.space.lg : [phone.space.lg, phone.space.lg]} className="insights-section">
        <Col span={isDesktop ? 14 : 24}>
          <LineGraph data={trend}/>
        </Col>
        <Col span={isDesktop ? 10 : 24}>
          <PieGraph
            data={chartSlices}
            onSelectionToggle={isDesktop ? undefined : toggleSelectionPanel}
          />
        </Col>
      </Row>

      <Card title="By payment source" className="insights-section" data-testid="insights-paid-from-card">
        <Table
          rowKey="key"
          dataSource={paidFromRows}
          pagination={false}
          columns={[
            {title: 'Source', dataIndex: 'label'},
            {title: 'Count', dataIndex: 'count', width: isDesktop ? 80 : 64},
            {title: 'Spent', dataIndex: 'spent', render: (value: number) => formatInr(value)},
          ]}
        />
      </Card>

      <Card
        title="Top vendors"
        className="insights-section insights-vendors"
        style={{'--vendor-body-height': `${vendorBodyHeight}px`} as React.CSSProperties}
      >
        <Table<VendorRow>
          rowKey="vendor"
          dataSource={vendors}
          pagination={false}
          tableLayout={isDesktop ? 'auto' : 'fixed'}
          scroll={{y: vendorBodyHeight}}
          columns={vendorColumns}
        />
      </Card>

      <div className="insights-export">
        <Button icon={<DownloadOutlined/>} onClick={() => exportAsXLSX(included, summaryLabel)}>
          Export XLSX
        </Button>
        <Button icon={<DownloadOutlined/>} onClick={() => exportAsCSV(included, summaryLabel)}>
          Export CSV
        </Button>
      </div>

      <ExcludedExpenses expenses={excluded} excludedTags={excludedTags} isDesktop={isDesktop}/>

      <InsightsFilterPopup
        open={filterOpen}
        anchorEl={filterButtonRef.current}
        isDesktop={isDesktop}
        draft={draft}
        expenses={expenses}
        nowMs={nowMs}
        onDraftChange={setDraft}
        onApply={applyFilter}
        onCancel={closeFilter}
      />

      {!isDesktop && (
        <>
          <div className="buttons-container">
            <div className="filter-button">
              {filterTrigger}
            </div>
            <div className="insights-phone-paid-from" data-testid="insights-paid-from">
              {paidFromOptions.map((option) => {
                const selected = selectedPaymentKeys.includes(option.value);
                return (
                  <Chip
                    key={option.value}
                    label={option.label}
                    size="small"
                    color="primary"
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => {
                      setSelectedPaymentKeys(selected
                        ? selectedPaymentKeys.filter((key) => key !== option.value)
                        : [...selectedPaymentKeys, option.value]);
                    }}
                    className="filter-chip"
                  />
                );
              })}
            </div>
          </div>
          <SelectionPanel
            show={showSelectionPanel}
            onClose={() => setShowSelectionPanel(false)}
            selectedItems={selectedItems}
            onItemsChange={setSelectedItems}
            availableItems={availableItems}
            unlistedItems={new Set(
              slices.filter((slice) => slice.unlisted).map((slice) => slice.name),
            )}
            panelRef={selectionPanelRef}
          />
        </>
      )}
    </Container>
  );
};

export default Insights;

export const SelectionPanel: React.FC<{
  show: boolean;
  onClose: () => void;
  selectedItems: string[];
  onItemsChange: (items: string[]) => void;
  availableItems: string[];
  unlistedItems: Set<string>;
  panelRef: React.RefObject<HTMLDivElement>;
}> = ({show, onClose, selectedItems, onItemsChange, availableItems, unlistedItems, panelRef}) => {
  if (!show) return null;

  const handleItemToggle = (item: string) => {
    if (selectedItems.includes(item)) {
      onItemsChange(selectedItems.filter(i => i !== item));
    } else {
      onItemsChange([...selectedItems, item]);
    }
  };

  return (
    <div className="selection-panel" ref={panelRef}>
      <div className="panel-header">
        <span className="panel-title">Select Items</span>
        <IconButton size="small" className="close-button" onClick={onClose}>
          <CloseIcon/>
        </IconButton>
      </div>
      <div className="selection-options">
        {availableItems.map(item => {
          const unlisted = unlistedItems.has(item);
          const selected = selectedItems.includes(item);
          return (
            <Chip
              key={item}
              label={unlisted ? `${item} · not in list` : item}
              color={selected ? 'primary' : 'default'}
              variant={selected ? 'filled' : 'outlined'}
              onClick={() => handleItemToggle(item)}
              className={unlisted ? 'selection-chip selection-chip--unlisted' : 'selection-chip'}
              title={unlisted ? `${item} (not in tag list)` : undefined}
              aria-label={unlisted ? `${item} (not in tag list)` : item}
              aria-pressed={selected}
              data-testid={`insights-chip-${item}`}
            />
          );
        })}
      </div>
    </div>
  );
};
