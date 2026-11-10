/*
MIT License
Copyright (c) 2025 rushikc <rushikc.dev@gmail.com>
*/

import React, {useEffect, useState} from 'react';
import {Box, Button, Container, Fade, Modal, Paper, Typography} from '@mui/material';
import {
  AccountBalance as BanksIcon,
  CreditCard as PaymentSourcesIcon,
  AutoAwesome as AutoTagIcon,
  Brightness4 as ThemeIcon,
  ContentCopy as DuplicateIcon,
  LocalOffer as TagsIcon,
  Login as LoginIcon,
  Logout as LogoutIcon,
  Map as MapIcon,
  Refresh as ReloadIcon
} from '@mui/icons-material';
import {useNavigate} from 'react-router-dom';
import {motion} from 'framer-motion';
import './settings.scss';
import {useAuth} from '../login/AuthContext';
import ProfileAvatar from '../../components/ProfileAvatar';
import DashboardTile from '../../components/DashboardTile';
import {useSelector} from 'react-redux';
import {selectExpense, toggleDarkMode} from '../../store/expenseActions';
import {ExpenseAPI} from '../../api/ExpenseAPI';
import {createTimedAlert} from '../../store/alertActions';
import {buildInfo} from '../../utility/buildInfo';
import {firebaseConfig} from '../../firebase/firebase-public';
import {IS_DEMO_BUILD} from '../../utility/buildMode';

const GmailConnectCard = (__DEMO_BUILD__ || IS_DEMO_BUILD)
  ? () => null
  : React.lazy(() => import('./setting-views/GmailConnectCard'));

/**
 * Settings page component with user profile and settings options
 */
const Settings: React.FC = () => {
  const navigate = useNavigate();
  const {appConfig} = useSelector(selectExpense);
  const [isAppInfoModalOpen, setIsAppInfoModalOpen] = useState(false);
  const [pendingDuplicateCount, setPendingDuplicateCount] = useState(0);

  // Use the custom hook for authentication
  const {currentUser, signOut, dataMode} = useAuth();
  const deniedLiveUser = Boolean(currentUser) && dataMode === 'demo';
  const canSignIn = !(__DEMO_BUILD__ || IS_DEMO_BUILD) && Boolean(firebaseConfig.projectId);
  const userProfile = (__DEMO_BUILD__ || IS_DEMO_BUILD)
    ? null
    : {
      name: currentUser?.displayName || 'User',
      email: currentUser?.email || 'No email',
      photoUrl: currentUser?.photoURL ?? null,
    };

  useEffect(() => {
    void ExpenseAPI.getDuplicateCandidates().then((pairs) => {
      setPendingDuplicateCount(pairs.length);
    });
  }, []);

  // Get build time in IST timezone
  const getBuildTimeIST = () => {
    const date = new Date(buildInfo.buildTime);
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
  };

  const handleVersionClick = () => {
    setIsAppInfoModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsAppInfoModalOpen(false);
  };

  // Handle sign out
  const handleSignOut = async () => {
    try {
      await signOut();
      navigate('/');
    } catch (error) {
      createTimedAlert({
        type: 'error',
        message: 'Failed to sign out. Please try again.'
      });
      console.error('Error signing out:', error);
    }
  };

  // Define dashboard tiles configuration
  const dashboardTiles = [
    // {
    //   id: 'config',
    //   title: 'Configuration',
    //   subtitle: 'Configure app preferences',
    //   icon: <ConfigIcon/>,
    //   route: '/config',
    //   color: '#f48fb1'
    // },
    {
      id: 'tags',
      title: 'Tags',
      subtitle: 'Manage your expense tags',
      icon: <TagsIcon/>,
      route: '/setting-tags',
      color: 'var(--tile-icon-tags)'
    },
    {
      id: 'theme',
      title: `${appConfig.darkMode ? 'Light' : 'Dark'} Theme`,
      subtitle: `Switch to ${appConfig.darkMode ? 'light' : 'dark'} mode`,
      icon: <ThemeIcon/>,
      route: '/toggle-theme',
      color: 'var(--tile-icon-theme)'
    },
    {
      id: 'reload',
      title: 'Reload Data',
      subtitle: 'Reload your expense, local cache data',
      icon: <ReloadIcon/>,
      route: '/reload-expense',
      color: 'var(--tile-icon-reload)'
    },
    {
      id: 'manage-tag-maps',
      title: 'Manage Vendor Tags',
      subtitle: 'Configure your vendor tag mappings',
      icon: <MapIcon/>,
      route: '/setting-tag-maps',
      color: 'var(--tile-icon-vendor)'
    },
    {
      id: 'auto-tag',
      title: 'Auto-tag Expenses',
      subtitle: 'Automatically tag past expenses',
      icon: <AutoTagIcon/>,
      route: '/auto-tag-expenses',
      color: 'var(--tile-icon-autotag)'
    },
    {
      id: 'duplicate-review',
      title: 'Duplicate Review',
      subtitle: pendingDuplicateCount > 0
        ? `${pendingDuplicateCount} pair(s) need review`
        : 'Review flagged duplicate expenses',
      icon: <DuplicateIcon/>,
      route: '/duplicate-review',
      color: 'var(--tile-icon-duplicate)',
      badgeCount: pendingDuplicateCount,
    },
    {
      id: 'banks',
      title: 'Banks',
      subtitle: 'Email parsing: display name & match phrases',
      icon: <BanksIcon/>,
      route: '/setting-banks',
      color: 'var(--tile-icon-banks)'
    },
    {
      id: 'payment-sources',
      title: 'Payment sources',
      subtitle: 'Nicknames for cards and accounts',
      icon: <PaymentSourcesIcon/>,
      route: '/setting-payment-sources',
      color: 'var(--tile-icon-payment)'
    },
    {
      id: 'sign in',
      title: 'Sign In',
      subtitle: 'Sign in with Google to use your data',
      icon: <LoginIcon/>,
      route: '/login',
      color: 'var(--accent-blue)'
    },
    {
      id: 'sign out',
      title: 'Sign Out',
      subtitle: 'Log out of your account',
      icon: <LogoutIcon/>,
      route: '/signout',
      color: 'var(--tile-icon-signout)'
    }
  ];

  // Handle theme toggle
  const toggleTheme = async () => {
    try {
      const success = await ExpenseAPI.updateDarkMode(!appConfig.darkMode);
      if (success) {
        toggleDarkMode();
      } else {
        console.error('Failed to update dark mode setting');
      }
    } catch (error) {
      console.error('Error updating dark mode setting:', error);
    }
  };

  const handleTileClick = (route: string) => {
    if (route === '/signout') {
      void handleSignOut();
      return;
    }

    if (route === '/toggle-theme') {
      void toggleTheme();
      return;
    }

    navigate(route);
  };

  const containerVariants = {
    hidden: {opacity: 0},
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.05,
        delayChildren: 0.1,
        duration: 0.4
      }
    }
  };

  const tiles = (__DEMO_BUILD__ || IS_DEMO_BUILD)
    ? dashboardTiles.filter((tile) => tile.route !== '/signout' && tile.route !== '/login')
    : deniedLiveUser
      ? dashboardTiles.filter((tile) => tile.route === '/signout')
      : currentUser
        ? dashboardTiles.filter((tile) => tile.route !== '/login')
        : dashboardTiles.filter((tile) => {
          if (tile.route === '/signout') {
            return false;
          }
          if (tile.route === '/login') {
            return canSignIn;
          }
          return true;
        });

  return (
    <Container maxWidth="sm" className="dashboard-main-container">
      {(__DEMO_BUILD__ || IS_DEMO_BUILD) && (
        <Paper elevation={0} className="demo-build-note">
          <Typography variant="body2">
            Demo build: data resets on reload
          </Typography>
        </Paper>
      )}

      {!(__DEMO_BUILD__ || IS_DEMO_BUILD) && (
        <Paper
          component={motion.div}
          initial={{opacity: 0, y: -20}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.5}}
          elevation={3}
          className="user-profile-paper"
          sx={{bgcolor: 'transparent'}}
        >
          <Box className="user-profile-box">
            <ProfileAvatar
              photoUrl={userProfile?.photoUrl ?? null}
              name={userProfile?.name || 'User'}
              className="user-avatar"
            />
            <Box className="user-info-box">
              <Typography variant="h5">
                {userProfile?.name || 'User'}
              </Typography>
              <Typography variant="body2" className="user-email">
                {userProfile?.email || 'No email'}
              </Typography>
            </Box>
          </Box>
        </Paper>
      )}

      {!(__DEMO_BUILD__ || IS_DEMO_BUILD) && (
        <React.Suspense fallback={null}>
          <GmailConnectCard/>
        </React.Suspense>
      )}

      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
        className="dashboard-options-container"
      >
        {tiles.map((tile, index, tiles) => (
          <DashboardTile
            key={tile.id}
            id={tile.id}
            title={tile.title}
            subtitle={tile.subtitle}
            icon={tile.icon}
            color={tile.color}
            onClick={() => handleTileClick(tile.route)}
            isLast={index === tiles.length - 1}
            badgeCount={'badgeCount' in tile ? tile.badgeCount : 0}
          />
        ))}
      </motion.div>

      {/* Version display - clickable to show app info */}
      <Paper
        elevation={0}
        className="version-display"
        onClick={handleVersionClick}
        sx={{cursor: 'pointer'}}
      >
        <Typography
          variant="caption"
          className="version-text"
        >
          Pennywise v{buildInfo.version}
        </Typography>
      </Paper>

      {/* App Info Modal */}
      <Modal
        open={isAppInfoModalOpen}
        onClose={handleCloseModal}
        slotProps={{
          backdrop: {
            timeout: 500,
          },
        }}
      >
        <Fade in={isAppInfoModalOpen}>
          <Paper className="app-info-modal p-2">
            <Box p="var(--space-lg)">
              <Typography variant="h6" gutterBottom>
                Pennywise App
              </Typography>
              <Typography variant="body2">
                <strong>Version:</strong> Pennywise v{buildInfo.version}
              </Typography>
              <Typography variant="body2">
                <strong>Build Time:</strong> {getBuildTimeIST()}
              </Typography>
              <Typography variant="body2">
                <strong>Author:</strong> rushikc
              </Typography>
              <Typography variant="body2">
                <strong>Contact:</strong> rushikc.dev@gmail.com
              </Typography>
              <Typography variant="body2">
                <strong>Github: </strong>
                <a
                  href="https://github.com/rushikc/pennywise"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  https://github.com/rushikc/pennywise
                </a>
              </Typography>

              {/* Close Button at the end */}
              <Box display="flex" justifyContent="center" mt="var(--space-xl)">
                <Button
                  onClick={handleCloseModal}
                  variant="contained"
                  className="modal-close-button"
                >
                  Close
                </Button>
              </Box>
            </Box>
          </Paper>
        </Fade>
      </Modal>
    </Container>
  );
};

export default Settings;
