import { useEffect } from 'react';
import './auth-pages.css';

export default function AuthLayout({ children }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('auth-lock');
    document.body.classList.add('auth-lock');
    return () => {
      root.classList.remove('auth-lock');
      document.body.classList.remove('auth-lock');
    };
  }, []);

  return (
    <div className="auth-page">
      <div className="auth-bg" aria-hidden>
        <div className="auth-bg-clouds" />
        <div className="auth-bg-rings">
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>

      <main className="auth-main">{children}</main>
    </div>
  );
}
