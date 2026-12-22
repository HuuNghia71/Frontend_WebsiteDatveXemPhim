import { HttpInterceptorFn } from '@angular/common/http';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const isAdminEndpoint =
    req.url.includes('/admin/') ||
    req.url.includes('/auth/admin') ||
    req.url.includes('/upload');

  const adminToken = localStorage.getItem('access_token');
  const clientToken = localStorage.getItem('client_token');

  const token = isAdminEndpoint ? adminToken : clientToken || adminToken;

  if (token) {
    const authReq = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
    return next(authReq);
  }

  return next(req);
};
