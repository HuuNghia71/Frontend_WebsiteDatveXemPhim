import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AdminDonDatVeItem,
  AdminDonDatVeSummary,
} from '../../../core/models/don-dat-ve-admin.model';
import { DonDatVeAdminService } from '../../../core/services/don-dat-ve-admin.service';

type OrderStatusTab = 'all' | 'paid' | 'pending' | 'cancelled';

@Component({
  selector: 'app-admin-don-dat-ve',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-don-dat-ve.html',
  styleUrl: './admin-don-dat-ve.scss',
})
export class AdminDonDatVe implements OnInit, OnDestroy {
  private readonly donDatVeService = inject(DonDatVeAdminService);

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
  readonly dateFilter = signal('');

  // UI states
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly busyOrderId = signal<number | null>(null);

  // Detail modal & inline cancel confirm
  readonly selectedOrder = signal<AdminDonDatVeItem | null>(null);
  readonly showCancelConfirm = signal(false);

  // Toast
  readonly toastMessage = signal('');
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly filteredOrders = computed<AdminDonDatVeItem[]>(() => {
    const status = this.activeStatus();
    const q = this.searchQuery().trim().replace(/^#/, '').toLowerCase();
    const dateVal = this.dateFilter().trim();

    return this.orders().filter((o) => {
      const matchStatus =
        status === 'all' ||
        (status === 'paid' && this.isPaid(o.trangThaiDon)) ||
        (status === 'pending' && this.isPending(o.trangThaiDon)) ||
        (status === 'cancelled' && this.isCancelled(o.trangThaiDon));

      if (!matchStatus) return false;

      if (dateVal && !o.ngayDat.startsWith(dateVal)) {
        return false;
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
    this.loadOrders();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadOrders(): void {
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
  }

  openDetailModal(order: AdminDonDatVeItem): void {
    this.selectedOrder.set(order);
    this.showCancelConfirm.set(false);
  }

  closeDetailModal(): void {
    if (this.busyOrderId() !== null) return;
    this.selectedOrder.set(null);
    this.showCancelConfirm.set(false);
  }

  // ==================== CHECK-IN & CANCEL ACTIONS ====================

  canCheckIn(order: AdminDonDatVeItem): boolean {
    return this.isPaid(order.trangThaiDon) && order.soVeConHieuLuc > 0;
  }

  canCancelOrder(order: AdminDonDatVeItem): boolean {
    return this.isPaid(order.trangThaiDon) && order.soVeDaSuDung === 0;
  }

  checkInOrder(order: AdminDonDatVeItem, veId?: number): void {
    if (this.busyOrderId() !== null) return;
    this.busyOrderId.set(order.donHangId);

    this.donDatVeService.checkIn(order.donHangId, veId).subscribe({
      next: (updated) => {
        this.busyOrderId.set(null);
        this.replaceOrderInList(updated);
        if (this.selectedOrder()?.donHangId === updated.donHangId) {
          this.selectedOrder.set(updated);
        }
        this.recalculateSummary();
        this.showToast(
          veId
            ? `Đã soát vé thành công cho đơn #${updated.maDonHang}.`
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

  private recalculateSummary(): void {
    const list = this.orders();
    const todayIso = new Date().toISOString().slice(0, 10);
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

  ticketStatusLabel(status: string): string {
    const s = (status || '').toLowerCase();
    if (s === 'con hieu luc') return 'Còn hiệu lực';
    if (s === 'da su dung') return 'Đã sử dụng';
    if (s === 'dang giu' || s === 'cho thanh toan') return 'Đang giữ ghế';
    return 'Đã hủy';
  }

  ticketStatusClass(status: string): 'valid' | 'used' | 'holding' | 'cancelled' {
    const s = (status || '').toLowerCase();
    if (s === 'con hieu luc') return 'valid';
    if (s === 'da su dung') return 'used';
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
    }, 3800);
  }
}
