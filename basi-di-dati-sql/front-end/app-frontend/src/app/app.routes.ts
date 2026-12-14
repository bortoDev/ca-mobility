import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/pages/login/login.component';
import { DashboardMainComponent } from './features/dashboard/pages/dashboard-main/dashboard-main.component';
import { ApplicationNewComponent } from './features/applications/pages/application-new/application-new.component';
import { authGuard } from './core/guards/guards.component';
import { ApplicationDetailComponent } from './features/applications/pages/application-detail/application-detail.component';
import { InstitutionListComponent } from './features/institutions/pages/institution-list/institution-list.component';

export const routes: Routes = [
  // se l'indirizzo è la radice, reindirizza al login
  { path: '', redirectTo: 'login', pathMatch: 'full' },

  // se l'indirizzo è /login, mostra il LoginComponent
  { path: 'login', component: LoginComponent },

  // Dashboard
  { 
    path: 'dashboard', 
    component: DashboardMainComponent, 
    canActivate: [authGuard] 
  },

  // Nuova application
  {
    path: 'applications/new',
    component: ApplicationNewComponent,
    canActivate: [authGuard]
  },

  // Gestione istituzioni partner
  {
    path: 'institutions',
    component: InstitutionListComponent,
    canActivate: [authGuard]
  },

  // Dettaglio application
  {
    path: 'applications/:id', // i : indicno a Angular che id è un parametro dinamico
    component: ApplicationDetailComponent, 
    canActivate: [authGuard]
  },

  
  
  // Se l'utente scrive un URL a caso lo reindirizzo al login
  {
    path: '**',
    redirectTo: 'login',
    pathMatch: 'full'
  }
];
