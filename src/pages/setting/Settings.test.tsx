/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import {act, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import {Provider} from 'react-redux';
import Settings from './Settings';
import {store} from '../../store/store';

jest.mock('../../firebase/firebase-public', () => ({
  firebaseConfig: {projectId: 'demo-pennywise'},
}));

const mockSignOut = jest.fn().mockResolvedValue(undefined);
const mockAuth = {
  currentUser: null as {displayName: string; email: string; photoURL: string | null} | null,
  dataMode: 'demo' as 'demo' | 'live' | 'checking',
  signOut: (...args: unknown[]) => mockSignOut(...args),
};

jest.mock('../login/AuthContext', () => ({
  __esModule: true,
  useAuth: () => mockAuth,
}));

jest.mock('../../api/ExpenseAPI', () => ({
  __esModule: true,
  ExpenseAPI: {
    getDuplicateCandidates: () => Promise.resolve([]),
    updateDarkMode: () => Promise.resolve(true),
  },
}));

jest.mock('../../store/alertActions', () => ({
  createTimedAlert: jest.fn(),
}));

jest.mock('./setting-views/GmailConnectCard', () => ({
  __esModule: true,
  default: () => null,
}));

const renderSettings = () => render(
  <Provider store={store}>
    <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
      <Settings/>
    </MemoryRouter>
  </Provider>,
);

describe('Settings', () => {
  beforeEach(() => {
    mockAuth.currentUser = null;
    mockAuth.dataMode = 'demo';
    mockSignOut.mockClear();
  });

  it('hides Sign out for a signed-out demo visitor', async () => {
    renderSettings();
    expect(await screen.findByText('Tags')).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText('Sign Out')).not.toBeInTheDocument();
    expect(screen.getByText('Sign In')).toBeInTheDocument();
  });

  it('sends a signed-out visitor to /login from Sign In', async () => {
    render(
      <Provider store={store}>
        <MemoryRouter
          future={{v7_startTransition: true, v7_relativeSplatPath: true}}
          initialEntries={['/profile']}
        >
          <Routes>
            <Route path="/profile" element={<Settings/>}/>
            <Route path="/login" element={<div>Sign in with Google</div>}/>
          </Routes>
        </MemoryRouter>
      </Provider>,
    );
    await userEvent.click(screen.getByText('Sign In'));
    expect(screen.getByText('Sign in with Google')).toBeInTheDocument();
  });

  it('shows only Sign out for a signed-in user denied by Firestore', () => {
    mockAuth.currentUser = {displayName: 'Ada', email: 'ada@example.com', photoURL: null};
    mockAuth.dataMode = 'demo';
    renderSettings();
    expect(screen.getByText('Sign Out')).toBeInTheDocument();
    expect(screen.queryByText('Sign In')).not.toBeInTheDocument();
    expect(screen.queryByText('Tags')).not.toBeInTheDocument();
    expect(screen.queryByText('Reload Data')).not.toBeInTheDocument();
  });

  it('keeps the full tile set for a live user', () => {
    mockAuth.currentUser = {displayName: 'Ada', email: 'ada@example.com', photoURL: null};
    mockAuth.dataMode = 'live';
    renderSettings();
    expect(screen.getByText('Tags')).toBeInTheDocument();
    expect(screen.getByText('Sign Out')).toBeInTheDocument();
    expect(screen.queryByText('Sign In')).not.toBeInTheDocument();
  });

  it('signs out and stays on the app home path', async () => {
    mockAuth.currentUser = {displayName: 'Ada', email: 'ada@example.com', photoURL: null};
    mockAuth.dataMode = 'live';
    renderSettings();
    await userEvent.click(screen.getByText('Sign Out'));
    expect(mockSignOut).toHaveBeenCalled();
  });
});
