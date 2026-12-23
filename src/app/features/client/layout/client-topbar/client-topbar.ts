import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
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
  imports: [CommonModule, RouterLink],
  templateUrl: './client-topbar.html',
  styleUrl: './client-topbar.scss',
})
export class ClientTopbar {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  readonly themeService = inject(ThemeService);

  @Input() activeKey: 'home' | 'phim' | 'khuyen-mai' | 'tin-tuc' | 'gioi-thieu' | 'tai-khoan' = 'home';
  @Input() scrollMode = false;
  @Output() sectionSelect = new EventEmitter<string>();

  readonly mobileMenuOpen = signal(false);
  readonly logoFailed = signal(false);

  readonly currentClient = this.authService.currentClient;
  readonly clientDisplayName = computed(() => {
    const u = this.currentClient();
    if (!u) return '';
    const full = (u.hoTen || u.tenDangNhap || '').trim();
    const parts = full.split(/\s+/);
    return parts.length > 2 ? parts.slice(-2).join(' ') : full;
  });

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

  get isClientLoggedIn(): boolean {
    return this.authService.isClientAuthenticated();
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
    const currentUrl = this.router.url;
    void this.router.navigate(['/dang-nhap'], {
      queryParams: currentUrl && !currentUrl.startsWith('/dang-nhap') ? { returnUrl: currentUrl } : undefined,
    });
  }

  onClientLogout(): void {
    this.mobileMenuOpen.set(false);
    this.authService.logoutClient();
    if (this.router.url.startsWith('/tai-khoan')) {
      void this.router.navigate(['/']);
    }
  }
}
