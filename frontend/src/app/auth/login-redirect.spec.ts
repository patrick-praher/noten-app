import { loginUrl, redirectToLogin } from './login-redirect';

describe('login redirect', () => {
  it('encodes the path to return to', () => {
    expect(loginUrl('/pieces/1/play?x=1')).toBe('/api/v1/auth/login?returnTo=%2Fpieces%2F1%2Fplay%3Fx%3D1');
  });

  it('navigates only once when several requests fail', () => {
    const assign = vi.fn();
    const location = { pathname: '/pieces/7', search: '', assign } as unknown as Location;
    redirectToLogin(location);
    redirectToLogin(location);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('/api/v1/auth/login?returnTo=%2Fpieces%2F7');
  });
});
