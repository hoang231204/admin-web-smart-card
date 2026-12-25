import { useState, type FormEvent } from 'react';
import type { AuthUser } from '../types/admin';
import { BackendApiError, loginAdmin, notifyApiError, notifyApiSuccess } from '../services/api';
import { EyeIcon, EyeOffIcon, LockSolidIcon, UserSolidIcon } from '../components/Icons';

const REMEMBER_USER_KEY = 'ssc_admin_remember_username';

export function LoginPage({ onLoggedIn }: { onLoggedIn: (user: AuthUser) => void }) {
  const [username, setUsername] = useState(
    () => window.localStorage.getItem(REMEMBER_USER_KEY) ?? '',
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showForgotHint, setShowForgotHint] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const { user } = await loginAdmin(username, password);
      notifyApiSuccess(`Đăng nhập thành công (${user.username}).`);
      if (rememberMe) {
        window.localStorage.setItem(REMEMBER_USER_KEY, username.trim());
      } else {
        window.localStorage.removeItem(REMEMBER_USER_KEY);
      }
      onLoggedIn(user);
    } catch (err) {
      if (
        err instanceof BackendApiError &&
        (err.status === 401 ||
          err.code === 'INVALID_CREDENTIALS' ||
          err.code === 'UNAUTHORIZED')
      ) {
        const msg = 'Tên đăng nhập hoặc mật khẩu chưa chính xác!';
        setError(msg);
        notifyApiError(new Error(msg));
      } else {
        notifyApiError(err);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-container">
        <div className="login-avatar" aria-hidden="true">
          <UserSolidIcon className="login-avatar-icon" />
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-field">
            <span className="login-field-icon" aria-hidden="true">
              <UserSolidIcon />
            </span>
            <input
              type="text"
              required
              autoComplete="username"
              placeholder="Username"
              aria-label="Tên đăng nhập"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="login-field">
            <span className="login-field-icon" aria-hidden="true">
              <LockSolidIcon />
            </span>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              placeholder="Password"
              aria-label="Mật khẩu"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="login-eye-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPassword ? <EyeIcon /> : <EyeOffIcon />}
            </button>
          </div>

          <div className="login-options">
            <label className="login-remember">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <button
              type="button"
              className="login-forgot"
              onClick={() => setShowForgotHint((prev) => !prev)}
            >
              Forgot password?
            </button>
          </div>

          {showForgotHint && (
            <p className="login-hint">
              Liên hệ quản trị hệ thống để đặt lại mật khẩu tài khoản quản trị.
            </p>
          )}

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="login-submit" disabled={submitting}>
            {submitting ? 'LOGGING IN…' : 'LOGIN'}
          </button>

          <p className="login-meta">
            Smart Student Card Admin
          </p>
        </form>
      </div>
    </div>
  );
}
