import { Routes } from '@angular/router';
import { LandingComponent } from './pages/landing/landing.component';
import { LoginComponent } from './pages/login/login.component';
import { RegisterComponent } from './pages/register/register.component';

export const routes: Routes = [
  { path: '', component: LandingComponent },
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'calculadora', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    loadComponent: () => import('./pages/dashboard/dashboard.component').then(m => m.DashboardComponent),
    children: [
      {
        path: 'simulador',
        title: 'Simulador de riego | Flumen',
        loadComponent: () => import('./pages/dashboard/simulador/simulador-page.component').then(m => m.SimuladorPageComponent)
      },
      {
        path: 'clima',
        title: 'Clima agrícola | Flumen',
        loadComponent: () => import('./pages/dashboard/clima/clima-page.component').then(m => m.ClimaPageComponent)
      }
    ]
  },
  { path: '**', redirectTo: '' }
];
