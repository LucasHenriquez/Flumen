import { registerLocaleData } from '@angular/common';
import localeCl from '@angular/common/locales/es-CL';
import { ApplicationConfig, LOCALE_ID } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideHttpClient, withFetch } from '@angular/common/http';

registerLocaleData(localeCl);

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: LOCALE_ID, useValue: 'es-CL' },
    provideRouter(routes),
    provideHttpClient(withFetch())
  ]
};
