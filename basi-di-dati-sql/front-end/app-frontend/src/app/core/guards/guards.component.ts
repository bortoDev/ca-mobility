import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  // Se c'è un token nel localStorage lascia passare, altrimenti rimanda al login
  if (authService.getToken()) {
    return true;
  }

  router.navigate(['/login']);
  return false;
};