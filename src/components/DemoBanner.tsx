/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import React from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../pages/login/AuthContext';
import {firebaseConfig} from '../firebase/firebase-public';
import {IS_DEMO_BUILD} from '../utility/buildMode';
import './DemoBanner.scss';

const canSignIn = !(__DEMO_BUILD__ || IS_DEMO_BUILD) && Boolean(firebaseConfig.projectId);

const DemoBanner: React.FC = () => {
  const {dataMode} = useAuth();

  if (dataMode !== 'demo') {
    return null;
  }

  if (__DEMO_BUILD__ || IS_DEMO_BUILD) {
    return (
      <div className="demo-banner" role="status">
        Demo: sample data only. Changes aren&apos;t saved.
        {' '}
        <a
          className="demo-banner__link"
          href="https://github.com/rushikc/pennywise"
          target="_blank"
          rel="noopener noreferrer"
        >
          View on GitHub
        </a>
      </div>
    );
  }

  return (
    <div className="demo-banner" role="status">
      <span>You&apos;re viewing demo data.</span>
      {canSignIn && (
        <>
          {' '}
          <Link className="demo-banner__link" to="/login">Sign in</Link>
        </>
      )}
    </div>
  );
};

export default DemoBanner;
