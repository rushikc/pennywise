/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {FC} from 'react';
import {formatMoney, normalizeShare, yourCost} from '../domain/share';
import './share.scss';

/** "Your share ₹X", shown beside an original amount. Renders nothing when the whole amount is yours. */
const YourShare: FC<{expense: {cost: number; share?: number}}> = ({expense}) => {
  if (normalizeShare(expense.share) === undefined) {
    return null;
  }
  return (
    <span className="your-share" data-testid="your-share">
      Your share {formatMoney(yourCost(expense))}
    </span>
  );
};

export default YourShare;
