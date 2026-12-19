import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { ApiService } from './api.service';
import { AdminLoginRequest, AdminLoginResponse, AdminProfile } from '../models/auth.model';

const TOKEN_KEY = 'access_token';
const EXPIRES_KEY = 'token_expires_at';
const ADMIN_INFO_KEY = 'admin_info';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly currentAdmin = signal<AdminProfile | null>(this.loadStoredAdmin());

  loginAdmin(payload: AdminLoginRequest): Observable<AdminLoginResponse> {
    return this.api.post<AdminLoginResponse>('auth/admin/login', payload).pipe(
      tap((res) => {
        const profile: AdminProfile = {
          taiKhoanId: res.taiKhoanId,
          tenDangNhap: res.tenDangNhap,
          email: res.email,
          vaiTro: res.vaiTro,
        };

        localStorage.setItem(TOKEN_KEY, res.accessToken);
        localStorage.setItem(EXPIRES_KEY, res.expiresAt);
        localStorage.setItem(ADMIN_INFO_KEY, JSON.stringify(profile));
        this.currentAdmin.set(profile);
      })
    );
  }

  getAdminProfile(): Observable<AdminProfile> {
    return this.api.get<AdminProfile>('auth/admin/me').pipe(
      tap((profile) => {
        localStorage.setItem(ADMIN_INFO_KEY, JSON.stringify(profile));
        this.currentAdmin.set(profile);
      })
    );
  }

  isAdminAuthenticated(): boolean {
    const token = localStorage.getItem(TOKEN_KEY);
    const expiresAt = localStorage.getItem(EXPIRES_KEY);
    const admin = this.currentAdmin();

    if (!token || !admin || admin.vaiTro.toLowerCase() !== 'admin') {
      return false;
    }

    if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
      this.clearSession();
      return false;
    }

    return true;
  }

  logout(): void {
    this.clearSession();
    void this.router.navigate(['/admin/login']);
  }

  private clearSession(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EXPIRES_KEY);
    localStorage.removeItem(ADMIN_INFO_KEY);
    this.currentAdmin.set(null);
  }

  private loadStoredAdmin(): AdminProfile | null {
    try {
      const raw = localStorage.getItem(ADMIN_INFO_KEY);
      return raw ? (JSON.parse(raw) as AdminProfile) : null;
    } catch {
      return null;
    }
  }
}
