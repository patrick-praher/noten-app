import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { MatIconRegistry } from '@angular/material/icon';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { authInterceptor } from './auth/auth.interceptor';
import { offlineInterceptor } from './shared/offline.interceptor';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideApi } from './api/provide-api'; // not the barrel: it would pull every API service into the main bundle
import { routes } from './app.routes';

export const API_BASE = '/api/v1';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withXhr(), // XHR: fetch cannot report upload progress
      withInterceptors([authInterceptor, offlineInterceptor])),
    provideApi(API_BASE),
    provideRouter(routes, withComponentInputBinding()),
    // app shell offline and installable; registered once the app is idle so it does not slow the start
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
    // index.html loads the Material Symbols font
    provideAppInitializer(() => {
      inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined');
    }),
  ],
};
