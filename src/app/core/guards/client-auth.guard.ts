import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const clientAuthGuard: CanActivateFn = (_route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isClientAuthenticated()) {
    return true;
  }

  return router.createUrlTree(['/dang-nhap'], {
    queryParams: { returnUrl: state.url || '/tai-khoan' },
  });
};
