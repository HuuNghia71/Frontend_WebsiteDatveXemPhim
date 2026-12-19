import { Routes } from '@angular/router';
import { adminAuthGuard, guestAdminGuard } from './core/guards/admin-auth.guard';
import { AdminDashboard } from './features/admin/dashboard/admin-dashboard';
import { AdminLogin } from './features/admin/login/admin-login';

export const routes: Routes = [
  {
    path: 'admin/login',
    component: AdminLogin,
    canActivate: [guestAdminGuard],
  },
  {
    path: 'admin/dashboard',
    component: AdminDashboard,
    canActivate: [adminAuthGuard],
  },
  {
    path: '',
    redirectTo: 'admin/login',
    pathMatch: 'full',
  },
  {
    path: '**',
    redirectTo: 'admin/login',
  },
];
