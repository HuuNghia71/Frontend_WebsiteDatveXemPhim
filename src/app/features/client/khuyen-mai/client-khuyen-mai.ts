import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SanPham } from '../../../core/models/san-pham.model';
import { AuthService } from '../../../core/services/auth.service';
import {
  KhuyenMaiPublicItem,
  KhuyenMaiPublicService,
  PromoLockType,
} from '../../../core/services/khuyen-mai-public.service';
import { SanPhamService } from '../../../core/services/san-pham.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';

type VoucherFilter = 'all' | 'copyable' | 'locked' | 'PERCENT' | 'FIXED';
type GiftSort = 'featured' | 'price-asc' | 'price-desc';

export interface EvaluatedCopyStatus {
  canCopy: boolean;
  lockType: PromoLockType;
  badgeLabel: string;
  reason: string | null;
}

@Component({
  selector: 'app-client-khuyen-mai',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ClientTopbar],
  templateUrl: './client-khuyen-mai.html',
  styleUrl: './client-khuyen-mai.scss',
})
export class ClientKhuyenMai implements OnInit, OnDestroy {
  private readonly promoService = inject(KhuyenMaiPublicService);
  private readonly sanPhamService = inject(SanPhamService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly isLoading = signal(true);
  readonly vouchers = signal<KhuyenMaiPublicItem[]>([]);
  readonly giftProducts = signal<SanPham[]>([]);

  // Voucher controls
  readonly voucherFilter = signal<VoucherFilter>('all');
  readonly voucherSearch = signal('');
  readonly estimateOrder = signal<number>(250000);

  // Gift controls
  readonly giftSearch = signal('');
  readonly giftSort = signal<GiftSort>('featured');

  // Modals
  readonly selectedVoucher = signal<KhuyenMaiPublicItem | null>(null);
  readonly selectedGift = signal<SanPham | null>(null);

  // Copy & toast state
  readonly copiedCode = signal<string | null>(null);
  readonly toastMessage = signal('');
  readonly toastType = signal<'success' | 'warn'>('success');
  private copyTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastAuthState: boolean | null = null;

  readonly isClientLoggedIn = computed(() => !!this.authService.currentClient());

  readonly todayContextLabel = computed(() => {
    const now = new Date();
    const dowMap = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${dowMap[now.getDay()]}, ${dd}/${mm}/${now.getFullYear()}`;
  });

  readonly copyableVoucherCount = computed(
    () => this.vouchers().filter((v) => this.evaluateCopyStatus(v).canCopy).length
  );

  readonly lockedVoucherCount = computed(
    () => this.vouchers().filter((v) => !this.evaluateCopyStatus(v).canCopy).length
  );

  readonly filteredVouchers = computed(() => {
    const filter = this.voucherFilter();
    const q = this.voucherSearch().trim().toLowerCase();

    const matched = this.vouchers().filter((v) => {
      const status = this.evaluateCopyStatus(v);
      if (filter === 'copyable' && !status.canCopy) return false;
      if (filter === 'locked' && status.canCopy) return false;
      if (filter === 'PERCENT' && v.loaiGiamGia !== 'PERCENT') return false;
      if (filter === 'FIXED' && v.loaiGiamGia !== 'FIXED') return false;
      if (q) {
        const hay = `${v.maKhuyenMai} ${v.tenKhuyenMai} ${v.moTaDieuKien} ${v.nhanThuApDung ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Đưa các mã có thể sao chép lên trước để khách dễ nhìn thấy ngay
    return [...matched].sort((a, b) => {
      const ca = this.evaluateCopyStatus(a).canCopy ? 0 : 1;
      const cb = this.evaluateCopyStatus(b).canCopy ? 0 : 1;
      return ca - cb;
    });
  });

  readonly filteredGifts = computed(() => {
    const q = this.giftSearch().trim().toLowerCase();
    const sort = this.giftSort();

    const list = this.giftProducts().filter((p) => {
      if (!q) return true;
      const hay = `${p.tenSanPham} ${p.moTa ?? ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (sort === 'price-asc') {
      return [...list].sort((a, b) => a.donGia - b.donGia);
    }
    if (sort === 'price-desc') {
      return [...list].sort((a, b) => b.donGia - a.donGia);
    }
    return [...list].sort((a, b) => b.soLuongDaBan - a.soLuongDaBan || b.sanPhamId - a.sanPhamId);
  });

  constructor() {
    // Tự động tải lại danh sách mã (để server mở khóa/ẩn mã tương ứng) khi đăng nhập hoặc đăng xuất ngay trên trang
    effect(() => {
      const loggedIn = this.isClientLoggedIn();
      if (this.lastAuthState !== null && this.lastAuthState !== loggedIn) {
        this.reloadVouchersOnly();
      }
      this.lastAuthState = loggedIn;
    });
  }

  ngOnInit(): void {
    this.loadData();
  }

  ngOnDestroy(): void {
    if (this.copyTimer) clearTimeout(this.copyTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadData(): void {
    this.isLoading.set(true);

    forkJoin({
      vouchers: this.promoService.getPublicPromotions().pipe(catchError(() => of([]))),
      gifts: this.sanPhamService
        .getAllSanPhams(undefined, 'Qua uu dai', true)
        .pipe(catchError(() => of([]))),
    }).subscribe(({ vouchers, gifts }) => {
      this.vouchers.set(vouchers);
      this.giftProducts.set(gifts);
      this.isLoading.set(false);
    });
  }

  private reloadVouchersOnly(): void {
    this.promoService
      .getPublicPromotions()
      .pipe(catchError(() => of([])))
      .subscribe((vouchers) => this.vouchers.set(vouchers));
  }

  scrollToBlock(elementId: string): void {
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  evaluateCopyStatus(v: KhuyenMaiPublicItem): EvaluatedCopyStatus {
    // Ưu tiên kết quả kiểm tra thực tế từ Backend + đồng bộ trạng thái đăng nhập client
    if (v.trangThaiHienThi === 'SapDienRa' || v.loaiKhoa === 'UPCOMING') {
      return {
        canCopy: false,
        lockType: 'UPCOMING',
        badgeLabel: 'Chưa mở nhận mã',
        reason: v.lyDoKhoa || `Mã sẽ mở sao chép từ ngày ${this.formatDateVN(v.ngayBatDau)}.`,
      };
    }

    if ((v.chiDanhChoThanhVien && !this.isClientLoggedIn()) || v.loaiKhoa === 'LOGIN_REQUIRED') {
      return {
        canCopy: false,
        lockType: 'LOGIN_REQUIRED',
        badgeLabel: 'Yêu cầu đăng nhập',
        reason:
          v.lyDoKhoa ||
          'Ưu đãi dành riêng cho thành viên — hãy đăng nhập tài khoản để mở khóa & sao chép mã.',
      };
    }

    if (v.loaiKhoa === 'SPECIAL_DATE') {
      return {
        canCopy: false,
        lockType: 'SPECIAL_DATE',
        badgeLabel: `Chỉ ngày ${this.formatDateVN(v.ngayApDungDacBiet)}`,
        reason:
          v.lyDoKhoa ||
          `Mã sự kiện đặc biệt — chỉ được sao chép vào đúng ngày ${this.formatDateVN(v.ngayApDungDacBiet)}.`,
      };
    }

    if (v.loaiKhoa === 'WEEKDAY') {
      return {
        canCopy: false,
        lockType: 'WEEKDAY',
        badgeLabel: v.nhanThuApDung ? `Chỉ ${v.nhanThuApDung}` : 'Chưa đúng ngày áp dụng',
        reason:
          v.lyDoKhoa ||
          `Mã chỉ mở sao chép vào ${v.nhanThuApDung || 'ngày quy định'}.`,
      };
    }

    if (!v.coTheSaoChep) {
      return {
        canCopy: false,
        lockType: v.loaiKhoa,
        badgeLabel: 'Chưa đủ điều kiện',
        reason: v.lyDoKhoa || 'Mã hiện chưa đủ điều kiện sao chép.',
      };
    }

    return {
      canCopy: true,
      lockType: null,
      badgeLabel: 'Có thể sao chép',
      reason: null,
    };
  }

  copyCode(v: KhuyenMaiPublicItem): void {
    const status = this.evaluateCopyStatus(v);
    if (!status.canCopy) {
      this.showToast(status.reason || 'Mã hiện chưa đủ điều kiện sao chép.', 'warn');
      return;
    }

    const code = v.maKhuyenMai;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    this.copiedCode.set(code);
    this.showToast(`Đã sao chép mã ${code} — dán tại Bước 3 Thanh toán để giảm giá!`, 'success');
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      if (this.copiedCode() === code) this.copiedCode.set(null);
    }, 2400);
  }

  goToLoginToUnlock(): void {
    this.selectedVoucher.set(null);
    void this.router.navigate(['/dang-nhap'], {
      queryParams: { returnUrl: '/khuyen-mai' },
    });
  }

  computeSavings(v: KhuyenMaiPublicItem): { eligible: boolean; saving: number; missing: number } {
    const order = Math.max(0, Number(this.estimateOrder()) || 0);
    if (order < v.donHangToiThieu) {
      return { eligible: false, saving: 0, missing: v.donHangToiThieu - order };
    }
    let saving = 0;
    if (v.loaiGiamGia === 'PERCENT') {
      saving = Math.round((order * Math.min(v.giaTriGiam, 100)) / 100);
      if (v.giamToiDa && v.giamToiDa > 0 && saving > v.giamToiDa) {
        saving = v.giamToiDa;
      }
    } else {
      saving = Math.min(v.giaTriGiam, order);
    }
    return { eligible: true, saving: Math.min(saving, order), missing: 0 };
  }

  formatDiscountBig(v: KhuyenMaiPublicItem): string {
    if (v.loaiGiamGia === 'PERCENT') {
      const pct = Number(v.giaTriGiam) || 0;
      const clean = Number.isInteger(pct) ? pct.toString() : pct.toFixed(1);
      return `GIẢM ${clean}%`;
    }
    return `GIẢM ${this.formatCurrency(v.giaTriGiam)}đ`;
  }

  formatCurrency(val: number | null | undefined): string {
    const num = Math.round(Number(val) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  formatDateVN(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
      const parts = iso.slice(0, 10).split('-');
      return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
    }
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  getCountdownLabel(v: KhuyenMaiPublicItem): string {
    const now = Date.now();
    if (v.trangThaiHienThi === 'SapDienRa') {
      const days = Math.max(1, Math.ceil((new Date(v.ngayBatDau).getTime() - now) / 86400000));
      return `Mở sau ${days} ngày`;
    }
    const leftDays = Math.max(1, Math.ceil((new Date(v.ngayKetThuc).getTime() - now) / 86400000));
    return `Còn ${leftDays} ngày`;
  }

  private showToast(msg: string, type: 'success' | 'warn' = 'success'): void {
    this.toastMessage.set(msg);
    this.toastType.set(type);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3600);
  }
}
