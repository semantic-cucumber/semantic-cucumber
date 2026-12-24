import { provideZoneChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { DEMO_BACKEND } from './demo-mode';
import { installDemoBackend } from '../../common/src/demo/install';

if (DEMO_BACKEND) installDemoBackend();

void bootstrapApplication(AppComponent, {
  providers: [provideZoneChangeDetection(), provideRouter(routes, withComponentInputBinding())],
});
