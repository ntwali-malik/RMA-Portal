import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { clearStoredToken, getStoredToken } from '../auth/authStorage';
import {
  isSessionProtectedPath,
  SESSION_IDLE_MS,
  SESSION_IDLE_WARNING_MS,
} from '../auth/sessionTimeoutConfig';

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click', 'wheel', 'focus'];
const ACTIVITY_THROTTLE_MS = 1000;

export function useIdleSessionTimeout({ onWarningChange, onTimeout } = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const idleTimerRef = useRef(null);
  const warningTimerRef = useRef(null);
  const lastActivityRef = useRef(Date.now());

  const clearTimers = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
  }, []);

  const forceLogout = useCallback(() => {
    clearTimers();
    onWarningChange?.(false);
    if (!getStoredToken()) return;
    clearStoredToken();
    onTimeout?.();
    navigate('/login', { replace: true, state: { sessionExpired: true } });
  }, [clearTimers, navigate, onTimeout, onWarningChange]);

  const scheduleTimers = useCallback(() => {
    clearTimers();
    if (!getStoredToken()) return;
    if (!isSessionProtectedPath(location.pathname)) return;

    const warnDelay = Math.max(0, SESSION_IDLE_MS - SESSION_IDLE_WARNING_MS);
    if (warnDelay > 0 && SESSION_IDLE_WARNING_MS > 0) {
      warningTimerRef.current = setTimeout(() => {
        onWarningChange?.(true);
      }, warnDelay);
    }

    idleTimerRef.current = setTimeout(forceLogout, SESSION_IDLE_MS);
  }, [clearTimers, forceLogout, location.pathname, onWarningChange]);

  const extendSession = useCallback(() => {
    lastActivityRef.current = Date.now();
    onWarningChange?.(false);
    scheduleTimers();
  }, [onWarningChange, scheduleTimers]);

  const registerActivity = useCallback(() => {
    const now = Date.now();
    if (now - lastActivityRef.current < ACTIVITY_THROTTLE_MS) return;
    extendSession();
  }, [extendSession]);

  useEffect(() => {
    if (!getStoredToken() || !isSessionProtectedPath(location.pathname)) {
      clearTimers();
      onWarningChange?.(false);
      return undefined;
    }

    lastActivityRef.current = Date.now();
    scheduleTimers();

    ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, registerActivity, { passive: true });
    });

    function onVisibilityChange() {
      if (document.visibilityState !== 'visible') return;
      const idleFor = Date.now() - lastActivityRef.current;
      if (idleFor >= SESSION_IDLE_MS) {
        forceLogout();
        return;
      }
      registerActivity();
    }

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearTimers();
      ACTIVITY_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, registerActivity);
      });
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    clearTimers,
    forceLogout,
    location.pathname,
    onWarningChange,
    registerActivity,
    scheduleTimers,
  ]);

  return { extendSession };
}
