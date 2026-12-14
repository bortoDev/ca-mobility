// Questo file serve per configurare l'applicazione, specificando 
// i provider dei servizi e le rotte che l'app utilizzerà.
// In questo modo, quando l'app viene avviata, Angular sa quali 
// servizi e rotte sono disponibili e come utilizzarli.

// ApplcationConfig è un'interfaccia che rappresenta la configurazione dell'applicazione, che include i provider dei servizi e le rotte
// provideZoneChangeDetection è una funzione che fornisce il servizio di rilevamento dei cambiamenti, che ci permette di aggiornare la vista quando i dati cambiano
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';

// provideRouter è una funzione che fornisce il servizio di routing, che ci permette di navigare tra le pagine dell'app
import { provideRouter } from '@angular/router';

// Importiamo le rotte definite in app.routes.ts
import { routes } from './app.routes';

// provideHttpClient è una funzione che fornisce il servizio HttpClient, che ci permette di fare richieste al server
// withInterceptors è una funzione che ci permette di aggiungere gli interceptor alle richieste HTTP
import { provideHttpClient, withInterceptors} from '@angular/common/http';

// Importiamo l'interceptor per aggiungere il token JWT alle richieste
import { jwtInterceptor } from './core/interceptors/jwt.interceptor'; 

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }), 
    provideRouter(routes),
    
    // Questo abilita le chiamate al server
    provideHttpClient(withInterceptors([jwtInterceptor]))
  ]
};
