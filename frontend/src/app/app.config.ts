import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { authInterceptor } from './auth/auth.interceptor';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideApi } from './api/provide-api'; // not the barrel: it would pull every API service into the main bundle
import { routes } from './app.routes';

export const API_BASE = '/api/v1';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withXhr(), // XHR: fetch cannot report upload progress
      withInterceptors([authInterceptor])),
    provideApi(API_BASE),
    provideRouter(routes, withComponentInputBinding()),
    // index.html loads the Material Symbols font
    provideAppInitializer(() => {
      inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined');
    }),
  ],
};
