/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import React, {useMemo, useState} from 'react';
import {
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Paper,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import {ArrowBack as BackIcon} from '@mui/icons-material';
import {useNavigate} from 'react-router-dom';
import {useSelector} from 'react-redux';
import {ExpenseAPI} from '../../../api/ExpenseAPI';
import {selectExpense, setPaymentSources} from '../../../store/expenseActions';
import {createTimedAlert} from '../../../store/alertActions';
import {formatPaidFrom, paymentSourceKey} from '../../../domain/paymentSource';
import {PaymentSourceCatalogEntry} from '../../../Types';
import './settingViews.scss';

const ManagePaymentSources: React.FC = () => {
  const navigate = useNavigate();
  const {paymentSources, expenseList} = useSelector(selectExpense);
  const [editing, setEditing] = useState<PaymentSourceCatalogEntry | null>(null);
  const [nickname, setNickname] = useState('');

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const expense of expenseList) {
      const key = paymentSourceKey(expense.paymentSource || {});
      if (!key) {
        continue;
      }
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [expenseList]);

  const saveCatalog = async (next: PaymentSourceCatalogEntry[]): Promise<boolean> => {
    const ok = await ExpenseAPI.updatePaymentSources(next);
    if (ok) {
      setPaymentSources(next);
      return true;
    }
    createTimedAlert({type: 'error', message: 'Could not save payment sources.'});
    return false;
  };

  const toggleHidden = (entry: PaymentSourceCatalogEntry) => {
    const next = paymentSources.map((item) => {
      if (paymentSourceKey(item) !== paymentSourceKey(entry)) {
        return item;
      }
      return {...item, hidden: !item.hidden};
    });
    void saveCatalog(next);
  };

  const saveNickname = () => {
    if (!editing) {
      return;
    }
    const next = paymentSources.map((item) => {
      if (paymentSourceKey(item) !== paymentSourceKey(editing)) {
        return item;
      }
      const trimmed = nickname.trim();
      const updated = {...item};
      if (trimmed) {
        updated.nickname = trimmed;
      } else {
        delete updated.nickname;
      }
      return updated;
    });
    void saveCatalog(next).then((ok) => {
      if (ok) {
        setEditing(null);
      }
    });
  };

  return (
    <Container className="manage-tags-container" maxWidth="sm">
      <Box className="config-header">
        <IconButton
          onClick={() => navigate('/profile')}
          className="back-button"
          aria-label="Back"
        >
          <BackIcon/>
        </IconButton>
        <Typography variant="h5" fontWeight="bold">
          Payment sources
        </Typography>
      </Box>
      <Paper elevation={3} className="manage-tags-paper">
        <span className="d-flex justify-content-center">
          Nicknames for cards and accounts. Auto-detected rows stay; hide them from pickers.
        </span>
        <List className="tag-list">
          {paymentSources.map((source) => {
            const key = paymentSourceKey(source) || source.id;
            return (
              <ListItem
                key={key}
                className="tag-item"
                secondaryAction={
                  <Switch
                    checked={!source.hidden}
                    onChange={() => toggleHidden(source)}
                    inputProps={{'aria-label': `Show ${formatPaidFrom(source, paymentSources)}`}}
                  />
                }
                onClick={() => {
                  setEditing(source);
                  setNickname(source.nickname || '');
                }}
              >
                <ListItemText
                  primary={formatPaidFrom(source, paymentSources) || key}
                  secondary={`${counts.get(key) || 0} expenses`}
                />
              </ListItem>
            );
          })}
        </List>
      </Paper>

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)}>
        <DialogTitle>Nickname</DialogTitle>
        <DialogContent className="tag-dialog-content">
          <TextField
            autoFocus
            margin="dense"
            label="Nickname"
            fullWidth
            variant="outlined"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            inputProps={{'data-testid': 'payment-source-nickname'}}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditing(null)}>Cancel</Button>
          <Button onClick={saveNickname} color="primary" data-testid="payment-source-nickname-save">
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default ManagePaymentSources;
