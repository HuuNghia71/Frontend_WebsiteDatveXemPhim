import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import {
  AdminLoginRequest,
  AdminLoginResponse,
  AdminProfile,
  AuthLoginRequest,
  AuthLoginResponse,
  ClientUserProfile,
  CustomerRegisterRequest,
  GoogleAuthConfig,
  GoogleAuthRequest,
} from '../models/auth.model';
import { ApiService } from './api.service';

const TOKEN_KEY = 'access_token';
const EXPIRES_KEY = 'token_expires_at';
const ADMIN_INFO_KEY = 'admin_info';

const CLIENT_TOKEN_KEY = 'client_token';
const CLIENT_EXPIRES_KEY = 'client_token_expires_at';
const CLIENT_USER_KEY = 'client_user';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  readonly currentAdmin = signal<AdminProfile | null>(this.loadStoredAdmin());
  readonly currentClient = signal<ClientUserProfile | null>(this.loadStoredClient());

  // ==================== ADMIN AUTH ====================

  loginAdmin(payload: AdminLoginRequest): Observable<AdminLoginResponse> {
    return this.api.post<AdminLoginResponse>('auth/admin/login', payload).pipe(
      tap((res) => {
        this.persistAdminSession(res);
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
    void this.router.navigate(['/dang-nhap']);
  }

  // ==================== UNIFIED & CUSTOMER AUTH ====================

  loginUnified(payload: AuthLoginRequest): Observable<AuthLoginResponse> {
    return this.api.post<AuthLoginResponse>('auth/login', payload).pipe(
      tap((res) => {
        if ((res.vaiTro || '').toLowerCase() === 'admin') {
          this.persistAdminSession({
            accessToken: res.accessToken,
            expiresAt: res.expiresAt,
            taiKhoanId: res.taiKhoanId,
            tenDangNhap: res.tenDangNhap,
            email: res.email,
            vaiTro: res.vaiTro,
          });
        } else {
          this.persistClientSession(res);
        }
      })
    );
  }

  registerCustomer(payload: CustomerRegisterRequest): Observable<AuthLoginResponse> {
    return this.api.post<AuthLoginResponse>('auth/register', payload).pipe(
      tap((res) => {
        this.persistClientSession(res);
      })
    );
  }

  getGoogleAuthConfig(): Observable<GoogleAuthConfig> {
    return this.api.get<GoogleAuthConfig>('auth/google/config');
  }

  authenticateWithGoogle(payload: GoogleAuthRequest): Observable<AuthLoginResponse> {
    return this.api.post<AuthLoginResponse>('auth/google', payload).pipe(
      tap((res) => {
        if ((res.vaiTro || '').toLowerCase() === 'admin') {
          this.persistAdminSession({
            accessToken: res.accessToken,
            expiresAt: res.expiresAt,
            taiKhoanId: res.taiKhoanId,
            tenDangNhap: res.tenDangNhap,
            email: res.email,
            vaiTro: res.vaiTro,
          });
        } else {
          this.persistClientSession(res);
        }
      })
    );
  }

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.api.post<{ message: string }>('auth/forgot-password', { email });
  }

  isClientAuthenticated(): boolean {
    const token = localStorage.getItem(CLIENT_TOKEN_KEY);
    const expiresAt = localStorage.getItem(CLIENT_EXPIRES_KEY);
    const user = this.currentClient();

    if (!token || !user) {
      return false;
    }

    if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
      this.clearClientSession();
      return false;
    }

    return true;
  }

  logoutClient(): void {
    this.clearClientSession();
  }

  updateStoredClientProfile(partial: { hoTen?: string; soDienThoai?: string | null }): void {
    const current = this.currentClient();
    if (!current) return;
    const updated: ClientUserProfile = {
      ...current,
      hoTen: partial.hoTen !== undefined ? partial.hoTen : current.hoTen,
      soDienThoai: partial.soDienThoai !== undefined ? partial.soDienThoai : current.soDienThoai,
    };
    localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(updated));
    this.currentClient.set(updated);
  }

  // ==================== STORAGE HELPERS ====================

  private persistAdminSession(res: AdminLoginResponse): void {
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
  }

  private persistClientSession(res: AuthLoginResponse): void {
    const profile: ClientUserProfile = {
      taiKhoanId: res.taiKhoanId,
      khachHangId: res.khachHangId ?? null,
      tenDangNhap: res.tenDangNhap,
      hoTen: res.hoTen || res.tenDangNhap,
      soDienThoai: res.soDienThoai ?? null,
      email: res.email,
      vaiTro: res.vaiTro,
    };

    localStorage.setItem(CLIENT_TOKEN_KEY, res.accessToken);
    localStorage.setItem(CLIENT_EXPIRES_KEY, res.expiresAt);
    localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(profile));
    this.currentClient.set(profile);
  }

  private clearSession(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EXPIRES_KEY);
    localStorage.removeItem(ADMIN_INFO_KEY);
    this.currentAdmin.set(null);
  }

  private clearClientSession(): void {
    localStorage.removeItem(CLIENT_TOKEN_KEY);
    localStorage.removeItem(CLIENT_EXPIRES_KEY);
    localStorage.removeItem(CLIENT_USER_KEY);
    this.currentClient.set(null);
  }

  private loadStoredAdmin(): AdminProfile | null {
    try {
      const raw = localStorage.getItem(ADMIN_INFO_KEY);
      return raw ? (JSON.parse(raw) as AdminProfile) : null;
    } catch {
      return null;
    }
  }

  private loadStoredClient(): ClientUserProfile | null {
    try {
      const raw = localStorage.getItem(CLIENT_USER_KEY);
      if (!raw) return null;
      const expiresAt = localStorage.getItem(CLIENT_EXPIRES_KEY);
      if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
        localStorage.removeItem(CLIENT_TOKEN_KEY);
        localStorage.removeItem(CLIENT_EXPIRES_KEY);
        localStorage.removeItem(CLIENT_USER_KEY);
        return null;
      }
      return JSON.parse(raw) as ClientUserProfile;
    } catch {
      return null;
    }
  }
}
