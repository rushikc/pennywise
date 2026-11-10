/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FilterPopup from './FilterPopup';
import {DEFAULT_HOME_FILTER, DEFAULT_INSIGHTS_FILTER} from '../../domain/listFilter';

describe('FilterPopup', () => {
  it('renders the tabs the page asks for', () => {
    render(
      <FilterPopup
        open
        anchorEl={document.body}
        isDesktop
        tabs={['period', 'groupBy', 'sort', 'paidFrom']}
        testIdPrefix="home"
        draft={DEFAULT_HOME_FILTER}
        expenses={[]}
        nowMs={Date.parse('2026-11-10T00:00:00+05:30')}
        paidFromOptions={[{value: 'unknown', label: 'Unknown'}]}
        onDraftChange={() => undefined}
        onReset={() => undefined}
        onApply={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(screen.getByRole('tab', {name: /period/i})).toBeInTheDocument();
    expect(screen.getByRole('tab', {name: /sort/i})).toBeInTheDocument();
    expect(screen.queryByRole('tab', {name: /statistic/i})).not.toBeInTheDocument();
  });

  it('resets the draft without applying', async () => {
    const onReset = jest.fn();
    const onApply = jest.fn();
    const onCancel = jest.fn();
    render(
      <FilterPopup
        open
        anchorEl={document.body}
        isDesktop
        tabs={['period', 'groupBy', 'statistic', 'paidFrom']}
        testIdPrefix="insights"
        draft={DEFAULT_INSIGHTS_FILTER}
        expenses={[]}
        nowMs={Date.parse('2026-11-10T00:00:00+05:30')}
        paidFromOptions={[]}
        onDraftChange={() => undefined}
        onReset={onReset}
        onApply={onApply}
        onCancel={onCancel}
      />,
    );
    await userEvent.click(screen.getByRole('button', {name: 'Reset'}));
    expect(onReset).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('cancel does not apply', async () => {
    const onApply = jest.fn();
    const onCancel = jest.fn();
    render(
      <FilterPopup
        open
        anchorEl={document.body}
        isDesktop
        tabs={['period', 'groupBy', 'statistic', 'paidFrom']}
        testIdPrefix="insights"
        draft={DEFAULT_INSIGHTS_FILTER}
        expenses={[]}
        nowMs={Date.parse('2026-11-10T00:00:00+05:30')}
        paidFromOptions={[]}
        onDraftChange={() => undefined}
        onReset={() => undefined}
        onApply={onApply}
        onCancel={onCancel}
      />,
    );
    await userEvent.click(screen.getByRole('button', {name: 'Cancel'}));
    expect(onCancel).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });
});
