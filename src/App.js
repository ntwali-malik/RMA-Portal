import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import SessionTimeoutGuard from './components/SessionTimeoutGuard';
import { getLoginChallenge, getMustChangePassword, getStoredToken, isPendingOtp, setMustChangePassword, setStoredUserRole } from './auth/authStorage';
import { getCurrentUser, setUserServiceAuthTokenGetter } from './services/userService';
import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import RmaDashboard from './pages/RmaDashboard';
import VerifyOtpPage from './pages/VerifyOtpPage';

function ProtectedRoute({ children }) {
  if (!getStoredToken()) {
    return <Navigate to="/login" replace />;
  }
  if (getMustChangePassword()) {
    return <Navigate to="/change-password" replace />;
  }
  return children;
}

function ChangePasswordRoute({ children }) {
  if (!getStoredToken()) {
    return <Navigate to="/login" replace />;
  }
  if (!getMustChangePassword()) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

/** After password login: challenge in session, no JWT yet. */
function VerifyOtpRoute({ children }) {
  if (isPendingOtp() && getLoginChallenge()?.challengeId) {
    return children;
  }
  return <Navigate to="/login" replace />;
}

function App() {
  useEffect(() => {
    setUserServiceAuthTokenGetter(getStoredToken);
  }, []);

  useEffect(() => {
    async function syncSessionFlags() {
      if (!getStoredToken()) return;
      try {
        const me = await getCurrentUser();
        const user = me?.user;
        if (user?.role) {
          setStoredUserRole(user.role);
        }
        setMustChangePassword(Boolean(user?.mustChangePassword));
      } catch {
        /* token invalid — login page will handle on next navigation */
      }
    }
    syncSessionFlags();
  }, []);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SessionTimeoutGuard>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        {/* Self-service signup disabled — redirect legacy /signup URLs */}
        <Route path="/signup" element={<Navigate to="/login" replace />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/verify-otp"
          element={
            <VerifyOtpRoute>
              <VerifyOtpPage />
            </VerifyOtpRoute>
          }
        />
        <Route
          path="/change-password"
          element={
            <ChangePasswordRoute>
              <ChangePasswordPage />
            </ChangePasswordRoute>
          }
        />
        <Route
          path="/home"
          element={<Navigate to="/dashboard" replace />}
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoices"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/trader-monthly-contribution-fees"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-invoices"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/members"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        {['/my-production', '/my-contributions', '/my-supply'].map((path) => (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute>
                <RmaDashboard />
              </ProtectedRoute>
            }
          />
        ))}
        <Route
          path="/minerals"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/vouchers"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/expense-requests"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/petty-cash"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/expenses"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/employees"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mineral-transactions"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reports"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/field-visits"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/environmental-inspections"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mining-incidents"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/recovery-cases"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/weekly-reports"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/travel-clearance"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/leave-clearance"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/transaction-batches"
          element={
            <ProtectedRoute>
              <Navigate to="/mineral-transactions" replace />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      </SessionTimeoutGuard>
    </BrowserRouter>
  );
}

export default App;
