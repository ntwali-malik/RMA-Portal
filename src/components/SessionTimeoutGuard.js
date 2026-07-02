import { useCallback, useState } from 'react';
import { useIdleSessionTimeout } from '../hooks/useIdleSessionTimeout';
import { SESSION_IDLE_WARNING_MS } from '../auth/sessionTimeoutConfig';
import FeedbackModal from './FeedbackModal';

function formatWarningLeadTime(ms) {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) {
    return `${seconds} second${seconds === 1 ? '' : 's'}`;
  }
  const minutes = Math.round(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

const warningLeadTimeLabel = formatWarningLeadTime(SESSION_IDLE_WARNING_MS);

export default function SessionTimeoutGuard({ children }) {
  const [showWarning, setShowWarning] = useState(false);

  const handleTimeout = useCallback(() => {
    setShowWarning(false);
  }, []);

  const { extendSession } = useIdleSessionTimeout({
    onWarningChange: setShowWarning,
    onTimeout: handleTimeout,
  });

  return (
    <>
      {children}
      <FeedbackModal
        open={showWarning}
        variant="warning"
        title="Session expiring"
        message={`You have been inactive. For your security, you will be signed out in ${warningLeadTimeLabel} unless you continue.`}
        confirmLabel="Stay signed in"
        onClose={() => {
          setShowWarning(false);
          extendSession();
        }}
      />
    </>
  );
}
