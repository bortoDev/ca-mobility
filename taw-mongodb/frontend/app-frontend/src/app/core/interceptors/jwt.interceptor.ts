// Questo file è un interceptor che si occupa di aggiungere 
// il token JWT a tutte le richieste HTTP che partono dall'app

import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';


export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  // se la chiamata e di login va ignorata
  if(req.url.includes('/login')){
    return next(req);
  }
  
  const authService = inject(AuthService); // Inietto il servizio di autenticazione per poterlo usare nell'interceptor
  const token = authService.getToken();
  const router = inject(Router);

  //se il token esiste, clono la richiesta e aggiungo l'header
  if(token){
    req = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`
      }
    });
  }

  // Passo la richiesta modificata o non, al prossimo step
  // Uso .pipe per rimanere in ascolto
  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      // Se il server risponde con 401 non autorizzato
      if(error.status === 401){
        console.warn('Unauthorized, logging out...');

        // Cancello il token non piu valido
        localStorage.removeItem('jwt_token');

        // Reindirizzo alla pagina di login
        router.navigate(['/login']); 
      }

      // Rilancio l'errore 
      return throwError(() => error);
    })
  )
};
