import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import * as QRCode from 'qrcode';
import {
  KhachHangOrderItem,
  KhachHangProfile,
  KhachHangPromoItem,
  KhachHangReviewItem,
} from '../../../core/models/khach-hang-portal.model';
import { AuthService } from '../../../core/services/auth.service';
import { KhachHangPortalService } from '../../../core/services/khach-hang-portal.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';

type MemberTab = 'tickets' | 'profile' | 'reviews' | 'promos' | 'security';
type TicketFilter = 'upcoming' | 'watched' | 'cancelled';

@Component({
  selector: 'app-client-tai-khoan',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ClientTopbar],
  templateUrl: './client-tai-khoan.html',
  styleUrl: './client-tai-khoan.scss',
})
export class ClientTaiKhoan implements OnInit, OnDestroy {
  private readonly portalService = inject(KhachHangPortalService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Core loaded state
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly profile = signal<KhachHangProfile | null>(null);
  readonly orders = signal<KhachHangOrderItem[]>([]);
  readonly reviews = signal<KhachHangReviewItem[]>([]);
  readonly promos = signal<KhachHangPromoItem[]>([]);

  // Navigation & filter states
  readonly activeTab = signal<MemberTab>('tickets');
  readonly ticketFilter = signal<TicketFilter>('upcoming');
  readonly tabAnimKey = signal(0);
  readonly filterAnimKey = signal(0);
  readonly copiedPromoCode = signal<string | null>(null);

  // Profile form state
  readonly profHoTen = signal('');
  readonly profSoDienThoai = signal('');
  readonly profNgaySinh = signal('');
  readonly profGioiTinh = signal('Nam');
  readonly profDiaChi = signal('');
  readonly isSavingProfile = signal(false);
  readonly profileMsg = signal('');
  readonly profileError = signal('');

  // Password form state
  readonly oldPassword = signal('');
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');
  readonly showOldPw = signal(false);
  readonly showNewPw = signal(false);
  readonly showConfirmPw = signal(false);
  readonly isSavingPassword = signal(false);
  readonly passwordMsg = signal('');
  readonly passwordError = signal('');

  // Modals: E-Ticket QR, Cancel Confirm, Rate Movie
  readonly eticketOrder = signal<KhachHangOrderItem | null>(null);
  readonly eticketQrDataUrl = signal('');

  readonly cancelTarget = signal<KhachHangOrderItem | null>(null);
  readonly isCancelling = signal(false);

  readonly rateTarget = signal<{ phimId: number; tenPhim: string; poster: string | null } | null>(null);
  readonly rateStars = signal(5);
  readonly rateComment = signal('');
  readonly isSubmittingRate = signal(false);
  readonly rateError = signal('');

  readonly deletingReviewId = signal<number | null>(null);

  // Toast
  readonly toastMessage = signal('');
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  // Computed counts & filtered orders
  readonly upcomingCount = computed(
    () => this.orders().filter((o) => o.statusGroup === 'upcoming').length
  );
  readonly watchedCount = computed(
    () => this.orders().filter((o) => o.statusGroup === 'watched').length
  );
  readonly cancelledCount = computed(
    () => this.orders().filter((o) => o.statusGroup === 'cancelled').length
  );

  readonly filteredOrders = computed<KhachHangOrderItem[]>(() => {
    const f = this.ticketFilter();
    return this.orders().filter((o) => o.statusGroup === f);
  });

  readonly memberInitials = computed(() => {
    const name = (this.profile()?.hoTen || this.authService.currentClient()?.hoTen || 'AU').trim();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  });

  readonly tierSteps = [
    { key: 'Thành viên', label: 'Thành viên', min: 0 },
    { key: 'Hạng Bạc', label: 'Bạc', min: 50 },
    { key: 'Hạng Vàng', label: 'Vàng', min: 150 },
    { key: 'Hạng Kim Cương', label: 'Kim Cương', min: 300 },
  ];

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.eticketOrder()) {
      this.closeEticketModal();
    } else if (this.cancelTarget() && !this.isCancelling()) {
      this.cancelTarget.set(null);
    } else if (this.rateTarget() && !this.isSubmittingRate()) {
      this.rateTarget.set(null);
    }
  }

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    const tabParam = this.route.snapshot.queryParamMap.get('tab') as MemberTab | null;
    if (tabParam && ['tickets', 'profile', 'reviews', 'promos', 'security'].includes(tabParam)) {
      this.activeTab.set(tabParam);
    }

    this.loadOverview();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.copyTimer) clearTimeout(this.copyTimer);
  }

  loadOverview(): void {
    this.isLoading.set(true);
    this.errorMessage.set('');

    this.portalService.getOverview().subscribe({
      next: (data) => {
        this.isLoading.set(false);
        this.profile.set(data.profile);
        this.orders.set(data.orders);
        this.reviews.set(data.reviews);
        this.promos.set(data.promos);
        this.hydrateProfileForm(data.profile);

        // Nếu tab Sắp chiếu trống nhưng Đã xem có vé -> tự nhảy sang Đã xem cho tiện
        if (
          this.ticketFilter() === 'upcoming' &&
          data.orders.filter((o) => o.statusGroup === 'upcoming').length === 0 &&
          data.orders.filter((o) => o.statusGroup === 'watched').length > 0
        ) {
          this.ticketFilter.set('watched');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        if (err.status === 401) {
          this.authService.logoutClient();
          void this.router.navigate(['/dang-nhap'], {
            queryParams: { returnUrl: '/tai-khoan' },
          });
          return;
        }
        this.errorMessage.set(
          err?.error?.message || 'Không thể tải dữ liệu tài khoản thành viên. Vui lòng thử lại.'
        );
      },
    });
  }

  private hydrateProfileForm(p: KhachHangProfile): void {
    this.profHoTen.set(p.hoTen || '');
    this.profSoDienThoai.set(p.soDienThoai || '');
    this.profNgaySinh.set(p.ngaySinh ? p.ngaySinh.slice(0, 10) : '');
    this.profGioiTinh.set(p.gioiTinh || 'Nam');
    this.profDiaChi.set(p.diaChi || '');
  }

  // ==================== TABS & FILTERS ====================

  switchTab(tab: MemberTab): void {
    if (this.activeTab() === tab) return;
    this.activeTab.set(tab);
    this.tabAnimKey.update((k) => k + 1);
    this.profileMsg.set('');
    this.profileError.set('');
    this.passwordMsg.set('');
    this.passwordError.set('');
  }

  setTicketFilter(filter: TicketFilter): void {
    if (this.ticketFilter() === filter) return;
    this.ticketFilter.set(filter);
    this.filterAnimKey.update((k) => k + 1);
  }

  // ==================== E-TICKET QR MODAL ====================

  openEticketModal(order: KhachHangOrderItem): void {
    this.eticketOrder.set(order);
    this.eticketQrDataUrl.set('');

    const qrPayload =
      order.ves[0]?.maQr ||
      `AURA|${order.maDonHang}|${order.ves.map((v) => v.tenGhe).join(',')}`;

    QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 1,
      color: {
        dark: '#0b0f10',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (this.eticketOrder()?.donHangId === order.donHangId) {
          this.eticketQrDataUrl.set(url);
        }
      })
      .catch(() => {
        this.eticketQrDataUrl.set('');
      });
  }

  closeEticketModal(): void {
    this.eticketOrder.set(null);
    this.eticketQrDataUrl.set('');
  }

  // ==================== SELF CANCEL TICKET ====================

  openCancelModal(order: KhachHangOrderItem): void {
    if (!order.canCancel) {
      this.showToast(order.cancelBlockReason || 'Không thể hủy vé này.', 'error');
      return;
    }
    this.cancelTarget.set(order);
  }

  confirmCancelTicket(): void {
    const target = this.cancelTarget();
    if (!target || this.isCancelling()) return;

    this.isCancelling.set(true);
    this.portalService.cancelOwnOrder(target.donHangId).subscribe({
      next: () => {
        this.isCancelling.set(false);
        this.cancelTarget.set(null);
        this.showToast(
          `Đã hủy vé đơn #${target.maDonHang}. Ghế đã được mở lại trên sơ đồ rạp.`,
          'success'
        );
        this.loadOverview();
      },
      error: (err: HttpErrorResponse) => {
        this.isCancelling.set(false);
        this.cancelTarget.set(null);
        this.showToast(err?.error?.message || 'Không thể hủy vé lúc này.', 'error');
      },
    });
  }

  // ==================== RATE MOVIE ====================

  openRateModalFromOrder(order: KhachHangOrderItem): void {
    const existing = this.reviews().find((r) => r.phimId === order.phimId);
    this.rateTarget.set({
      phimId: order.phimId,
      tenPhim: order.tenPhim,
      poster: order.poster,
    });
    this.rateStars.set(existing?.soSao ?? 5);
    this.rateComment.set(existing?.noiDung ?? '');
    this.rateError.set('');
  }

  openEditReviewModal(review: KhachHangReviewItem): void {
    this.rateTarget.set({
      phimId: review.phimId,
      tenPhim: review.tenPhim,
      poster: review.poster,
    });
    this.rateStars.set(review.soSao);
    this.rateComment.set(review.noiDung);
    this.rateError.set('');
  }

  submitRateForm(): void {
    const target = this.rateTarget();
    if (!target || this.isSubmittingRate()) return;

    const comment = this.rateComment().trim();
    if (comment.length < 5) {
      this.rateError.set('Vui lòng nhập nhận xét tối thiểu 5 ký tự.');
      return;
    }

    this.isSubmittingRate.set(true);
    this.rateError.set('');

    this.portalService
      .upsertReview({
        phimId: target.phimId,
        soSao: this.rateStars(),
        noiDung: comment,
      })
      .subscribe({
        next: (saved) => {
          this.isSubmittingRate.set(false);
          this.rateTarget.set(null);

          // Cập nhật danh sách đánh giá + cờ daDanhGia trên orders
          this.reviews.update((list) => {
            const exists = list.some((r) => r.danhGiaId === saved.danhGiaId || r.phimId === saved.phimId);
            if (exists) {
              return list.map((r) => (r.phimId === saved.phimId ? saved : r));
            }
            return [saved, ...list];
          });

          this.orders.update((list) =>
            list.map((o) => (o.phimId === saved.phimId ? { ...o, daDanhGia: true } : o))
          );

          this.showToast(`Đã lưu đánh giá ${saved.soSao}★ cho phim "${saved.tenPhim}".`, 'success');
        },
        error: (err: HttpErrorResponse) => {
          this.isSubmittingRate.set(false);
          this.rateError.set(err?.error?.message || 'Không thể gửi đánh giá lúc này.');
        },
      });
  }

  deleteReview(review: KhachHangReviewItem): void {
    if (this.deletingReviewId() !== null) return;
    this.deletingReviewId.set(review.danhGiaId);

    this.portalService.deleteReview(review.danhGiaId).subscribe({
      next: () => {
        this.deletingReviewId.set(null);
        this.reviews.update((list) => list.filter((r) => r.danhGiaId !== review.danhGiaId));
        this.orders.update((list) =>
          list.map((o) => (o.phimId === review.phimId ? { ...o, daDanhGia: false } : o))
        );
        this.showToast(`Đã xóa đánh giá phim "${review.tenPhim}".`, 'success');
      },
      error: (err: HttpErrorResponse) => {
        this.deletingReviewId.set(null);
        this.showToast(err?.error?.message || 'Không thể xóa đánh giá.', 'error');
      },
    });
  }

  // ==================== PROFILE & PASSWORD ====================

  submitProfile(): void {
    if (this.isSavingProfile()) return;
    this.profileMsg.set('');
    this.profileError.set('');

    const hoTen = this.profHoTen().trim();
    if (hoTen.length < 2) {
      this.profileError.set('Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }

    this.isSavingProfile.set(true);
    this.portalService
      .updateProfile({
        hoTen,
        soDienThoai: this.profSoDienThoai().trim() || null,
        ngaySinh: this.profNgaySinh().trim() || null,
        gioiTinh: this.profGioiTinh().trim() || null,
        diaChi: this.profDiaChi().trim() || null,
      })
      .subscribe({
        next: (updatedProfile) => {
          this.isSavingProfile.set(false);
          this.profile.set(updatedProfile);
          this.hydrateProfileForm(updatedProfile);
          this.authService.updateStoredClientProfile({
            hoTen: updatedProfile.hoTen,
            soDienThoai: updatedProfile.soDienThoai,
          });
          this.profileMsg.set('Đã lưu thay đổi hồ sơ thành công.');
          this.showToast('Cập nhật hồ sơ cá nhân thành công!', 'success');
        },
        error: (err: HttpErrorResponse) => {
          this.isSavingProfile.set(false);
          this.profileError.set(err?.error?.message || 'Không thể lưu hồ sơ cá nhân.');
        },
      });
  }

  submitPassword(): void {
    if (this.isSavingPassword()) return;
    this.passwordMsg.set('');
    this.passwordError.set('');

    if (!this.oldPassword() || !this.newPassword() || !this.confirmPassword()) {
      this.passwordError.set('Vui lòng nhập đầy đủ các trường mật khẩu.');
      return;
    }
    if (this.newPassword().length < 6) {
      this.passwordError.set('Mật khẩu mới phải có tối thiểu 6 ký tự.');
      return;
    }
    if (this.newPassword() !== this.confirmPassword()) {
      this.passwordError.set('Xác nhận mật khẩu mới không khớp.');
      return;
    }

    this.isSavingPassword.set(true);
    this.portalService
      .changePassword({
        matKhauCu: this.oldPassword(),
        matKhauMoi: this.newPassword(),
        xacNhanMatKhauMoi: this.confirmPassword(),
      })
      .subscribe({
        next: (res) => {
          this.isSavingPassword.set(false);
          this.oldPassword.set('');
          this.newPassword.set('');
          this.confirmPassword.set('');
          this.passwordMsg.set(res.message || 'Đã cập nhật mật khẩu thành công.');
          this.showToast('Đổi mật khẩu thành công!', 'success');
        },
        error: (err: HttpErrorResponse) => {
          this.isSavingPassword.set(false);
          this.passwordError.set(err?.error?.message || 'Không thể đổi mật khẩu.');
        },
      });
  }

  readonly promoFilter = signal<'all' | 'copyable' | 'locked'>('all');

  readonly todayContextLabel = computed(() => {
    const now = new Date();
    const dowMap = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${dowMap[now.getDay()]}, ${dd}/${mm}/${now.getFullYear()}`;
  });

  readonly copyablePromosCount = computed(
    () => this.promos().filter((p) => p.coTheSaoChep !== false).length
  );

  readonly lockedPromosCount = computed(
    () => this.promos().filter((p) => p.coTheSaoChep === false).length
  );

  readonly filteredPromos = computed(() => {
    const f = this.promoFilter();
    const list = this.promos();
    if (f === 'copyable') return list.filter((p) => p.coTheSaoChep !== false);
    if (f === 'locked') return list.filter((p) => p.coTheSaoChep === false);
    return list;
  });

  copyPromoCode(km: KhachHangPromoItem): void {
    if (km.coTheSaoChep === false) {
      this.showToast(km.lyDoKhoa || 'Mã ưu đãi này hiện chưa đủ điều kiện sao chép.', 'error');
      return;
    }
    const code = km.maKhuyenMai;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    this.copiedPromoCode.set(code);
    this.showToast(`Đã sao chép mã ưu đãi ${code}!`, 'success');
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      if (this.copiedPromoCode() === code) {
        this.copiedPromoCode.set(null);
      }
    }, 2400);
  }

  getPromoLockBadge(km: KhachHangPromoItem): string {
    if (km.loaiKhoa === 'UPCOMING') return 'Chưa mở nhận mã';
    if (km.loaiKhoa === 'SPECIAL_DATE') return `Chỉ ngày ${this.formatDateOnlyVN(km.ngayApDungDacBiet)}`;
    if (km.loaiKhoa === 'WEEKDAY') return km.nhanThuApDung ? `Chỉ ${km.nhanThuApDung}` : 'Chưa đúng ngày';
    return 'Chưa đủ điều kiện';
  }

  logoutNow(): void {
    this.authService.logoutClient();
    void this.router.navigate(['/']);
  }

  // ==================== FORMATTERS ====================

  formatSeats(order: KhachHangOrderItem): string {
    return order.ves.map((v) => v.tenGhe).join(', ') || '—';
  }

  formatShowtime(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${hh}:${min} • ${dd}/${mm}/${yyyy}`;
  }

  formatDateOnlyVN(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  formatCurrency(value: number | null | undefined): string {
    const num = Math.round(Number(value) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  formatPromoDiscount(p: KhachHangPromoItem): string {
    const loai = (p.loaiGiamGia || '').toLowerCase();
    const isPercent = loai === 'percent' || loai.includes('phan') || loai.includes('%');
    return isPercent ? `Giảm ${Math.round(p.giaTriGiam)}%` : `Giảm ${this.formatCurrency(p.giaTriGiam)}đ`;
  }

  private showToast(message: string, type: 'success' | 'error' = 'success'): void {
    this.toastMessage.set(message);
    this.toastType.set(type);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3600);
  }
}
