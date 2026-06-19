import { Link } from 'react-router-dom';
import { AUTH_LOGO_SRC } from './authLogo';

export default function AuthSplitShell({ mode, title, icon, children }) {
  const isLogin = mode === 'login';

  return (
    <section className={`auth-split auth-split--${mode}`} aria-label={title}>
      <aside className="auth-split-nav">
        <div className="auth-split-pattern" aria-hidden="true" />
        <nav className="auth-split-tabs" aria-label="Authentication">
          <Link
            to="/signup"
            className={`auth-split-tab${!isLogin ? ' auth-split-tab--active' : ''}`}
          >
            Sign up
          </Link>
          <Link
            to="/login"
            className={`auth-split-tab${isLogin ? ' auth-split-tab--active' : ''}`}
          >
            Login
          </Link>
        </nav>
        <div className="auth-split-brand">
          <img
            src={AUTH_LOGO_SRC}
            alt="Rwanda Mining Association"
            className="auth-split-logo"
            width={120}
            height={44}
            decoding="async"
          />
        </div>
      </aside>

      <div className="auth-split-form">
        <header className="auth-split-head">
          <div className="auth-split-head-icon" aria-hidden="true">
            {icon}
          </div>
          <h2>{title}</h2>
        </header>
        {children}
      </div>
    </section>
  );
}
