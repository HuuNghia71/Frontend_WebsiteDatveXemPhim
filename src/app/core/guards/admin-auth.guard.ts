import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const adminAuthGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAdminAuthenticated()) {
    return true;
  }

  return router.createUrlTree(['/admin/login']);
};

export const guestAdminGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAdminAuthenticated()) {
    return router.createUrlTree(['/admin/dashboard']);
  }

  return true;
};
