import { API_BASE } from '../app.config';

let redirecting = false;

/** URL that starts the OIDC login and returns to {@code returnTo} afterwards. */
export function loginUrl(returnTo: string): string {
  return `${API_BASE}/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}

/** Full page navigation to the login – only once, even if several requests fail at the same time. */
export function redirectToLogin(location: Location = window.location): void {
  if (redirecting) return;
  redirecting = true;
  location.assign(loginUrl(location.pathname + location.search));
}
