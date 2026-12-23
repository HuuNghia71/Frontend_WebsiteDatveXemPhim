import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AdminDonDatVeItem,
  AdminDonDatVeSummary,
  AdminDonDatVeTicket,
} from '../../../core/models/don-dat-ve-admin.model';
import { DonDatVeAdminService } from '../../../core/services/don-dat-ve-admin.service';

type OrderStatusTab = 'all' | 'paid' | 'pending' | 'cancelled';
type DateFilterMode = 'order' | 'showtime';

interface PendingCheckInTarget {
  veId?: number;
  label: string;
}

@Component({
  selector: 'app-admin-don-dat-ve',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-don-dat-ve.html',
  styleUrl: './admin-don-dat-ve.scss',
})
export class AdminDonDatVe implements OnInit, OnDestroy {
  private readonly donDatVeService = inject(DonDatVeAdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  // Core data
  readonly orders = signal<AdminDonDatVeItem[]>([]);
  readonly summary = signal<AdminDonDatVeSummary>({
    tongDonHomNay: 0,
    maDonMoiNhat: '',
    tongDon: 0,
    daThanhToan: 0,
    tyLeDaThanhToan: 0,
    choThanhToan: 0,
    daHuy: 0,
    daSoatVe: 0,
  });

  // Filters
  readonly activeStatus = signal<OrderStatusTab>('all');
  readonly searchQuery = signal('');
  readonly dateFilterMode = signal<DateFilterMode>('order');
  readonly dateFilter = signal('');

  // UI states
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly busyOrderId = signal<number | null>(null);

  // Detail modal, inline check-in confirm & inline cancel confirm
  readonly selectedOrder = signal<AdminDonDatVeItem | null>(null);
  readonly showCancelConfirm = signal(false);
  readonly pendingCheckIn = signal<PendingCheckInTarget | null>(null);
  readonly ageVerified = signal(false);

  // Toast
  readonly toastMessage = signal('');
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly filteredOrders = computed<AdminDonDatVeItem[]>(() => {
    const status = this.activeStatus();
    const q = this.searchQuery().trim().replace(/^#/, '').toLowerCase();
    const dateVal = this.dateFilter().trim();
    const dateMode = this.dateFilterMode();

    return this.orders().filter((o) => {
      const matchStatus =
        status === 'all' ||
        (status === 'paid' && this.isPaid(o.trangThaiDon)) ||
        (status === 'pending' && this.isPending(o.trangThaiDon)) ||
        (status === 'cancelled' && this.isCancelled(o.trangThaiDon));

      if (!matchStatus) return false;

      if (dateVal) {
        const compareSource = dateMode === 'showtime' ? o.thoiGianBatDau : o.ngayDat;
        if (!compareSource || !compareSource.startsWith(dateVal)) {
          return false;
        }
      }

      if (!q) return true;
      return (
        o.maDonHang.toLowerCase().includes(q) ||
        o.hoTenKhach.toLowerCase().includes(q) ||
        o.soDienThoai.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.tenPhim.toLowerCase().includes(q) ||
        o.maGiaoDich.toLowerCase().includes(q) ||
        o.ves.some(
          (v) => v.maVe.toLowerCase().includes(q) || v.tenGhe.toLowerCase().includes(q)
        )
      );
    });
  });

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.selectedOrder()) {
      this.closeDetailModal();
    }
  }

  ngOnInit(): void {
    const searchParam = this.route.snapshot.queryParamMap.get('search');
    if (searchParam) {
      this.searchQuery.set(searchParam);
    }
    this.loadOrders(!!searchParam);
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadOrders(autoOpenSingleMatch = false): void {
    this.isLoading.set(true);
    this.errorMessage.set('');

    this.donDatVeService.getAll().subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.summary.set(res.summary);
        this.orders.set(res.items);

        // Nếu đang mở modal chi tiết -> đồng bộ bản mới nhất
        const open = this.selectedOrder();
        if (open) {
          const fresh = res.items.find((x) => x.donHangId === open.donHangId);
          if (fresh) this.selectedOrder.set(fresh);
        } else if (autoOpenSingleMatch && this.filteredOrders().length === 1) {
          this.openDetailModal(this.filteredOrders()[0]);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          err?.error?.message || 'Không thể tải danh sách đơn đặt vé từ máy chủ Backend.'
        );
      },
    });
  }

  setStatusTab(tab: OrderStatusTab): void {
    this.activeStatus.set(tab);
  }

  clearFilters(): void {
    this.activeStatus.set('all');
    this.searchQuery.set('');
    this.dateFilter.set('');
    this.dateFilterMode.set('order');
  }

  openDetailModal(order: AdminDonDatVeItem): void {
    this.selectedOrder.set(order);
    this.showCancelConfirm.set(false);
    this.pendingCheckIn.set(null);
    this.ageVerified.set(false);
  }

  openCheckInFlowFromRow(order: AdminDonDatVeItem): void {
    this.selectedOrder.set(order);
    this.showCancelConfirm.set(false);
    this.ageVerified.set(false);
    if (this.canCheckIn(order)) {
      this.pendingCheckIn.set({
        label: `toàn bộ ${order.soVeConHieuLuc} vé còn hiệu lực`,
      });
    } else {
      this.pendingCheckIn.set(null);
    }
  }

  closeDetailModal(): void {
    if (this.busyOrderId() !== null) return;
    this.selectedOrder.set(null);
    this.showCancelConfirm.set(false);
    this.pendingCheckIn.set(null);
    this.ageVerified.set(false);
  }

  openInReconciliation(order: AdminDonDatVeItem): void {
    this.closeDetailModal();
    void this.router.navigate(['/admin/thanh-toan'], {
      queryParams: { search: order.maDonHang },
    });
  }

  // ==================== CHECK-IN & CANCEL CONSTRAINTS ====================

  isCheckInBlocked(order: AdminDonDatVeItem): boolean {
    return (
      order.trangThaiSoatVe === 'BLOCKED_EXPIRED' ||
      order.trangThaiSoatVe === 'BLOCKED_WRONG_DATE' ||
      order.trangThaiSoatVe === 'BLOCKED_CANCELLED_SHOWTIME'
    );
  }

  isCheckInWarning(order: AdminDonDatVeItem): boolean {
    return (
      order.trangThaiSoatVe === 'WARN_TOO_EARLY' ||
      order.trangThaiSoatVe === 'WARN_LATE'
    );
  }

  canCheckIn(order: AdminDonDatVeItem): boolean {
    return (
      this.isPaid(order.trangThaiDon) &&
      order.soVeConHieuLuc > 0 &&
      !this.isCheckInBlocked(order)
    );
  }

  canCancelOrder(order: AdminDonDatVeItem): boolean {
    return order.coTheHuyDon;
  }

  isAgeRestricted(rating: string | null | undefined): boolean {
    const norm = (rating || 'P').trim().toUpperCase();
    return norm === 'T13' || norm === 'T16' || norm === 'T18' || norm === 'C13' || norm === 'C16' || norm === 'C18';
  }

  ageBadgeClass(rating: string | null | undefined): string {
    const norm = (rating || 'P').trim().toUpperCase();
    if (norm.includes('18')) return 'age-badge--18';
    if (norm.includes('16')) return 'age-badge--16';
    if (norm.includes('13')) return 'age-badge--13';
    return 'age-badge--safe';
  }

  ageCheckHint(rating: string | null | undefined): string {
    const norm = (rating || 'P').trim().toUpperCase();
    if (norm.includes('18')) return 'Phim Cấm khán giả dưới 18 tuổi — Bắt buộc kiểm tra CCCD/giấy tờ tùy thân trước khi cho vào rạp.';
    if (norm.includes('16')) return 'Phim dành cho khán giả từ đủ 16 tuổi — Vui lòng kiểm tra CCCD/thẻ học sinh trước khi soát vé.';
    if (norm.includes('13')) return 'Phim dành cho khán giả từ đủ 13 tuổi — Kiểm tra độ tuổi khách hàng trước khi vào rạp.';
    return '';
  }

  requestCheckIn(order: AdminDonDatVeItem, ticket?: AdminDonDatVeTicket): void {
    if (!this.canCheckIn(order)) return;
    this.showCancelConfirm.set(false);
    this.ageVerified.set(false);
    if (ticket) {
      this.pendingCheckIn.set({
        veId: ticket.veId,
        label: `vé ${ticket.maVe} (Ghế ${ticket.tenGhe})`,
      });
    } else {
      this.pendingCheckIn.set({
        label: `toàn bộ ${order.soVeConHieuLuc} vé còn hiệu lực`,
      });
    }
  }

  cancelPendingCheckIn(): void {
    this.pendingCheckIn.set(null);
    this.ageVerified.set(false);
  }

  canSubmitPendingCheckIn(order: AdminDonDatVeItem): boolean {
    if (this.busyOrderId() === order.donHangId) return false;
    if (this.isAgeRestricted(order.gioiHanDoTuoi) && !this.ageVerified()) {
      return false;
    }
    return true;
  }

  confirmCheckInOrder(order: AdminDonDatVeItem): void {
    const target = this.pendingCheckIn();
    if (!target || this.busyOrderId() !== null) return;
    if (!this.canSubmitPendingCheckIn(order)) return;

    this.busyOrderId.set(order.donHangId);
    const forceOverride = this.isCheckInWarning(order);

    this.donDatVeService.checkIn(order.donHangId, target.veId, forceOverride).subscribe({
      next: (updated) => {
        this.busyOrderId.set(null);
        this.pendingCheckIn.set(null);
        this.ageVerified.set(false);
        this.replaceOrderInList(updated);
        if (this.selectedOrder()?.donHangId === updated.donHangId) {
          this.selectedOrder.set(updated);
        }
        this.recalculateSummary();
        this.showToast(
          target.veId
            ? `Đã soát ${target.label} cho đơn #${updated.maDonHang}.`
            : `Đã soát toàn bộ vé / check-in cho đơn #${updated.maDonHang}.`,
          'success'
        );
      },
      error: (err: HttpErrorResponse) => {
        this.busyOrderId.set(null);
        this.showToast(err?.error?.message || 'Không thể soát vé cho đơn hàng này.', 'error');
      },
    });
  }

  requestCancelOrder(): void {
    this.pendingCheckIn.set(null);
    this.ageVerified.set(false);
    this.showCancelConfirm.set(true);
  }

  confirmCancelOrder(order: AdminDonDatVeItem): void {
    if (this.busyOrderId() !== null) return;
    this.busyOrderId.set(order.donHangId);

    this.donDatVeService.cancelOrder(order.donHangId).subscribe({
      next: (updated) => {
        this.busyOrderId.set(null);
        this.showCancelConfirm.set(false);
        this.replaceOrderInList(updated);
        if (this.selectedOrder()?.donHangId === updated.donHangId) {
          this.selectedOrder.set(updated);
        }
        this.recalculateSummary();
        this.showToast(
          `Đã hủy đơn #${updated.maDonHang} và mở lại ghế trống trên sơ đồ phòng chiếu.`,
          'success'
        );
      },
      error: (err: HttpErrorResponse) => {
        this.busyOrderId.set(null);
        this.showCancelConfirm.set(false);
        this.showToast(err?.error?.message || 'Không thể hủy đơn hàng này.', 'error');
      },
    });
  }

  private replaceOrderInList(updated: AdminDonDatVeItem): void {
    this.orders.update((list) =>
      list.map((item) => (item.donHangId === updated.donHangId ? updated : item))
    );
  }

  private getLocalIsoDate(date = new Date()): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private recalculateSummary(): void {
    const list = this.orders();
    const todayIso = this.getLocalIsoDate();
    const total = list.length;
    const paid = list.filter((x) => this.isPaid(x.trangThaiDon)).length;
    const pending = list.filter((x) => this.isPending(x.trangThaiDon)).length;
    const cancelled = list.filter((x) => this.isCancelled(x.trangThaiDon)).length;
    const checkedIn = list.filter((x) => x.soVeDaSuDung > 0).length;
    const todayCount = list.filter((x) => x.ngayDat.startsWith(todayIso)).length;

    this.summary.set({
      tongDonHomNay: todayCount,
      maDonMoiNhat: list[0]?.maDonHang ?? '',
      tongDon: total,
      daThanhToan: paid,
      tyLeDaThanhToan: total > 0 ? Math.round((paid * 1000) / total) / 10 : 0,
      choThanhToan: pending,
      daHuy: cancelled,
      daSoatVe: checkedIn,
    });
  }

  // ==================== STATUS & FORMAT HELPERS ====================

  isPaid(status: string): boolean {
    return (status || '').toLowerCase() === 'da thanh toan';
  }

  isPending(status: string): boolean {
    return (status || '').toLowerCase() === 'cho thanh toan';
  }

  isCancelled(status: string): boolean {
    return (status || '').toLowerCase() === 'da huy';
  }

  payStatusLabel(status: string): string {
    if (this.isPaid(status)) return 'Đã thanh toán';
    if (this.isPending(status)) return 'Chờ thanh toán';
    return 'Đã hủy';
  }

  orderTicketStatusLabel(order: AdminDonDatVeItem): string {
    const s = (order.trangThaiVeTongHop || '').toLowerCase();
    if (s === 'da soat mot phan') {
      const total = order.tongSoVe || order.ves.length;
      return `Đã soát ${order.soVeDaSuDung}/${total} vé`;
    }
    return this.ticketStatusLabel(order.trangThaiVeTongHop);
  }

  ticketStatusLabel(status: string): string {
    const s = (status || '').toLowerCase();
    if (s === 'con hieu luc') return 'Còn hiệu lực';
    if (s === 'da su dung') return 'Đã sử dụng';
    if (s === 'da soat mot phan') return 'Đã soát một phần';
    if (s === 'het han') return 'Hết hạn (Quá giờ)';
    if (s === 'dang giu' || s === 'cho thanh toan') return 'Đang giữ ghế';
    return 'Đã hủy';
  }

  ticketStatusClass(
    status: string
  ): 'valid' | 'used' | 'partial' | 'expired' | 'holding' | 'cancelled' {
    const s = (status || '').toLowerCase();
    if (s === 'con hieu luc') return 'valid';
    if (s === 'da su dung') return 'used';
    if (s === 'da soat mot phan') return 'partial';
    if (s === 'het han') return 'expired';
    if (s === 'dang giu' || s === 'cho thanh toan') return 'holding';
    return 'cancelled';
  }

  formatSeatsLine(order: AdminDonDatVeItem): string {
    if (order.ves.length === 0) return 'Chưa có ghế';
    return order.ves.map((v) => v.tenGhe).join(', ');
  }

  formatConcessionsLine(order: AdminDonDatVeItem): string {
    if (!order.concessions || order.concessions.length === 0) {
      return 'Không kèm combo';
    }
    return order.concessions.map((c) => `${c.soLuong} × ${c.tenMon}`).join(', ');
  }

  formatShowtimeLine(order: AdminDonDatVeItem): string {
    if (!order.thoiGianBatDau) return order.tenPhong || '—';
    const dt = this.formatDateTimeVN(order.thoiGianBatDau);
    return `${dt} • ${order.tenPhong}`;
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

  private showToast(message: string, type: 'success' | 'error' = 'success'): void {
    this.toastMessage.set(message);
    this.toastType.set(type);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 4200);
  }
}
