import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { SanPham } from '../../../core/models/san-pham.model';
import {
  KhuyenMaiPublicItem,
  KhuyenMaiPublicService,
} from '../../../core/services/khuyen-mai-public.service';
import { SanPhamService } from '../../../core/services/san-pham.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';

type VoucherFilter = 'all' | 'active' | 'upcoming' | 'PERCENT' | 'FIXED';
type GiftSort = 'featured' | 'price-asc' | 'price-desc';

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
  private copyTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly activeVoucherCount = computed(
    () => this.vouchers().filter((v) => v.trangThaiHienThi === 'DangHoatDong').length
  );

  readonly upcomingVoucherCount = computed(
    () => this.vouchers().filter((v) => v.trangThaiHienThi === 'SapDienRa').length
  );

  readonly filteredVouchers = computed(() => {
    const filter = this.voucherFilter();
    const q = this.voucherSearch().trim().toLowerCase();

    return this.vouchers().filter((v) => {
      if (filter === 'active' && v.trangThaiHienThi !== 'DangHoatDong') return false;
      if (filter === 'upcoming' && v.trangThaiHienThi !== 'SapDienRa') return false;
      if (filter === 'PERCENT' && v.loaiGiamGia !== 'PERCENT') return false;
      if (filter === 'FIXED' && v.loaiGiamGia !== 'FIXED') return false;
      if (q) {
        const hay = `${v.maKhuyenMai} ${v.tenKhuyenMai} ${v.moTaDieuKien}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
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

  scrollToBlock(elementId: string): void {
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  copyCode(code: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    this.copiedCode.set(code);
    this.showToast(`Đã sao chép mã ${code} — dán tại Bước 3 Thanh toán để giảm giá!`);
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      if (this.copiedCode() === code) this.copiedCode.set(null);
    }, 2400);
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
    if (Number.isNaN(d.getTime())) return iso;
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

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3400);
  }
}
