/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {FC} from 'react';
import Chip from '@mui/material/Chip';
import TextField from '@mui/material/TextField';
import {parseShare} from '../domain/share';
import YourShare from './YourShare';
import './share.scss';

const PRESETS = [
  {label: 'Full', text: '', share: 1},
  {label: '1/2', text: '0.5', share: 0.5},
  {label: '1/3', text: '0.333333', share: 0.333333},
  {label: '1/4', text: '0.25', share: 0.25},
];

type Props = {
  value: string;
  /** Original amount, used to preview your share. */
  amount: number;
  onChange: (value: string) => void;
};

const ShareField: FC<Props> = ({value, amount, onChange}) => {
  const share = parseShare(value);
  return (
    <div className="share-field">
      <div className="share-field-presets" role="group" aria-label="Share presets">
        {PRESETS.map((preset) => {
          const selected = share === preset.share;
          return (
            <Chip
              key={preset.label}
              label={preset.label}
              clickable
              color={selected ? 'primary' : 'default'}
              variant={selected ? 'filled' : 'outlined'}
              onClick={() => onChange(preset.text)}
              aria-pressed={selected}
              aria-label={`Share ${preset.label}`}
            />
          );
        })}
      </div>
      <TextField
        label="Your share (0 to 1)"
        value={value}
        placeholder="1"
        onChange={(event) => onChange(event.target.value)}
        error={share === null}
        helperText={share === null ? 'Enter a number from 0 to 1' : undefined}
        fullWidth
        size="small"
        inputProps={{inputMode: 'decimal'}}
      />
      {share !== null && Number.isFinite(amount) && <YourShare expense={{cost: amount, share}}/>}
    </div>
  );
};

export default ShareField;
