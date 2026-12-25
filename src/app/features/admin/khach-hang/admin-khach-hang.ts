import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  KhachHangAdminDetail,
  KhachHangAdminItem,
  KhachHangAdminKpi,
  UpdateKhachHangAdminRequest,
} from '../../../core/models/khach-hang-admin.model';
import { KhachHangAdminService } from '../../../core/services/khach-hang-admin.service';

type TierFilter = 'all' | 'diamond' | 'gold' | 'silver' | 'member' | 'guest';
type StatusFilter = 'all' | 'active' | 'locked';
type SortOption = 'spent-desc' | 'newest' | 'orders-desc' | 'reviews-desc';
type DrawerTab = 'orders' | 'reviews';

@Component({
  selector: 'app-admin-khach-hang',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-khach-hang.html',
  styleUrl: './admin-khach-hang.scss',
})
export class AdminKhachHang implements OnInit {
  private readonly service = inject(KhachHangAdminService);

  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly toastMessage = signal('');
  readonly toastTone = signal<'success' | 'error'>('success');

  readonly kpi = signal<KhachHangAdminKpi>({
    tongKhachHang: 0,
    dangHoatDong: 0,
    daKhoa: 0,
    khachMoi30Ngay: 0,
    tongChiTieuThanhVien: 0,
    khachVipCount: 0,
    soHangKimCuong: 0,
    soHangVang: 0,
    soHangBac: 0,
    soHangThanhVien: 0,
  });
  readonly items = signal<KhachHangAdminItem[]>([]);

  // Filters
  readonly searchQuery = signal('');
  readonly tierFilter = signal<TierFilter>('all');
  readonly statusFilter = signal<StatusFilter>('all');
  readonly sortBy = signal<SortOption>('spent-desc');

  // Detail Drawer
  readonly selectedDetail = signal<KhachHangAdminDetail | null>(null);
  readonly isLoadingDetail = signal(false);
  readonly drawerTab = signal<DrawerTab>('orders');

  // Edit Modal
  readonly editingCustomer = signal<KhachHangAdminItem | null>(null);
  readonly isSavingEdit = signal(false);
  readonly editFormError = signal('');
  readonly formHoTen = signal('');
  readonly formSoDienThoai = signal('');
  readonly formNgaySinh = signal('');
  readonly formGioiTinh = signal('');
  readonly formDiaChi = signal('');

  // Lock/Unlock Confirm Modal
  readonly lockTarget = signal<KhachHangAdminItem | null>(null);
  readonly isTogglingLock = signal(false);

  // Reset Password Modal
  readonly resetTarget = signal<KhachHangAdminItem | null>(null);
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');
  readonly showNewPassword = signal(false);
  readonly resetFormError = signal('');
  readonly isResettingPassword = signal(false);

  readonly guestCount = computed(() => this.items().filter((i) => i.laKhachVangLai).length);

  readonly filteredItems = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const tier = this.tierFilter();
    const status = this.statusFilter();
    const sort = this.sortBy();

    const filtered = this.items().filter((c) => {
      if (tier !== 'all' && c.hangCode !== tier) {
        return false;
      }
      if (status === 'active' && !c.trangThai) {
        return false;
      }
      if (status === 'locked' && c.trangThai) {
        return false;
      }
      if (q) {
        const haystack = [
          c.maThanhVien,
          c.hoTen,
          c.email,
          c.soDienThoai ?? '',
          c.tenDangNhap,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (a.laKhachVangLai !== b.laKhachVangLai) {
        return a.laKhachVangLai ? 1 : -1;
      }
      switch (sort) {
        case 'newest':
          return new Date(b.ngayTao).getTime() - new Date(a.ngayTao).getTime();
        case 'orders-desc':
          return b.soDonThanhCong - a.soDonThanhCong || b.tongChiTieu - a.tongChiTieu;
        case 'reviews-desc':
          return b.soDanhGia - a.soDanhGia || b.tongChiTieu - a.tongChiTieu;
        case 'spent-desc':
        default:
          return b.tongChiTieu - a.tongChiTieu || b.soDonThanhCong - a.soDonThanhCong;
      }
    });
  });

  readonly avgMemberSpend = computed(() => {
    const total = this.kpi().tongKhachHang;
    if (total <= 0) return 0;
    return Math.round(this.kpi().tongChiTieuThanhVien / total);
  });

  ngOnInit(): void {
    this.loadOverview();
  }

  loadOverview(): void {
    this.isLoading.set(true);
    this.errorMessage.set('');
    this.service.getOverview().subscribe({
      next: (res) => {
        this.kpi.set(res.kpi);
        this.items.set(res.items);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message || 'Không thể tải danh sách khách hàng.');
        this.isLoading.set(false);
      },
    });
  }

  openDetail(item: KhachHangAdminItem): void {
    this.drawerTab.set('orders');
    this.isLoadingDetail.set(true);
    this.selectedDetail.set({
      ...item,
      donHangs: [],
      danhGias: [],
    });

    this.service.getDetail(item.khachHangId).subscribe({
      next: (detail) => {
        this.selectedDetail.set(detail);
        this.isLoadingDetail.set(false);
      },
      error: (err) => {
        this.isLoadingDetail.set(false);
        this.showToast(err?.error?.message || 'Không thể tải chi tiết khách hàng.', 'error');
      },
    });
  }

  closeDetail(): void {
    this.selectedDetail.set(null);
  }

  openEditModal(item: KhachHangAdminItem): void {
    if (item.laKhachVangLai) {
      this.showToast('Không thể chỉnh sửa tài khoản hệ thống Khách vãng lai.', 'error');
      return;
    }
    this.editingCustomer.set(item);
    this.editFormError.set('');
    this.formHoTen.set(item.hoTen);
    this.formSoDienThoai.set(item.soDienThoai ?? '');
    this.formNgaySinh.set(item.ngaySinh ?? '');
    this.formGioiTinh.set(item.gioiTinh ?? '');
    this.formDiaChi.set(item.diaChi ?? '');
  }

  closeEditModal(): void {
    if (this.isSavingEdit()) return;
    this.editingCustomer.set(null);
  }

  submitEdit(): void {
    const target = this.editingCustomer();
    if (!target) return;

    const fullName = this.formHoTen().trim();
    if (fullName.length < 2) {
      this.editFormError.set('Họ tên khách hàng phải có ít nhất 2 ký tự.');
      return;
    }

    const payload: UpdateKhachHangAdminRequest = {
      hoTen: fullName,
      soDienThoai: this.formSoDienThoai().trim() || null,
      ngaySinh: this.formNgaySinh().trim() || null,
      gioiTinh: this.formGioiTinh().trim() || null,
      diaChi: this.formDiaChi().trim() || null,
    };

    this.isSavingEdit.set(true);
    this.editFormError.set('');

    this.service.update(target.khachHangId, payload).subscribe({
      next: (updated) => {
        this.isSavingEdit.set(false);
        this.editingCustomer.set(null);
        this.patchLocalItem(updated);
        if (this.selectedDetail()?.khachHangId === updated.khachHangId) {
          this.selectedDetail.update((cur) => (cur ? { ...cur, ...updated } : null));
        }
        this.showToast(`Đã cập nhật hồ sơ cho ${updated.hoTen}.`, 'success');
      },
      error: (err) => {
        this.isSavingEdit.set(false);
        this.editFormError.set(err?.error?.message || 'Không thể cập nhật thông tin khách hàng.');
      },
    });
  }

  openLockConfirm(item: KhachHangAdminItem): void {
    if (item.laKhachVangLai) {
      this.showToast('Không thể khóa tài khoản hệ thống Khách vãng lai.', 'error');
      return;
    }
    this.lockTarget.set(item);
  }

  closeLockConfirm(): void {
    if (this.isTogglingLock()) return;
    this.lockTarget.set(null);
  }

  confirmToggleLock(): void {
    const target = this.lockTarget();
    if (!target) return;

    const nextStatus = !target.trangThai;
    this.isTogglingLock.set(true);

    this.service.toggleStatus(target.khachHangId, nextStatus).subscribe({
      next: (updated) => {
        this.isTogglingLock.set(false);
        this.lockTarget.set(null);
        this.patchLocalItem(updated);
        if (this.selectedDetail()?.khachHangId === updated.khachHangId) {
          this.selectedDetail.update((cur) => (cur ? { ...cur, ...updated } : null));
        }
        this.recomputeKpiFromItems();
        this.showToast(
          nextStatus
            ? `Đã mở khóa tài khoản ${updated.hoTen}.`
            : `Đã khóa tài khoản ${updated.hoTen}. Khách sẽ không thể đăng nhập.`,
          'success'
        );
      },
      error: (err) => {
        this.isTogglingLock.set(false);
        this.lockTarget.set(null);
        this.showToast(err?.error?.message || 'Không thể thay đổi trạng thái tài khoản.', 'error');
      },
    });
  }

  openResetPasswordModal(item: KhachHangAdminItem): void {
    if (item.laKhachVangLai) {
      this.showToast('Không thể đặt lại mật khẩu tài khoản hệ thống.', 'error');
      return;
    }
    this.resetTarget.set(item);
    this.newPassword.set('');
    this.confirmPassword.set('');
    this.showNewPassword.set(false);
    this.resetFormError.set('');
  }

  closeResetPasswordModal(): void {
    if (this.isResettingPassword()) return;
    this.resetTarget.set(null);
  }

  submitResetPassword(): void {
    const target = this.resetTarget();
    if (!target) return;

    const pass = this.newPassword().trim();
    const confirm = this.confirmPassword().trim();
    if (pass.length < 6) {
      this.resetFormError.set('Mật khẩu mới phải có tối thiểu 6 ký tự.');
      return;
    }
    if (pass !== confirm) {
      this.resetFormError.set('Mật khẩu xác nhận không khớp.');
      return;
    }

    this.isResettingPassword.set(true);
    this.resetFormError.set('');

    this.service.resetPassword(target.khachHangId, pass).subscribe({
      next: (res) => {
        this.isResettingPassword.set(false);
        this.resetTarget.set(null);
        this.showToast(res.message || `Đã đặt lại mật khẩu cho ${target.hoTen}.`, 'success');
      },
      error: (err) => {
        this.isResettingPassword.set(false);
        this.resetFormError.set(err?.error?.message || 'Không thể đặt lại mật khẩu.');
      },
    });
  }

  resetFilters(): void {
    this.searchQuery.set('');
    this.tierFilter.set('all');
    this.statusFilter.set('all');
    this.sortBy.set('spent-desc');
  }

  getInitials(name: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'KH';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  formatCurrency(amount: number): string {
    return `${Math.round(amount || 0).toLocaleString('en-US')}đ`;
  }

  formatDate(value: string | null): string {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  formatDateTime(value: string | null): string {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  getOrderStatusLabel(status: string): string {
    const lower = (status || '').toLowerCase();
    if (lower === 'da thanh toan') return 'Đã thanh toán';
    if (lower === 'da huy') return 'Đã hủy';
    if (lower === 'hoan tien') return 'Hoàn tiền';
    return status;
  }

  getStarsArray(count: number): number[] {
    return [1, 2, 3, 4, 5].map((i) => (i <= count ? 1 : 0));
  }

  private patchLocalItem(updated: KhachHangAdminItem): void {
    this.items.update((list) =>
      list.map((c) => (c.khachHangId === updated.khachHangId ? updated : c))
    );
  }

  private recomputeKpiFromItems(): void {
    const members = this.items().filter((i) => !i.laKhachVangLai);
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    this.kpi.set({
      tongKhachHang: members.length,
      dangHoatDong: members.filter((m) => m.trangThai).length,
      daKhoa: members.filter((m) => !m.trangThai).length,
      khachMoi30Ngay: members.filter((m) => new Date(m.ngayTao).getTime() >= cutoff).length,
      tongChiTieuThanhVien: members.reduce((sum, m) => sum + m.tongChiTieu, 0),
      khachVipCount: members.filter((m) => m.hangCode === 'gold' || m.hangCode === 'diamond').length,
      soHangKimCuong: members.filter((m) => m.hangCode === 'diamond').length,
      soHangVang: members.filter((m) => m.hangCode === 'gold').length,
      soHangBac: members.filter((m) => m.hangCode === 'silver').length,
      soHangThanhVien: members.filter((m) => m.hangCode === 'member').length,
    });
  }

  private showToast(message: string, tone: 'success' | 'error'): void {
    this.toastMessage.set(message);
    this.toastTone.set(tone);
    setTimeout(() => {
      if (this.toastMessage() === message) {
        this.toastMessage.set('');
      }
    }, 3600);
  }
}
