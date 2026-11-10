/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {PaymentSourceCatalogEntry} from '../Types';

export const SAMPLE_PAYMENT_SOURCES: PaymentSourceCatalogEntry[] = [
  {
    id: 'credit_card-1234',
    kind: 'credit_card',
    last4: '1234',
    nickname: 'Regalia',
  },
  {
    id: 'debit_card-5678',
    kind: 'debit_card',
    last4: '5678',
  },
];
