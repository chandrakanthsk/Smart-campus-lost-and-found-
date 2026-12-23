import React, { useState, useEffect, useCallback } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { Loader2 } from 'lucide-react';

// Auth pages
import StudentLoginPage from './pages/StudentLoginPage';
const AdminLoginPage = React.lazy(() => import('./pages/AdminLoginPage'));
const RegisterPage = React.lazy(() => import('./pages/RegisterPage'));
const ForgotPasswordPage = React.lazy(() => import('./pages/ForgotPasswordPage'));

// Common User Portal pages (Students & Faculty)
const UserOverviewPage = React.lazy(() => import('./pages/user/UserOverviewPage'));
const ReportLostPage = React.lazy(() => import('./pages/user/ReportLostPage'));
const ReportFoundPage = React.lazy(() => import('./pages/user/ReportFoundPage'));
const BrowseItemsPage = React.lazy(() => import('./pages/user/BrowseItemsPage'));
const SmartMatchesPage = React.lazy(() => import('./pages/user/SmartMatchesPage'));
const MyReportsPage = React.lazy(() => import('./pages/user/MyReportsPage'));
const MyClaimsPage = React.lazy(() => import('./pages/user/MyClaimsPage'));
const NotificationsPage = React.lazy(() => import('./pages/user/NotificationsPage'));
const ProfilePage = React.lazy(() => import('./pages/user/ProfilePage'));

// Separate Admin Portal pages
function lazyAdminPage(name) {
  return React.lazy(async () => {
    const pages = await import('./pages/admin/AdminPortalPages');
    return { default: pages[name] };
  });
}
const AdminOverviewPage = lazyAdminPage('AdminOverviewPage');
const AdminUsersPage = lazyAdminPage('AdminUsersPage');
const AdminReportsPage = lazyAdminPage('AdminReportsPage');
const AdminMatchesPage = lazyAdminPage('AdminMatchesPage');
const AdminClaimsPage = lazyAdminPage('AdminClaimsPage');
const AdminHandoverPage = lazyAdminPage('AdminHandoverPage');
const AdminAnalyticsPage = lazyAdminPage('AdminAnalyticsPage');
const AdminActivityPage = lazyAdminPage('AdminActivityPage');
const AdminNotificationsPage = lazyAdminPage('AdminNotificationsPage');
const AdminSettingsPage = lazyAdminPage('AdminSettingsPage');

import ToastContainer from './components/ToastContainer';
import { apiRequest, setCsrfToken } from './api';

function homeForUser(user) {
  if (!user) return '/';
  return user.role === 'admin' ? '/admin/dashboard' : '/student/dashboard';
}

function ProtectedRoute({ user, allowedRoles, redirectTo, children }) {
  if (!user) return <Navigate to={redirectTo} replace />;
  if (!allowedRoles.includes(user.role)) return <Navigate to={homeForUser(user)} replace />;
  return children;
}

function AppRoutes({ user, setUser, theme, onToggleTheme, addToast }) {
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = useCallback(async () => {
    const wasAdmin = user?.role === 'admin';
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear state regardless
    }
    setUser(null);
    navigate(wasAdmin ? '/admin/login' : '/', { replace: true });
    addToast('You have been logged out safely.', 'info');
  }, [user, setUser, navigate, addToast]);

  const userProps = { user, theme, onToggleTheme, onLogout: handleLogout, addToast };
  const adminProps = { user, onLogout: handleLogout, addToast };

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        {/* Public Auth Routes */}
        <Route
          path="/"
          element={
            user ? <Navigate to={homeForUser(user)} replace /> : (
              <StudentLoginPage theme={theme} onToggleTheme={onToggleTheme} onAuthSuccess={setUser} addToast={addToast} />
            )
          }
        />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/student/login" element={<Navigate to="/" replace />} />
        <Route
          path="/register"
          element={
            user ? <Navigate to={homeForUser(user)} replace /> : (
              <RegisterPage theme={theme} onToggleTheme={onToggleTheme} addToast={addToast} />
            )
          }
        />
        <Route
          path="/forgot-password"
          element={
            user ? <Navigate to={homeForUser(user)} replace /> : (
              <ForgotPasswordPage theme={theme} onToggleTheme={onToggleTheme} addToast={addToast} />
            )
          }
        />
        <Route
          path="/admin/login"
          element={
            user ? <Navigate to={homeForUser(user)} replace /> : (
              <AdminLoginPage theme={theme} onToggleTheme={onToggleTheme} onAuthSuccess={setUser} addToast={addToast} />
            )
          }
        />

        {/* Common User Routes (Both Student & Faculty) */}
        <Route path="/student/dashboard" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><UserOverviewPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/report-lost" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><ReportLostPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/report-found" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><ReportFoundPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/browse-items" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><BrowseItemsPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/matches" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><SmartMatchesPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/my-reports" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><MyReportsPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/my-claims" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><MyClaimsPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/notifications" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><NotificationsPage {...userProps} /></ProtectedRoute>} />
        <Route path="/student/profile" element={<ProtectedRoute user={user} allowedRoles={['student', 'faculty']} redirectTo="/"><ProfilePage {...userProps} onUserUpdate={setUser} /></ProtectedRoute>} />

        {/* Protected Admin Routes */}
        <Route path="/admin/dashboard" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminOverviewPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminUsersPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/manage-users" element={<Navigate to="/admin/users" replace />} />
        <Route path="/admin/lost-items" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminReportsPage kind="lost" {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/found-items" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminReportsPage kind="found" {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/reports" element={<Navigate to="/admin/lost-items" replace />} />
        <Route path="/admin/matches" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminMatchesPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/claims" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminClaimsPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/handover" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminHandoverPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/analytics" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminAnalyticsPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/notifications" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminNotificationsPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/activity" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminActivityPage {...adminProps} /></ProtectedRoute>} />
        <Route path="/admin/settings" element={<ProtectedRoute user={user} allowedRoles={['admin']} redirectTo="/admin/login"><AdminSettingsPage {...adminProps} /></ProtectedRoute>} />

        <Route path="*" element={<Navigate to={homeForUser(user)} replace />} />
      </Routes>
    </AnimatePresence>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('relay-theme') || 'light'; } catch { return 'light'; }
  });
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('relay-theme', theme); } catch {}
  }, [theme]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => dismissToast(id), 4200);
  }, [dismissToast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiRequest('/api/auth/me');
        if (!active) return;
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        if (res.user) setUser(res.user);
      } catch {
        // remain signed out
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => { active = false; };
  }, []);

  if (booting) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-secondary)', background: 'var(--bg)', fontFamily: 'var(--font-display)', fontWeight: 600 }}>
        <Loader2 size={20} className="spin" />
        <span>Loading CampFound...</span>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <React.Suspense fallback={<div className="success-panel" role="status">Loading CampFound...</div>}>
      <AppRoutes
        user={user}
        setUser={setUser}
        theme={theme}
        onToggleTheme={() => setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
        addToast={addToast}
      />
      </React.Suspense>
    </BrowserRouter>
  );
}
