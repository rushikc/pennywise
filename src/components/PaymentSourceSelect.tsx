/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {FormControl, InputLabel, MenuItem, Select} from '@mui/material';
import {FC} from 'react';
import {PaymentSource, PaymentSourceCatalogEntry} from '../Types';
import {formatPaidFrom, paymentSourceKey, visiblePaymentSources} from '../domain/paymentSource';

type Props = {
  catalog: PaymentSourceCatalogEntry[];
  value: PaymentSource | undefined;
  onChange: (source: PaymentSource | null) => void;
  label?: string;
};

const PaymentSourceSelect: FC<Props> = ({catalog, value, onChange, label = 'Paid from'}) => {
  const options = visiblePaymentSources(catalog);
  const selectedKey = value ? paymentSourceKey(value) : '';
  return (
    <FormControl fullWidth size="small" sx={{mt: 'var(--space-md)'}}>
      <InputLabel id="paid-from-label">{label}</InputLabel>
      <Select
        labelId="paid-from-label"
        label={label}
        value={selectedKey || ''}
        data-testid="paid-from-select"
        onChange={(event) => {
          const next = String(event.target.value || '');
          if (!next) {
            onChange(null);
            return;
          }
          const match = options.find((item) => paymentSourceKey(item) === next);
          if (!match) {
            onChange(null);
            return;
          }
          onChange({
            kind: match.kind,
            last4: match.last4,
          });
        }}
      >
        <MenuItem value="">None</MenuItem>
        {options.map((item) => {
          const key = paymentSourceKey(item) || item.id;
          return (
            <MenuItem key={key} value={key}>
              {formatPaidFrom(item, catalog) || key}
            </MenuItem>
          );
        })}
      </Select>
    </FormControl>
  );
};

export default PaymentSourceSelect;
