/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import FilterListIcon from '@mui/icons-material/FilterList';
import SearchIcon from '@mui/icons-material/Search';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import MergeIcon from '@mui/icons-material/Merge';
import AddIcon from '@mui/icons-material/Add';
import {Avatar, Chip, Fab, IconButton, InputAdornment, TextField, Zoom} from '@mui/material';
import {Button, ConfigProvider, Input} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import Fade from '@mui/material/Fade';
import CircularProgress from '@mui/material/CircularProgress';
import React, {FC, ReactElement, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useSelector} from 'react-redux';
import {Col, Row} from 'reactstrap';
import {brand, desktop, phone} from '../../styles/designTokens';
import {Expense} from '../../Types';
import Loading from '../../components/Loading';
import {
  deleteExpense,
  mergeSaveExpense,
  selectExpense,
  setExpenseList,
  setTagExpense
} from '../../store/expenseActions';
import {formatVendorName, getDateMonth, sortByKey} from '../../utility/utility';
import {
  compareExpenseGroups,
  filterExpensesByPaymentSource,
  GroupedExpenses,
  groupExpenses,
  searchExpenses,
} from '../dataValidations';
import './Home.scss';
import {bulkDelete, bulkDeleteFailureMessage} from './bulkDelete';
import {createTimedAlert} from '../../store/alertActions';
import MergeExpenses from './home-views/MergeExpenses';
import YourShare from '../../components/YourShare';
import {ExpenseListTags} from './home-views/ExpenseListTags';
import AddExpense from './home-views/AddExpense';
import PhoneStatsHeader from './home-views/PhoneStatsHeader';
import {ExpenseAPI} from '../../api/ExpenseAPI';
import {CreditCard} from '@mui/icons-material';
import Container from '@mui/material/Container';
import {useIsDesktop} from '../../hooks/useIsDesktop';
import {useLongPress} from '../../hooks/useLongPress';
import {formatPaidFrom, visiblePaymentSources} from '../../domain/paymentSource';
import FilterPopup from '../../components/filters/FilterPopup';
import {
  applyHomeFilter,
  calendarDayCount,
  cloneHomeFilter,
  filterExpensesByRanges,
  HOME_FILTER_STORAGE_KEY,
  HomeFilter,
  normalizeHomeFilter,
  periodSubtitle,
  readStoredFilter,
  resetHomeFilterDraft,
  resolveDateRanges,
  summarizeHomeFilter,
  writeStoredFilter,
} from '../../domain/listFilter';

// Add interface to extend Window type
declare global {
  // noinspection JSUnusedGlobalSymbols
  interface Window {
    scrollTimeout: ReturnType<typeof setTimeout> | undefined;
  }
}

const Home: FC<Record<string, never>> = (): ReactElement => {
  const isDesktop = useIsDesktop();
  const {expenseList, isAppLoading, tagList, legacyTagList, excludedTags, paymentSources} = useSelector(selectExpense);
  const [applied, setApplied] = useState<HomeFilter>(
    () => readStoredFilter(HOME_FILTER_STORAGE_KEY, normalizeHomeFilter),
  );
  const [draft, setDraft] = useState<HomeFilter>(
    () => readStoredFilter(HOME_FILTER_STORAGE_KEY, normalizeHomeFilter),
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const filterButtonRef = useRef<HTMLElement | null>(null);
  const [filteredExpenses, setFilteredExpenses] = useState<Expense[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [isRegrouping, setIsRegrouping] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilteredExpenses, setDateFilteredExpenses] = useState<Expense[]>([]);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [groupedExpenses, setGroupedExpenses] = useState<GroupedExpenses>({});
  const [collapsedGroups, setCollapsedGroups] = useState<{ [groupKey: string]: boolean }>({});
  const selectedGroupBy = applied.groupBy;
  const selectedSortBy = applied.sortBy;
  const [allCollapsed, setAllCollapsed] = useState(false);
  const [selectedExpenses, setSelectedExpenses] = useState<Expense[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [showAddExpenseDialog, setShowAddExpenseDialog] = useState(false);

  const onSetExpense = (expense: Expense) => setTagExpense(expense);
  const nowMs = useMemo(() => Date.now(), []);
  const paidFromOptions = [
    {value: 'unknown', label: 'Unknown'},
    ...visiblePaymentSources(paymentSources).map((item) => ({
      value: `${item.kind}|${item.last4}`,
      label: formatPaidFrom(item, paymentSources) || item.last4,
    })),
  ];

  useEffect(() => {
    setLoading(isAppLoading);
  }, [isAppLoading]);

  const reloadExpenseList = () => {
    setLoading(true);
    ExpenseAPI.getExpenseList()
      .then(expenses => {
        const sortedExpenses = sortByKey(expenses, 'date');
        setExpenseList(sortedExpenses);
        setTimeout(() => setLoading(false), 300);
      })
      .catch(error => {
        console.error('Error reloading expenses:', error);
        setLoading(false);
      });
  };

  const openFilter = (event: React.MouseEvent<HTMLElement>) => {
    if (selectionMode) return;
    filterButtonRef.current = event.currentTarget;
    setDraft(cloneHomeFilter(applied));
    setFilterOpen(true);
  };

  const closeFilter = () => {
    setFilterOpen(false);
    filterButtonRef.current?.focus();
  };

  const applyFilter = () => {
    const next = applyHomeFilter(draft);
    setIsRegrouping(true);
    setApplied(next);
    writeStoredFilter(HOME_FILTER_STORAGE_KEY, next);
    closeFilter();
  };

  const openSearch = () => {
    setFilterOpen(false);
    setShowSearch(true);
  };

  const finalizeSearch = () => setShowSearch(false);

  const clearSearch = () => {
    setSearchTerm('');
    setShowSearch(false);
  };

  // Toggle expense selection
  const toggleExpenseSelection = (expense: Expense, event: React.MouseEvent) => {
    event.stopPropagation(); // Prevent opening the expense details

    if (!selectionMode) {
      // Enter selection mode and select this expense
      setSelectionMode(true);
      setSelectedExpenses([expense]);
      // Hide any open panels
      setFilterOpen(false);
      setShowSearch(false);
    } else {
      // Already in selection mode
      const isSelected = selectedExpenses.some(e => e.id === expense.id);

      if (isSelected) {
        // Deselect this expense
        const newSelected = selectedExpenses.filter(e => e.id !== expense.id);
        setSelectedExpenses(newSelected);

        // If no expenses remain selected, exit selection mode
        if (newSelected.length === 0) {
          setSelectionMode(false);
        }
      } else {
        // Add this expense to selection
        setSelectedExpenses([...selectedExpenses, expense]);
      }
    }
  };

  // Cancel selection mode
  const cancelSelection = useCallback(() => {
    setSelectedExpenses([]);
    setSelectionMode(false);
  }, []);

  // Handle delete selected expenses
  const handleDeleteSelected = async () => {
    if (selectedExpenses.length === 0) return;

    setLoading(true); // Show loading state while deleting

    try {
      const {deleted, failed} = await bulkDelete(selectedExpenses, (expense) =>
        ExpenseAPI.updateExpense(expense.id, {operation: 'delete'}));
      deleted.forEach((expense) => deleteExpense(expense));
      if (failed.length > 0) {
        createTimedAlert({
          type: 'error',
          message: bulkDeleteFailureMessage(failed.length, selectedExpenses.length),
        });
      }
    } catch (error) {
      console.error('Error deleting expenses:', error);
    } finally {
      // setLoading(false);
      cancelSelection();
      setTimeout(reloadExpenseList, 500);
    }
  };

  // Handle merge selected expenses
  const handleMergeSelected = () => {
    if (selectedExpenses.length < 2) return;
    setShowMergeDialog(true); // Show the merge dialog
  };

  // Handle merge completion
  const handleMergeComplete = (mergedExpense: Expense) => {
    // Close the merge dialog
    setShowMergeDialog(false);

    // Update the Redux store directly - more efficient than API call
    mergeSaveExpense(selectedExpenses, mergedExpense);

    // Exit selection mode
    cancelSelection();

    // setTimeout(reloadExpenseList, 500);
  };

  // Scroll to top function
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  // Handle scroll events to show/hide scroll-to-top button on phone only
  useEffect(() => {
    if (isDesktop) {
      setShowScrollTop(false);
      return;
    }

    const handleScroll = () => {
      // Show button when user scrolls down 300px
      setShowScrollTop(window.scrollY > 300);

      // Add scrolling class to body during scroll
      document.body.classList.add('scrolling');

      // Clear previous timeout if it exists
      if (window.scrollTimeout) {
        clearTimeout(window.scrollTimeout);
      }

      // Set timeout to remove scrolling class after scrolling stops
      window.scrollTimeout = setTimeout(() => {
        document.body.classList.remove('scrolling');
      }, 300); // Remove class after 300ms of scroll inactivity
    };

    // Add scroll event listener
    window.addEventListener('scroll', handleScroll);

    // Cleanup function to remove event listener
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (window.scrollTimeout) {
        clearTimeout(window.scrollTimeout);
      }
    };
  }, [isDesktop]);

  useEffect(() => {
    if (expenseList.length === 0) {
      setDateFilteredExpenses([]);
      return;
    }
    const ranges = resolveDateRanges(applied, nowMs);
    const filtered = filterExpensesByRanges(expenseList, ranges);
    setDateFilteredExpenses(sortByKey(filtered, 'date'));
  }, [expenseList, applied, nowMs]);

  useEffect(() => {
    const searchResults = searchExpenses(dateFilteredExpenses, searchTerm);
    setFilteredExpenses(filterExpensesByPaymentSource(searchResults, applied.paymentSourceKeys));
  }, [dateFilteredExpenses, searchTerm, applied.paymentSourceKeys]);

  // Group expenses based on selected grouping option
  useEffect(() => {
    if (filteredExpenses.length === 0) {
      setGroupedExpenses({});
      setIsRegrouping(false); // Reset regrouping state
      return;
    }

    const grouped = groupExpenses(filteredExpenses, selectedGroupBy, {tagList, legacyTagList}, excludedTags);

    // console.log('Grouped Expenses:', grouped);
    // Initialize collapsed state for new groups
    Object.keys(grouped).forEach(groupKey => {
      setCollapsedGroups(prev => ({
        ...prev,
        [groupKey]: selectedGroupBy !== 'days'
      }));
    });

    setGroupedExpenses(grouped);
    setLoading(false);

    setTimeout(() => {
      setIsRegrouping(false);
    }, 300);

  }, [filteredExpenses, selectedGroupBy, selectedSortBy, tagList, legacyTagList, excludedTags]);

  // Exit selection mode when search term changes
  useEffect(() => {
    if (searchTerm && selectionMode) {
      cancelSelection();
    }
  }, [searchTerm, cancelSelection, selectionMode]);

  // Toggle collapse state for a group
  const toggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups(prev => ({
      ...prev,
      [groupKey]: !prev[groupKey]
    }));
  };

  // Toggle all groups collapse state
  const toggleAllGroupsCollapse = () => {
    const newCollapsedState = !allCollapsed;
    setAllCollapsed(newCollapsedState);

    // Create a new object with all groups set to the same collapse state
    const updatedCollapsedGroups: { [key: string]: boolean } = {};
    Object.keys(groupedExpenses).forEach(key => {
      updatedCollapsedGroups[key] = newCollapsedState;
    });

    setCollapsedGroups(updatedCollapsedGroups);
  };

  // Update allCollapsed state when grouped expenses change
  useEffect(() => {
    if (Object.keys(groupedExpenses).length === 0) {
      setAllCollapsed(false);
      return;
    }

    // Check if all groups are currently collapsed
    const areAllCollapsed = Object.keys(groupedExpenses).every(
      key => collapsedGroups[key]
    );

    setAllCollapsed(areAllCollapsed);
  }, [groupedExpenses, collapsedGroups]);

  // Handle search input changes
  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(event.target.value);
  };

  // Render expense item
  const renderExpenseItem = (expense: Expense, index: number) => {
    const isSelected = selectedExpenses.some(e => e.id === expense.id);

    return (
      <ExpenseItem
        key={index}
        expense={expense}
        isSelected={isSelected}
        selectionMode={selectionMode}
        onSelect={toggleExpenseSelection}
        onView={onSetExpense}
      />
    );
  };

  // Render a group section
  const renderGroupSection = (groupKey: string, groupData: GroupedExpenses[string]) => {
    const isCollapsed = collapsedGroups[groupKey] || false;

    return (
      <div key={groupKey} className={`group-box ${isCollapsed ? 'collapsed' : ''}`}>
        <div className="group-header" onClick={() => toggleGroupCollapse(groupKey)}>
          <div className="group-title">
            <span className="group-label">
              {
                selectedGroupBy === 'days' || selectedGroupBy === 'tags'
                  ? groupData.groupLabel
                  : groupData.groupLabel.toLowerCase()
              }
              {selectedGroupBy === 'tags' && groupData.unlisted ? (
                <Chip
                  size="small"
                  variant="outlined"
                  label="not in list"
                  title={`${groupData.groupLabel} (not in tag list)`}
                  aria-label={`${groupData.groupLabel} (not in tag list)`}
                  sx={{
                    ml: 'var(--space-xs)',
                    height: 'var(--space-lg)',
                    fontSize: 'var(--font-size-caption)',
                    color: 'var(--text-secondary)',
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'transparent',
                  }}
                />
              ) : null}
            </span>
            <span
              className="expense-count">{groupData.expenses.length} expense{groupData.expenses.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="group-summary">
            <span className="total-amount">₹{groupData.totalAmount.toFixed(0)}</span>
            <IconButton
              className="collapse-button"
              aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${groupData.groupLabel}`}
            >
              {isCollapsed ? <KeyboardArrowDownIcon/> : <KeyboardArrowUpIcon/>}
            </IconButton>
          </div>
        </div>

        <div className={`group-expenses ${isCollapsed ? 'collapsing' : ''}`}>
          {!isCollapsed && groupData.expenses.map((expense, index) => renderExpenseItem(expense, index))}
        </div>
      </div>
    );
  };

  if (isLoading) {
    return <Loading/>;
  }

  return (
    <Container maxWidth={isDesktop ? false : 'sm'} disableGutters={!isDesktop} className="home-root">
      {/* Loading overlay for regrouping */}
      <Fade in={isRegrouping} timeout={100} unmountOnExit>
        <div className="regrouping-overlay">
          <CircularProgress color="primary"/>
        </div>
      </Fade>

      <div className="home-toolbar">
        <h1 className="home-title">Expenses</h1>
        <div className="home-toolbar-row">
          {isDesktop ? (
            <ConfigProvider theme={{
              token: {
                colorPrimary: brand.primary,
                borderRadius: phone.radius.md,
                fontSize: desktop.fontSize.body,
                controlHeight: desktop.controlHeight,
              },
            }}>
              <div className="desktop-filters">
                {!selectionMode ? (
                  <>
                    <Input
                      placeholder="Search"
                      aria-label="Search expenses"
                      value={searchTerm}
                      onChange={handleSearchChange}
                      suffix={<SearchOutlined/>}
                      allowClear
                    />
                    <Chip
                      icon={<FilterListIcon/>}
                      label={summarizeHomeFilter(applied)}
                      clickable
                      color="primary"
                      onClick={openFilter}
                      aria-haspopup="dialog"
                      aria-expanded={filterOpen}
                      data-testid="home-filter-trigger"
                    />
                    <div className="desktop-toolbar-actions">
                      <Button onClick={toggleAllGroupsCollapse}>
                        {allCollapsed ? 'Expand' : 'Collapse'}
                      </Button>
                      <Button
                        type="primary"
                        onClick={() => {
                          setSelectionMode(false);
                          setShowAddExpenseDialog(true);
                        }}
                      >
                        Add expense
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="desktop-selected-count">
                      {selectedExpenses.length} {selectedExpenses.length === 1 ? 'expense' : 'expenses'} selected
                    </span>
                    <Button onClick={cancelSelection}>Clear</Button>
                    <Button danger onClick={handleDeleteSelected}>Delete</Button>
                    <Button type="primary" onClick={handleMergeSelected} disabled={selectedExpenses.length < 2}>
                      Merge
                    </Button>
                  </>
                )}
              </div>
            </ConfigProvider>
          ) : null}
        </div>
        {!isDesktop && (
          <>
            <PhoneStatsHeader
              expenses={dateFilteredExpenses}
              excludedTags={excludedTags}
              rangeLabel={periodSubtitle(applied)}
              days={calendarDayCount(applied, nowMs, dateFilteredExpenses)}
            />
            {!selectionMode && (
              <div className="phone-tool-row">
                <Chip
                  icon={<FilterListIcon/>}
                  label={summarizeHomeFilter(applied)}
                  clickable
                  color="primary"
                  onClick={openFilter}
                  aria-haspopup="dialog"
                  aria-expanded={filterOpen}
                  data-testid="home-filter-trigger"
                />
                <span className="phone-tool-divider" aria-hidden="true"/>
                <button
                  type="button"
                  className="phone-tool-action"
                  aria-expanded={showSearch}
                  onClick={openSearch}
                >
                  <SearchIcon/>
                  Search
                </button>
                {searchTerm && (
                  <>
                    <span className="phone-tool-divider" aria-hidden="true"/>
                    <button type="button" className="phone-tool-action" onClick={clearSearch}>
                      Clear search
                    </button>
                  </>
                )}
              </div>
            )}
            {showSearch && (
              <>
                <div className="phone-search-scrim" onClick={finalizeSearch}/>
                <form
                  className="phone-search"
                  onSubmit={(event) => {
                    event.preventDefault();
                    finalizeSearch();
                  }}
                >
                  <TextField
                    fullWidth
                    autoFocus
                    placeholder="Search expenses..."
                    value={searchTerm}
                    onChange={handleSearchChange}
                    variant="outlined"
                    type="search"
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchIcon/>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                </form>
              </>
            )}
            {selectionMode && (
              <div className="buttons-container">
                <div className="selected-count-display">
                  <span>{selectedExpenses.length} {selectedExpenses.length === 1 ? 'expense' : 'expenses'} selected</span>
                </div>
                <div className="action-button">
                  <Chip
                    icon={<CloseIcon fontSize="small"/>}
                    label="Clear"
                    color="warning"
                    clickable
                    onClick={cancelSelection}
                  />
                </div>
                <div className="action-button">
                  <Chip
                    icon={<DeleteIcon fontSize="small"/>}
                    label="Delete"
                    color="error"
                    clickable
                    onClick={handleDeleteSelected}
                  />
                </div>
                <div className="action-button">
                  <Chip
                    icon={<MergeIcon fontSize="small"/>}
                    label="Merge"
                    color="primary"
                    clickable
                    onClick={handleMergeSelected}
                    disabled={selectedExpenses.length < 2}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="home-list">
        {filteredExpenses.length === 0 ? (
          <div className="no-expenses">
            {searchTerm ? 'No matching expenses found' : 'No expenses found for selected period'}
          </div>
        ) : (
          Object.entries(groupedExpenses)
            .sort((groupA, groupB) => compareExpenseGroups(selectedGroupBy, selectedSortBy, groupA, groupB))
            .map(([groupKey, groupData]) => renderGroupSection(groupKey, groupData))
        )}
      </div>

      <FilterPopup
        open={filterOpen}
        anchorEl={filterButtonRef.current}
        isDesktop={isDesktop}
        tabs={['period', 'groupBy', 'sort', 'paidFrom']}
        testIdPrefix="home"
        draft={draft}
        expenses={expenseList}
        nowMs={nowMs}
        paidFromOptions={paidFromOptions}
        onDraftChange={setDraft}
        onReset={() => setDraft(resetHomeFilterDraft())}
        onApply={applyFilter}
        onCancel={closeFilter}
      />

      {!isDesktop && !selectionMode && (
        <div className="phone-fab-stack">
          <Fab
            color="primary"
            className="phone-fab add-expense-button"
            aria-label="add expense"
            onClick={() => {
              setSelectionMode(false);
              setShowAddExpenseDialog(true);
            }}
          >
            <AddIcon/>
          </Fab>
          {filteredExpenses.length > 0 && (
            <Fab
              color="primary"
              className="phone-fab collapse-all-button"
              aria-label={allCollapsed ? 'expand all groups' : 'collapse all groups'}
              onClick={toggleAllGroupsCollapse}
            >
              {allCollapsed ? <UnfoldMoreIcon/> : <UnfoldLessIcon/>}
            </Fab>
          )}
          <Zoom in={showScrollTop} unmountOnExit>
            <Fab
              color="primary"
              className="phone-fab scroll-top-button"
              aria-label="scroll back to top"
              onClick={scrollToTop}
            >
              <KeyboardArrowUpIcon/>
            </Fab>
          </Zoom>
        </div>
      )}

      {/* Merge expenses dialog - only show in selection mode and when merge dialog is triggered */}
      <MergeExpenses
        open={showMergeDialog}
        onClose={() => setShowMergeDialog(false)}
        expenses={selectedExpenses}
        onMergeComplete={handleMergeComplete}
      />

      {/* Add expense dialog - only show when add expense dialog is triggered */}
      <AddExpense
        open={showAddExpenseDialog}
        onClose={() => setShowAddExpenseDialog(false)}
      />
    </Container>
  );
};


// ExpenseItem Component - Separated to properly use hooks
const ExpenseItem: FC<{
  expense: Expense;
  isSelected: boolean;
  selectionMode: boolean;
  onSelect: (expense: Expense, e: React.MouseEvent) => void;
  onView: (expense: Expense) => void;
}> = ({expense, isSelected, selectionMode, onSelect, onView}) => {
  const isDesktop = useIsDesktop();

  // Create a minimal synthetic event object once instead of recreating it in each handler
  const createSyntheticEvent = useCallback(() => {
    return {
      stopPropagation: () => { /* intentionally empty for synthetic event */
      }
    } as React.MouseEvent;
  }, []);

  // Handle long press on expense row - activates selection mode
  const handleLongPress = useCallback(() => {
    onSelect(expense, createSyntheticEvent());
  }, [expense, onSelect, createSyntheticEvent]);

  // Handle regular click - either selects in selection mode or views details
  const handleClick = useCallback(() => {
    if (selectionMode) {
      onSelect(expense, createSyntheticEvent());
    } else {
      onView(expense);
    }
  }, [expense, selectionMode, onSelect, onView, createSyntheticEvent]);

  // Setup long press gesture handlers
  const longPressHandlers = useLongPress(handleLongPress, handleClick, {delay: 500});

  return (
    <Row
      className={`expense-row ${isSelected ? 'selected' : ''}`}
      data-testid="expense-row"
      tabIndex={0}
      aria-label={formatVendorName(expense.vendor)[0]}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleClick();
        }
      }}
      {...longPressHandlers}
    >
      <Col xs="auto" className="avatar-col">
        <Avatar className={`expense-avatar ${isSelected ? 'selected' : ''}`}>
          {isSelected ?
            <CheckCircleIcon fontSize="inherit"/> :
            expense.type === 'credit-card' ?
              <CreditCard fontSize="inherit"/> :
              <CurrencyRupeeIcon fontSize="inherit"/>
          }
        </Avatar>
      </Col>
      <Col className="content-col">
        <Row className="expense-row-header">
          <Col className="vendor-name-col">
            <span className="vendor-name" data-testid="vendor-name">{formatVendorName(expense.vendor)[0]}</span>
            {expense.description?.trim() ? (
              <span className="expense-description">{expense.description.trim()}</span>
            ) : null}
          </Col>
          <Col xs="auto" className="expense-cost-col">
            <span className="expense-type">
              {expense.costType === 'debit' ? '' : '+'}
            </span>
            <span className="expense-currency">₹</span>
            <span className="expense-cost">{expense.cost}</span>
            <YourShare expense={expense}/>
          </Col>
        </Row>
        <Row className="expense-date-row">
          <Col>
            <ExpenseListTags expense={expense}/>
            {isDesktop && expense.paymentSource?.last4 && (
              <span className="paid-from-chip" data-testid="paid-from-chip">
                ••{expense.paymentSource.last4}
              </span>
            )}
            <span className="expense-date">{getDateMonth(expense.date)}</span>
          </Col>
        </Row>
      </Col>
    </Row>
  );
};

export default Home;

