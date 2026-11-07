/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {Box, Button, Typography} from '@mui/material';
import React from 'react';

interface AppLoadErrorProps {
  message: string;
  onRetry: () => void;
}

export default function AppLoadError({message, onRetry}: AppLoadErrorProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        px: 3,
        gap: 2,
        textAlign: 'center',
      }}
    >
      <Typography variant="h6">Couldn&apos;t load your expenses</Typography>
      <Typography variant="body2" color="text.secondary">{message}</Typography>
      <Button variant="contained" onClick={onRetry}>Try again</Button>
    </Box>
  );
}
