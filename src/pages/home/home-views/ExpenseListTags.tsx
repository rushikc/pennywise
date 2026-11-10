/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {FC, ReactElement} from 'react';
import Chip from '@mui/material/Chip';
import {useSelector} from 'react-redux';
import {Expense} from '../../../Types';
import {displayTag, extraTags, primaryTag, tagListStatus} from '../../../domain/tags';
import {useIsDesktop} from '../../../hooks/useIsDesktop';
import {selectExpense} from '../../../store/expenseActions';

const extraChipSx = {
  height: 'var(--space-lg)',
  fontSize: 'var(--font-size-caption)',
  color: 'var(--text-secondary)',
  borderColor: 'var(--border-color)',
  backgroundColor: 'transparent',
};

export const ExpenseListTags: FC<{expense: Expense}> = ({expense}): ReactElement => {
  const isDesktop = useIsDesktop();
  const {tagList, legacyTagList} = useSelector(selectExpense);
  const primary = primaryTag(expense);
  const extras = extraTags(expense);
  const extraCount = extras.length;
  const unlisted = tagListStatus(primary, tagList, legacyTagList) === 'unlisted';
  const primaryLabel = primary
    ? (displayTag(primary, tagList, legacyTagList) || primary)
    : 'untagged';

  return (
    <span className="expense-tag-cluster">
      {unlisted && primary ? (
        <Chip
          size="small"
          variant="outlined"
          label={primaryLabel}
          title={`${primaryLabel} (not in tag list)`}
          aria-label={`${primaryLabel} (not in tag list)`}
          className="expense-unlisted-chip"
          sx={extraChipSx}
        />
      ) : (
        <span className={primary ? 'tag-text-red' : 'tag-text-purple-light'}>
          {primaryLabel}
        </span>
      )}
      {extraCount > 0 && isDesktop && extras.slice(0, 2).map((tag) => (
        <Chip
          key={tag}
          label={tag}
          size="small"
          variant="outlined"
          className="expense-extra-chip"
          sx={extraChipSx}
        />
      ))}
      {extraCount > 0 && (isDesktop ? extraCount > 2 : true) && (
        <span className="expense-extra-more">
          {isDesktop ? `+${extraCount - 2}` : `+${extraCount}`}
        </span>
      )}
    </span>
  );
};
