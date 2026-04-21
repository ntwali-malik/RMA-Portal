import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getLoginChallenge, getStoredToken, isPendingOtp } from './auth/authStorage';
import { setUserServiceAuthTokenGetter } from './services/userService';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import RmaDashboard from './pages/RmaDashboard';
import VerifyOtpPage from './pages/VerifyOtpPage';

function ProtectedRoute({ children }) {
  if (!getStoredToken()) {
    return <Navigate to="/login" replace />;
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

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route
          path="/verify-otp"
          element={
            <VerifyOtpRoute>
              <VerifyOtpPage />
            </VerifyOtpRoute>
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
          path="/members"
          element={
            <ProtectedRoute>
              <RmaDashboard />
            </ProtectedRoute>
          }
        />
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
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
