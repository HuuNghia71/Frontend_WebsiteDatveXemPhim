import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, NgZone, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { GoogleAuthConfig } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import { GoogleAuthService } from '../../../core/services/google-auth.service';
import { PhimService } from '../../../core/services/phim.service';

type AuthPanelMode = 'login' | 'register' | 'forgot';

interface ReelFrameItem {
  title: string;
  poster: string;
}

const FALLBACK_POSTERS: ReelFrameItem[] = [
  {
    title: 'LẬT MẶT 7',
    poster:
      'https://lh3.googleusercontent.com/aida/ALJJyrA_tsISQQOaQyaUeHPiix1sgEJdCHQTyCOulmpWhmexbGRiBIZr8qnpzQ72-RJb86fJFj2HNNqUDM31AlxUJgWa1meh-x_2S7r2aNN_XSIjJ357R0mZ-o4XLO9xEh88YWacwfLQA7_oc5n59rSz4RHMbI-xzl2dGL6yK2_Q-jggrFsB3fiBpmeRk9EA9YSAkwFsCI7nBTHv27tqOEYJEu0NovXSqWxy6tj1kYHLqGD-ONTfycf1RpCi',
  },
  {
    title: 'DUNE: HÀNH TINH CÁT',
    poster:
      'https://lh3.googleusercontent.com/aida/ALJJyrCz18PsB4SeGSyfDvS_BNe8gkA6de-KO01H9cVHv0pV7mzrcaQlMGl3rgBlcVUqzqhL4ySF6RJR6M41k1LkwRrh_sidn9k9JKgxa8WT9mcJ2DKE0B4K3GWwd2D-qS7ZsKDcdEEKnbId8pVvQB41BTOd3d9TQ46UeGjT-jUc4Iv8jT8zABVDRAjiVZ3lDZA2utap5Bc-Xzl42pP-mqnU95g4OV2oIY84BogBhJpXDfbFtf-xaDA',
  },
  {
    title: 'MAI',
    poster:
      'https://lh3.googleusercontent.com/aida/ALJJyrDDt_DUxLIaIBJJP9P8yPRWdTw5fk5EDMh8k8D9jYsXv5E8f4snF60R9KMoRQynyQLFOUycFdQHtdRAEYb5N2fcgmuni05C3mJaY9YPg2U9oktTghKnttgaWSxOQnSoIHwUIddNDdTQkj1ap8edyiuX9uI8bTL0-g7bwPRcXQ4kSUTh-3We0kLs1tx9MKz0BfRg0pcybFUNDF5WcNwp5iLKzZgt6GhqfIACTF6pr97C1z7Kgw',
  },
];

@Component({
  selector: 'app-client-auth',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './client-auth.html',
  styleUrl: './client-auth.scss',
})
export class ClientAuth implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly googleAuthService = inject(GoogleAuthService);
  private readonly phimService = inject(PhimService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly ngZone = inject(NgZone);

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrAGT9lirma2xLlBUlcSVmDHIqtocNI0ScKIL37RrtwdbUkw938SE9SRr8WHfhP8u-mRVvHubaIYuk4ReJkTDibEKCfrnoNmCxT3uvYnzHPm76tt_sgFJGW658YCexNlV3gjk-mRBj6VoRCq_avaZboGecXAELdwlZK19WOkz_xiLrNrsuu9lISHIP_2wS2LDRC0_0LDv7O07owZtB0ieZ45fUhgM-SWBGgPNYcreL8Gijlx1OV3lKNWER4';
  readonly logoFailed = signal(false);

  // Active panel
  readonly panelMode = signal<AuthPanelMode>('login');
  readonly pageReady = signal(false);

  // Showcase posters loaded live from DB
  readonly reelFrames = signal<ReelFrameItem[]>(FALLBACK_POSTERS);
  readonly fannedPosters = computed<ReelFrameItem[]>(() => {
    const frames = this.reelFrames();
    if (frames.length >= 3) return frames.slice(0, 3);
    return FALLBACK_POSTERS;
  });
  readonly duplicatedReel = computed<ReelFrameItem[]>(() => {
    const base = this.reelFrames();
    const list = base.length >= 4 ? base : [...base, ...FALLBACK_POSTERS];
    return [...list, ...list];
  });

  // Login form
  readonly loginIdentifier = signal('');
  readonly loginPassword = signal('');
  readonly rememberMe = signal(true);
  readonly showLoginPassword = signal(false);

  // Register form
  readonly regName = signal('');
  readonly regPhone = signal('');
  readonly regEmail = signal('');
  readonly regPassword = signal('');
  readonly showRegPassword = signal(false);

  // Forgot form
  readonly forgotEmail = signal('');

  // Status
  readonly isSubmitting = signal(false);
  readonly isGoogleSubmitting = signal(false);
  readonly googleConfig = signal<GoogleAuthConfig>({ enabled: false, clientId: '' });
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  private returnUrl = '/';
  private navTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    const qReturn = this.route.snapshot.queryParamMap.get('returnUrl');
    if (qReturn && qReturn.startsWith('/')) {
      this.returnUrl = qReturn;
    }

    const qMode = this.route.snapshot.queryParamMap.get('mode');
    if (qMode === 'register' || qMode === 'forgot') {
      this.panelMode.set(qMode);
    }

    // Load live posters from DB for the Fanned Showcase & Rolling Film Reel
    this.phimService
      .getAll(undefined, 'Dang chieu', null, 1, 10)
      .pipe(catchError(() => of(null)))
      .subscribe((res) => {
        const withPosters = (res?.items ?? [])
          .filter((p) => !!p.poster?.trim())
          .map((p) => ({ title: p.tenPhim, poster: p.poster!.trim() }));
        if (withPosters.length >= 3) {
          this.reelFrames.set(withPosters);
        }
      });

    // Lấy cấu hình Google OAuth từ Backend và tải trước Google Identity Services SDK nếu đã cấu hình
    this.authService
      .getGoogleAuthConfig()
      .pipe(catchError(() => of<GoogleAuthConfig>({ enabled: false, clientId: '' })))
      .subscribe((cfg) => {
        this.googleConfig.set(cfg);
        if (cfg.enabled && cfg.clientId) {
          void this.googleAuthService.loadScript().catch(() => {});
        }
      });

    requestAnimationFrame(() => {
      this.pageReady.set(true);
    });
  }

  ngOnDestroy(): void {
    if (this.navTimer) clearTimeout(this.navTimer);
  }

  switchPanel(mode: AuthPanelMode): void {
    if (this.isSubmitting() || this.isGoogleSubmitting()) return;
    this.panelMode.set(mode);
    this.errorMessage.set('');
    this.successMessage.set('');
  }

  submitLogin(): void {
    if (this.isSubmitting()) return;

    const identifier = this.loginIdentifier().trim();
    const matKhau = this.loginPassword();

    if (!identifier || !matKhau) {
      this.errorMessage.set('Vui lòng nhập đầy đủ email / tên đăng nhập và mật khẩu.');
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.authService
      .loginUnified({
        identifier,
        matKhau,
        ghiNho: this.rememberMe(),
      })
      .subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          const isAdmin = (res.vaiTro || '').toLowerCase() === 'admin';
          this.successMessage.set(
            isAdmin
              ? `Chào mừng Quản trị viên ${res.tenDangNhap}! Đang vào trang quản trị...`
              : `Chào mừng ${res.hoTen || res.tenDangNhap} quay trở lại Aura Cinema!`
          );
          this.navTimer = setTimeout(() => {
            if (isAdmin) {
              void this.router.navigate(['/admin/dashboard']);
            } else {
              void this.router.navigateByUrl(this.returnUrl || '/');
            }
          }, 480);
        },
        error: (err: HttpErrorResponse) => {
          this.isSubmitting.set(false);
          this.errorMessage.set(this.extractError(err, 'Email hoặc mật khẩu không chính xác.'));
        },
      });
  }

  submitRegister(): void {
    if (this.isSubmitting()) return;

    const hoTen = this.regName().trim();
    const email = this.regEmail().trim();
    const soDienThoai = this.regPhone().trim();
    const matKhau = this.regPassword();

    if (hoTen.length < 2) {
      this.errorMessage.set('Vui lòng nhập họ và tên đầy đủ.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      this.errorMessage.set('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (soDienThoai && !/^(0|\+84)[35789]\d{8}$/.test(soDienThoai.replace(/[\s.-]/g, ''))) {
      this.errorMessage.set('Số điện thoại không hợp lệ (VD: 0901234567).');
      return;
    }
    if (matKhau.length < 6) {
      this.errorMessage.set('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.authService
      .registerCustomer({
        hoTen,
        email,
        soDienThoai: soDienThoai || null,
        matKhau,
      })
      .subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          this.successMessage.set(
            `Tạo tài khoản thành công! Xin chào ${res.hoTen} — đang chuyển về trang chủ...`
          );
          this.navTimer = setTimeout(() => {
            void this.router.navigateByUrl(this.returnUrl || '/');
          }, 550);
        },
        error: (err: HttpErrorResponse) => {
          this.isSubmitting.set(false);
          this.errorMessage.set(this.extractError(err, 'Không thể đăng ký tài khoản lúc này.'));
        },
      });
  }

  submitForgotPassword(): void {
    if (this.isSubmitting()) return;

    const email = this.forgotEmail().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      this.errorMessage.set('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.authService.forgotPassword(email).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        this.successMessage.set(res.message);
      },
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(this.extractError(err, 'Không thể gửi yêu cầu khôi phục mật khẩu.'));
      },
    });
  }

  async continueWithGoogle(): Promise<void> {
    if (this.isSubmitting() || this.isGoogleSubmitting()) return;

    this.errorMessage.set('');
    this.successMessage.set('');

    const cfg = this.googleConfig();
    if (!cfg.enabled || !cfg.clientId) {
      this.errorMessage.set(
        'Chưa cấu hình Google OAuth Client ID. Hãy dán GoogleAuth:ClientId vào file appsettings.json của Backend rồi khởi động lại Backend.'
      );
      return;
    }

    this.isGoogleSubmitting.set(true);

    try {
      const accessToken = await this.googleAuthService.requestAccessToken(cfg.clientId);

      this.ngZone.run(() => {
        this.authService.authenticateWithGoogle({ accessToken }).subscribe({
          next: (res) => {
            this.isGoogleSubmitting.set(false);
            const isAdmin = (res.vaiTro || '').toLowerCase() === 'admin';
            this.successMessage.set(
              res.isNewAccount
                ? `Đăng ký bằng Google thành công! Chào mừng ${res.hoTen} gia nhập Aura Cinema!`
                : isAdmin
                  ? `Chào mừng Quản trị viên ${res.tenDangNhap}! Đang vào trang quản trị...`
                  : `Đăng nhập Google thành công! Chào mừng ${res.hoTen} quay trở lại!`
            );

            this.navTimer = setTimeout(() => {
              if (isAdmin) {
                void this.router.navigate(['/admin/dashboard']);
              } else {
                void this.router.navigateByUrl(this.returnUrl || '/');
              }
            }, 520);
          },
          error: (err: HttpErrorResponse) => {
            this.isGoogleSubmitting.set(false);
            this.errorMessage.set(
              this.extractError(err, 'Không thể xác thực tài khoản Google lúc này.')
            );
          },
        });
      });
    } catch (err: unknown) {
      this.ngZone.run(() => {
        this.isGoogleSubmitting.set(false);
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'POPUP_CLOSED') {
          return;
        }
        this.errorMessage.set(msg || 'Không thể kết nối tới Google. Vui lòng thử lại.');
      });
    }
  }

  private extractError(err: HttpErrorResponse, fallback: string): string {
    if (typeof err?.error === 'object' && err?.error?.message) {
      return String(err.error.message);
    }
    if (typeof err?.error === 'string' && err.error.trim()) {
      return err.error.trim();
    }
    if (err.status === 0) {
      return 'Không kết nối được tới máy chủ Backend. Hãy kiểm tra Backend đã khởi động chưa.';
    }
    return fallback;
  }
}
