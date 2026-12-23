import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AdminPaymentChannelBreakdown,
  AdminThanhToanItem,
  AdminThanhToanSummary,
} from '../../../core/models/thanh-toan-admin.model';
import { ThanhToanAdminService } from '../../../core/services/thanh-toan-admin.service';

type PaymentStatusTab = 'all' | 'success' | 'refunded' | 'pending' | 'failed';
type ChannelFilter = 'all' | 'momo' | 'zalopay' | 'atm' | 'card';

@Component({
  selector: 'app-admin-thanh-toan',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-thanh-toan.html',
  styleUrl: './admin-thanh-toan.scss',
})
export class AdminThanhToan implements OnInit, OnDestroy {
  private readonly service = inject(ThanhToanAdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  // Raw server data
  readonly allItems = signal<AdminThanhToanItem[]>([]);
  readonly serverSummary = signal<AdminThanhToanSummary>({
    tongGiaoDich: 0,
    soGiaoDichHomNay: 0,
    doanhThuHomNay: 0,
    soGiaoDichThanhCong: 0,
    soGiaoDichHoanTien: 0,
    soGiaoDichChoXuLy: 0,
    soGiaoDichThatBai: 0,
    soGiaoDichLech: 0,
    tongThuThucTe: 0,
    tongTienVeThucThu: 0,
    tongTienBapNuocThucThu: 0,
    tongTienGiamGia: 0,
    tongHoanTien: 0,
  });

  // Filters
  readonly activeStatus = signal<PaymentStatusTab>('all');
  readonly activeChannel = signal<ChannelFilter>('all');
  readonly searchQuery = signal('');
  readonly fromDate = signal('');
  readonly toDate = signal('');
  readonly onlyDiscrepancies = signal(false);

  // UI States
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly selectedItem = signal<AdminThanhToanItem | null>(null);

  // Toast
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly filteredItems = computed<AdminThanhToanItem[]>(() => {
    const status = this.activeStatus();
    const channel = this.activeChannel();
    const q = this.searchQuery().trim().replace(/^#/, '').toLowerCase();
    const from = this.fromDate().trim();
    const to = this.toDate().trim();
    const onlyDiff = this.onlyDiscrepancies();

    return this.allItems().filter((x) => {
      if (status === 'success' && !this.isSuccess(x.trangThaiGiaoDich)) return false;
      if (status === 'refunded' && !this.isRefunded(x.trangThaiGiaoDich)) return false;
      if (status === 'pending' && !this.isPending(x.trangThaiGiaoDich)) return false;
      if (status === 'failed' && !this.isFailed(x.trangThaiGiaoDich)) return false;

      if (channel !== 'all' && this.channelKey(x.phuongThuc) !== channel) return false;

      if (onlyDiff && x.trangThaiDoiSoat === 'KHOP') return false;

      const dateIso = (x.ngayThanhToan || x.ngayDat || '').slice(0, 10);
      if (from && (!dateIso || dateIso < from)) return false;
      if (to && (!dateIso || dateIso > to)) return false;

      if (!q) return true;
      return (
        x.maGiaoDich.toLowerCase().includes(q) ||
        x.maDonHang.toLowerCase().includes(q) ||
        x.hoTenKhach.toLowerCase().includes(q) ||
        x.soDienThoai.toLowerCase().includes(q) ||
        x.email.toLowerCase().includes(q) ||
        x.tenPhim.toLowerCase().includes(q) ||
        x.phuongThuc.toLowerCase().includes(q) ||
        x.danhSachGhe.toLowerCase().includes(q)
      );
    });
  });

  // Live recalculated accounting summary matching current filtered rows
  readonly liveSummary = computed<AdminThanhToanSummary>(() => {
    const list = this.filteredItems();
    const succ = list.filter((x) => this.isSuccess(x.trangThaiGiaoDich));
    const refd = list.filter((x) => this.isRefunded(x.trangThaiGiaoDich));
    const pend = list.filter((x) => this.isPending(x.trangThaiGiaoDich));
    const fail = list.filter((x) => this.isFailed(x.trangThaiGiaoDich));

    return {
      tongGiaoDich: list.length,
      soGiaoDichHomNay: this.serverSummary().soGiaoDichHomNay,
      doanhThuHomNay: this.serverSummary().doanhThuHomNay,
      soGiaoDichThanhCong: succ.length,
      soGiaoDichHoanTien: refd.length,
      soGiaoDichChoXuLy: pend.length,
      soGiaoDichThatBai: fail.length,
      soGiaoDichLech: list.filter((x) => x.trangThaiDoiSoat !== 'KHOP').length,
      tongThuThucTe: succ.reduce((s, x) => s + x.soTienGiaoDich, 0),
      tongTienVeThucThu: succ.reduce((s, x) => s + x.tongTienVe, 0),
      tongTienBapNuocThucThu: succ.reduce((s, x) => s + x.tongTienSanPham, 0),
      tongTienGiamGia: succ.reduce((s, x) => s + x.tienGiam, 0),
      tongHoanTien: refd.reduce((s, x) => s + x.soTienGiaoDich, 0),
    };
  });

  // Live channel breakdown across current date/search filter
  readonly liveChannels = computed<AdminPaymentChannelBreakdown[]>(() => {
    const list = this.filteredItems();
    const totalSuccess = this.liveSummary().tongThuThucTe;

    const groups = new Map<string, AdminThanhToanItem[]>();
    for (const item of list) {
      const key = item.phuongThuc || 'Khác';
      const arr = groups.get(key) ?? [];
      arr.push(item);
      groups.set(key, arr);
    }

    const result: AdminPaymentChannelBreakdown[] = [];
    for (const [phuongThuc, items] of groups.entries()) {
      const succ = items.filter((x) => this.isSuccess(x.trangThaiGiaoDich));
      const refd = items.filter((x) => this.isRefunded(x.trangThaiGiaoDich));
      const succSum = succ.reduce((s, x) => s + x.soTienGiaoDich, 0);
      result.push({
        phuongThuc,
        soGiaoDichThanhCong: succ.length,
        tongThuThanhCong: succSum,
        soGiaoDichHoanTien: refd.length,
        tongHoanTien: refd.reduce((s, x) => s + x.soTienGiaoDich, 0),
        tyTrongPhanTram: totalSuccess > 0 ? Math.round((succSum * 1000) / totalSuccess) / 10 : 0,
      });
    }

    return result.sort((a, b) => b.tongThuThanhCong - a.tongThuThanhCong);
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedItem()) {
      this.selectedItem.set(null);
    }
  }

  ngOnInit(): void {
    const searchParam = this.route.snapshot.queryParamMap.get('search');
    if (searchParam) {
      this.searchQuery.set(searchParam);
    }
    this.loadData(!!searchParam);
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadData(autoOpenSingleMatch = false): void {
    this.isLoading.set(true);
    this.errorMessage.set('');

    this.service.getReconciliation().subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.serverSummary.set(res.summary);
        this.allItems.set(res.items);

        if (autoOpenSingleMatch && this.filteredItems().length === 1) {
          this.selectedItem.set(this.filteredItems()[0]);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          err?.error?.message || 'Không thể tải dữ liệu thanh toán & đối soát từ Backend.'
        );
      },
    });
  }

  // ==================== FILTER & QUICK PRESETS ====================

  applyTodayPreset(): void {
    const today = this.getLocalIsoDate();
    this.fromDate.set(today);
    this.toDate.set(today);
  }

  applyLast7DaysPreset(): void {
    const today = new Date();
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    this.fromDate.set(this.getLocalIsoDate(start));
    this.toDate.set(this.getLocalIsoDate(today));
  }

  toggleChannelCard(phuongThuc: string): void {
    const key = this.channelKey(phuongThuc) as ChannelFilter;
    if (this.activeChannel() === key) {
      this.activeChannel.set('all');
    } else if (key === 'momo' || key === 'zalopay' || key === 'atm' || key === 'card') {
      this.activeChannel.set(key);
    }
  }

  clearFilters(): void {
    this.activeStatus.set('all');
    this.activeChannel.set('all');
    this.searchQuery.set('');
    this.fromDate.set('');
    this.toDate.set('');
    this.onlyDiscrepancies.set(false);
  }

  openOrderInBookings(maDonHang: string): void {
    this.selectedItem.set(null);
    void this.router.navigate(['/admin/don-dat-ve'], {
      queryParams: { search: maDonHang },
    });
  }

  exportCsv(): void {
    const rows = this.filteredItems();
    if (rows.length === 0) {
      this.showToast('Không có giao dịch nào để xuất báo cáo đối soát.');
      return;
    }

    const headers = [
      'Mã giao dịch',
      'Mã đơn hàng',
      'Thời gian TT',
      'Khách hàng',
      'SĐT',
      'Phim',
      'Ghế',
      'Kênh thanh toán',
      'Tiền vé (VNĐ)',
      'Tiền bắp nước (VNĐ)',
      'Giảm giá (VNĐ)',
      'Tổng tính toán (VNĐ)',
      'Số tiền cổng TT (VNĐ)',
      'Chênh lệch (VNĐ)',
      'Trạng thái GD',
      'Trạng thái Đơn',
      'Đối soát',
    ];

    const escapeCsv = (val: unknown): string => {
      const s = String(val ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };

    const lines = [
      headers.map(escapeCsv).join(','),
      ...rows.map((r) =>
        [
          r.maGiaoDich,
          `#${r.maDonHang}`,
          this.formatDateTimeVN(r.ngayThanhToan || r.ngayDat),
          r.hoTenKhach,
          r.soDienThoai,
          r.tenPhim,
          r.danhSachGhe,
          r.phuongThuc,
          r.tongTienVe,
          r.tongTienSanPham,
          r.tienGiam,
          r.tongDonHangTinhToan,
          r.soTienGiaoDich,
          r.chenhLech,
          this.txStatusLabel(r.trangThaiGiaoDich),
          this.orderStatusLabel(r.trangThaiDonHang),
          this.reconcileLabel(r.trangThaiDoiSoat),
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    const bom = '\uFEFF';
    const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doi-soat-thanh-toan-${this.getLocalIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast(`Đã xuất ${rows.length} giao dịch ra file Excel/CSV đối soát.`);
  }

  // ==================== STATUS & FORMAT HELPERS ====================

  isSuccess(s: string): boolean {
    return (s || '').toLowerCase() === 'thanh cong';
  }

  isRefunded(s: string): boolean {
    return (s || '').toLowerCase() === 'hoan tien';
  }

  isPending(s: string): boolean {
    return (s || '').toLowerCase() === 'cho thanh toan';
  }

  isFailed(s: string): boolean {
    return (s || '').toLowerCase() === 'that bai';
  }

  txStatusLabel(s: string): string {
    if (this.isSuccess(s)) return 'Thành công';
    if (this.isRefunded(s)) return 'Hoàn tiền';
    if (this.isPending(s)) return 'Chờ thanh toán';
    return 'Thất bại';
  }

  orderStatusLabel(s: string): string {
    const lower = (s || '').toLowerCase();
    if (lower === 'da thanh toan') return 'Đã thanh toán';
    if (lower === 'cho thanh toan') return 'Chờ thanh toán';
    return 'Đã hủy';
  }

  reconcileLabel(s: string): string {
    if (s === 'KHOP') return 'Khớp 100%';
    if (s === 'LECH_TIEN') return 'Lệch số tiền';
    return 'Lệch trạng thái';
  }

  channelKey(raw: string): string {
    const lower = (raw || '').toLowerCase();
    if (lower.includes('momo')) return 'momo';
    if (lower.includes('zalo')) return 'zalopay';
    if (lower.includes('nội địa') || lower.includes('noi dia') || lower.includes('atm')) return 'atm';
    if (lower.includes('quốc tế') || lower.includes('quoc te') || lower.includes('visa') || lower.includes('card')) return 'card';
    return 'other';
  }

  formatDateTimeVN(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} • ${hh}:${min}`;
  }

  formatCurrency(value: number | null | undefined): string {
    const num = Math.round(Number(value) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  private getLocalIsoDate(date = new Date()): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMessage.set(''), 3600);
  }
}
