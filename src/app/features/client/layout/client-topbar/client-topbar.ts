import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/services/auth.service';
import { ThemeService } from '../../../../core/services/theme.service';

export interface ClientNavItem {
  id: string;
  label: string;
  icon: string;
  route: string;
  fragment?: string;
  exact: boolean;
}

@Component({
  selector: 'app-client-topbar',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './client-topbar.html',
  styleUrl: './client-topbar.scss',
})
export class ClientTopbar {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  readonly themeService = inject(ThemeService);

  @Input() activeKey: 'home' | 'phim' | 'khuyen-mai' | 'tin-tuc' | 'gioi-thieu' = 'home';
  @Input() scrollMode = false;
  @Output() sectionSelect = new EventEmitter<string>();

  readonly mobileMenuOpen = signal(false);
  readonly logoFailed = signal(false);

  // Built-in Login Modal state (shared across all client pages)
  readonly showLoginModal = signal(false);
  readonly loginIdentifier = signal('');
  readonly loginPassword = signal('');
  readonly isLoggingIn = signal(false);
  readonly loginError = signal('');

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';

  readonly navItems: ClientNavItem[] = [
    { id: 'home', label: 'Trang chủ', icon: 'home', route: '/', exact: true },
    { id: 'phim', label: 'Phim', icon: 'movie', route: '/phim', exact: false },
    { id: 'khuyen-mai', label: 'Khuyến mãi', icon: 'local_offer', route: '/', fragment: 'khuyen-mai', exact: false },
    { id: 'tin-tuc', label: 'Tin tức', icon: 'newspaper', route: '/', fragment: 'tin-tuc', exact: false },
    { id: 'gioi-thieu', label: 'Giới thiệu', icon: 'info', route: '/', fragment: 'gioi-thieu', exact: false },
  ];

  get isAdminLoggedIn(): boolean {
    return this.authService.isAdminAuthenticated();
  }

  toggleTheme(): void {
    this.themeService.setDarkMode(!this.themeService.isDark());
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  onNavItemClick(item: ClientNavItem, event: Event): void {
    this.mobileMenuOpen.set(false);
    if (this.scrollMode && (item.id === 'home' || item.id === 'phim')) {
      event.preventDefault();
      this.sectionSelect.emit(item.id);
    }
  }

  onOpenLogin(): void {
    this.mobileMenuOpen.set(false);
    if (this.authService.isAdminAuthenticated()) {
      void this.router.navigate(['/admin/dashboard']);
      return;
    }
    this.loginError.set('');
    this.showLoginModal.set(true);
  }

  closeLoginModal(): void {
    if (this.isLoggingIn()) return;
    this.showLoginModal.set(false);
  }

  submitLogin(): void {
    const tenDangNhap = this.loginIdentifier().trim();
    const matKhau = this.loginPassword();

    if (!tenDangNhap || !matKhau) {
      this.loginError.set('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    this.isLoggingIn.set(true);
    this.loginError.set('');

    this.authService.loginAdmin({ tenDangNhap, matKhau }).subscribe({
      next: () => {
        this.isLoggingIn.set(false);
        this.showLoginModal.set(false);
        this.loginPassword.set('');
        void this.router.navigate(['/admin/dashboard']);
      },
      error: (err: HttpErrorResponse) => {
        this.isLoggingIn.set(false);
        const msg =
          typeof err.error === 'string' && err.error.trim()
            ? err.error
            : err.error?.message ||
              (err.status === 0
                ? 'Không kết nối được tới máy chủ Backend. Hãy kiểm tra Backend đã chạy chưa.'
                : 'Tên đăng nhập hoặc mật khẩu không đúng.');
        this.loginError.set(msg);
      },
    });
  }
}
