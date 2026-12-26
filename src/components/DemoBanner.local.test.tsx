/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

jest.mock('../firebase/firebase-public', () => ({
  firebaseConfig: {projectId: 'demo-pennywise'},
}));

jest.mock('../pages/login/AuthContext', () => ({
  useAuth: () => ({dataMode: 'demo'}),
}));

import {render, screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import DemoBanner from './DemoBanner';

describe('DemoBanner localhost', () => {
  it('links Sign in to /login when Firebase is configured', () => {
    render(
      <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
        <DemoBanner/>
      </MemoryRouter>,
    );
    expect(screen.getByText(/You.re viewing demo data/)).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'Sign in'})).toHaveAttribute('href', '/login');
  });
});
