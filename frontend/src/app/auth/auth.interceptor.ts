import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, NEVER, throwError } from 'rxjs';
import { API_BASE } from '../app.config';
import { redirectToLogin } from './login-redirect';

/** Status Quarkus answers for XHR calls without a valid session (instead of redirecting to the provider). */
export const LOGIN_REQUIRED = 499;

/**
 * Marks API calls as XHR so the backend answers 499 instead of an OIDC redirect, and starts the
 * login when the session is missing or expired.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_BASE)) return next(req);
  return next(req.clone({ setHeaders: { 'X-Requested-With': 'JavaScript' } })).pipe(
    catchError((e: HttpErrorResponse) => {
      if (e.status === LOGIN_REQUIRED || e.status === 401) {
        redirectToLogin();
        return NEVER; // the page is about to navigate away – no error messages
      }
      return throwError(() => e);
    }),
  );
};
