import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CreateUpdateKhuyenMaiPayload,
  KhuyenMaiAdminItem,
  KhuyenMaiAdminSummary,
  KhuyenMaiDiscountType,
} from '../../../core/models/khuyen-mai-admin.model';
import { KhuyenMaiAdminService } from '../../../core/services/khuyen-mai-admin.service';

type StatusTab = 'all' | 'active' | 'upcoming' | 'expired' | 'paused';
type DiscountFilter = 'all' | 'PERCENT' | 'FIXED';

@Component({
  selector: 'app-admin-khuyen-mai',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-khuyen-mai.html',
  styleUrl: './admin-khuyen-mai.scss',
})
export class AdminKhuyenMai implements OnInit {
  private readonly promoService = inject(KhuyenMaiAdminService);

  // Data state
  readonly isLoading = signal(true);
  readonly loadError = signal('');
  readonly items = signal<KhuyenMaiAdminItem[]>([]);
  readonly summary = signal<KhuyenMaiAdminSummary>({
    tongChuongTrinh: 0,
    dangHoatDong: 0,
    sapDienRa: 0,
    hetHanHoacHetLuot: 0,
    tamNgung: 0,
    tongLuotDaDung: 0,
    tongTienDaGiam: 0,
  });

  // Filter state
  readonly statusTab = signal<StatusTab>('all');
  readonly discountFilter = signal<DiscountFilter>('all');
  readonly searchQuery = signal('');

  // Quick action states
  readonly togglingId = signal<number | null>(null);
  readonly copiedCode = signal<string | null>(null);
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  // Create / Edit Modal state
  readonly isModalOpen = signal(false);
  readonly editingItem = signal<KhuyenMaiAdminItem | null>(null);
  readonly isSaving = signal(false);
  readonly formError = signal('');

  readonly formMaKhuyenMai = signal('');
  readonly formTenKhuyenMai = signal('');
  readonly formLoaiGiamGia = signal<KhuyenMaiDiscountType>('PERCENT');
  readonly formGiaTriGiam = signal<number>(15);
  readonly formGiamToiDa = signal<number | null>(50000);
  readonly formDonHangToiThieu = signal<number>(100000);
  readonly formNgayBatDau = signal('');
  readonly formNgayKetThuc = signal('');
  readonly formKhongGioiHanLuot = signal(false);
  readonly formSoLuong = signal<number | null>(100);
  readonly formTrangThai = signal(true);
  readonly formChiDanhChoThanhVien = signal(false);
  readonly formThuApDung = signal<number[]>([]);
  readonly formNgayApDungDacBiet = signal('');

  readonly weekdayOptions: { value: number; short: string; full: string }[] = [
    { value: 1, short: 'T2', full: 'Thứ 2' },
    { value: 2, short: 'T3', full: 'Thứ 3' },
    { value: 3, short: 'T4', full: 'Thứ 4' },
    { value: 4, short: 'T5', full: 'Thứ 5' },
    { value: 5, short: 'T6', full: 'Thứ 6' },
    { value: 6, short: 'T7', full: 'Thứ 7' },
    { value: 0, short: 'CN', full: 'Chủ Nhật' },
  ];

  // Live discount simulator in modal
  readonly simulatorOrderAmount = signal<number>(250000);

  // Delete Confirmation Modal
  readonly deletingItem = signal<KhuyenMaiAdminItem | null>(null);
  readonly isDeleting = signal(false);

  // Floating toast
  readonly toastMessage = signal('');
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Computed counts for tabs
  readonly tabCounts = computed(() => {
    const all = this.items();
    return {
      all: all.length,
      active: all.filter((x) => x.trangThaiHienThi === 'DangHoatDong').length,
      upcoming: all.filter((x) => x.trangThaiHienThi === 'SapDienRa').length,
      expired: all.filter(
        (x) => x.trangThaiHienThi === 'HetHan' || x.trangThaiHienThi === 'HetLuot'
      ).length,
      paused: all.filter((x) => x.trangThaiHienThi === 'TamNgung').length,
    };
  });

  // Filtered table items
  readonly filteredItems = computed(() => {
    const tab = this.statusTab();
    const type = this.discountFilter();
    const q = this.searchQuery().trim().toLowerCase();

    return this.items().filter((item) => {
      if (tab === 'active' && item.trangThaiHienThi !== 'DangHoatDong') return false;
      if (tab === 'upcoming' && item.trangThaiHienThi !== 'SapDienRa') return false;
      if (
        tab === 'expired' &&
        item.trangThaiHienThi !== 'HetHan' &&
        item.trangThaiHienThi !== 'HetLuot'
      ) {
        return false;
      }
      if (tab === 'paused' && item.trangThaiHienThi !== 'TamNgung') return false;

      if (type !== 'all' && item.loaiGiamGia !== type) return false;

      if (q) {
        const hay = `${item.maKhuyenMai} ${item.tenKhuyenMai}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  });

  readonly isLockedByOrders = computed(() => {
    const target = this.editingItem();
    return !!target && target.tongDonLienKet > 0;
  });

  // Live discount calculation for modal preview
  readonly simulatorResult = computed(() => {
    const orderAmt = Math.max(0, Number(this.simulatorOrderAmount()) || 0);
    const minOrder = Math.max(0, Number(this.formDonHangToiThieu()) || 0);
    const val = Math.max(0, Number(this.formGiaTriGiam()) || 0);
    const maxCap = this.formGiamToiDa();
    const type = this.formLoaiGiamGia();

    if (orderAmt < minOrder) {
      return {
        eligible: false,
        reason: `Cần thêm ${this.formatCurrency(minOrder - orderAmt)}đ để đạt đơn tối thiểu`,
        discount: 0,
        finalTotal: orderAmt,
      };
    }

    let discount = 0;
    if (type === 'PERCENT') {
      discount = Math.round((orderAmt * Math.min(val, 100)) / 100);
      if (maxCap !== null && maxCap > 0 && discount > maxCap) {
        discount = maxCap;
      }
    } else {
      discount = Math.min(val, orderAmt);
    }

    discount = Math.min(discount, orderAmt);
    return {
      eligible: true,
      reason: 'Đủ điều kiện áp dụng',
      discount,
      finalTotal: Math.max(0, orderAmt - discount),
    };
  });

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.isLoading.set(true);
    this.loadError.set('');

    this.promoService.getOverview().subscribe({
      next: (res) => {
        this.summary.set(res.summary);
        this.items.set(res.items ?? []);
        this.isLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        this.loadError.set(
          err?.error?.message || 'Không thể tải danh sách chương trình khuyến mãi.'
        );
      },
    });
  }

  // ==================== MODAL OPEN / CLOSE ====================

  openCreateModal(): void {
    this.editingItem.set(null);
    this.formError.set('');
    this.formMaKhuyenMai.set('');
    this.formTenKhuyenMai.set('');
    this.formLoaiGiamGia.set('PERCENT');
    this.formGiaTriGiam.set(15);
    this.formGiamToiDa.set(50000);
    this.formDonHangToiThieu.set(100000);

    const now = new Date();
    const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    end.setHours(23, 59, 0, 0);
    this.formNgayBatDau.set(this.toDateTimeLocalInput(now));
    this.formNgayKetThuc.set(this.toDateTimeLocalInput(end));

    this.formKhongGioiHanLuot.set(false);
    this.formSoLuong.set(100);
    this.formTrangThai.set(true);
    this.formChiDanhChoThanhVien.set(false);
    this.formThuApDung.set([]);
    this.formNgayApDungDacBiet.set('');
    this.simulatorOrderAmount.set(250000);
    this.isModalOpen.set(true);
  }

  openEditModal(item: KhuyenMaiAdminItem): void {
    this.editingItem.set(item);
    this.formError.set('');
    this.formMaKhuyenMai.set(item.maKhuyenMai);
    this.formTenKhuyenMai.set(item.tenKhuyenMai);
    this.formLoaiGiamGia.set(item.loaiGiamGia);
    this.formGiaTriGiam.set(item.giaTriGiam);
    this.formGiamToiDa.set(item.giamToiDa);
    this.formDonHangToiThieu.set(item.donHangToiThieu);
    this.formNgayBatDau.set(this.toDateTimeLocalInput(new Date(item.ngayBatDau)));
    this.formNgayKetThuc.set(this.toDateTimeLocalInput(new Date(item.ngayKetThuc)));
    this.formKhongGioiHanLuot.set(item.soLuong === null);
    this.formSoLuong.set(item.soLuong ?? 100);
    this.formTrangThai.set(item.trangThai);
    this.formChiDanhChoThanhVien.set(!!item.chiDanhChoThanhVien);
    this.formThuApDung.set(this.parseWeekdaysString(item.thuApDung));
    this.formNgayApDungDacBiet.set(item.ngayApDungDacBiet ? item.ngayApDungDacBiet.slice(0, 10) : '');
    this.simulatorOrderAmount.set(Math.max(250000, item.donHangToiThieu || 0));
    this.isModalOpen.set(true);
  }

  duplicatePromo(item: KhuyenMaiAdminItem): void {
    this.editingItem.set(null);
    this.formError.set('');
    const suffix = Math.floor(10 + Math.random() * 89);
    const baseCode = item.maKhuyenMai.slice(0, 24);
    this.formMaKhuyenMai.set(`${baseCode}_${suffix}`);
    this.formTenKhuyenMai.set(`${item.tenKhuyenMai} (Bản sao)`);
    this.formLoaiGiamGia.set(item.loaiGiamGia);
    this.formGiaTriGiam.set(item.giaTriGiam);
    this.formGiamToiDa.set(item.giamToiDa);
    this.formDonHangToiThieu.set(item.donHangToiThieu);

    const now = new Date();
    const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    end.setHours(23, 59, 0, 0);
    this.formNgayBatDau.set(this.toDateTimeLocalInput(now));
    this.formNgayKetThuc.set(this.toDateTimeLocalInput(end));

    this.formKhongGioiHanLuot.set(item.soLuong === null);
    this.formSoLuong.set(item.soLuong && item.soLuong > 0 ? item.soLuong : 100);
    this.formTrangThai.set(true);
    this.formChiDanhChoThanhVien.set(!!item.chiDanhChoThanhVien);
    this.formThuApDung.set(this.parseWeekdaysString(item.thuApDung));
    this.formNgayApDungDacBiet.set('');
    this.simulatorOrderAmount.set(Math.max(250000, item.donHangToiThieu || 0));
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    if (this.isSaving()) return;
    this.isModalOpen.set(false);
    this.editingItem.set(null);
    this.formError.set('');
  }

  // ==================== FORM HELPERS ====================

  onCodeInput(raw: string): void {
    const cleaned = (raw || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    this.formMaKhuyenMai.set(cleaned);
  }

  generateRandomCode(): void {
    if (this.isLockedByOrders()) return;
    const prefixes = ['AURA', 'CINE', 'VIP', 'MOVIE', 'POPCORN', 'TICKET'];
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    let tail = '';
    for (let i = 0; i < 4; i++) {
      tail += chars[Math.floor(Math.random() * chars.length)];
    }
    this.formMaKhuyenMai.set(`${prefix}${tail}`);
  }

  selectDiscountType(type: KhuyenMaiDiscountType): void {
    if (this.isLockedByOrders()) return;
    this.formLoaiGiamGia.set(type);
    if (type === 'PERCENT') {
      if ((this.formGiaTriGiam() || 0) > 100 || (this.formGiaTriGiam() || 0) <= 0) {
        this.formGiaTriGiam.set(15);
      }
      if (!this.formGiamToiDa()) {
        this.formGiamToiDa.set(50000);
      }
    } else {
      if ((this.formGiaTriGiam() || 0) < 1000) {
        this.formGiaTriGiam.set(30000);
      }
      this.formGiamToiDa.set(null);
    }
  }

  applyQuickDuration(days: number): void {
    const startRaw = this.formNgayBatDau();
    const base = startRaw ? new Date(startRaw) : new Date();
    const start = Number.isNaN(base.getTime()) ? new Date() : base;
    const end = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
    end.setHours(23, 59, 0, 0);
    if (!startRaw) {
      this.formNgayBatDau.set(this.toDateTimeLocalInput(start));
    }
    this.formNgayKetThuc.set(this.toDateTimeLocalInput(end));
  }

  // ==================== CRUD ACTIONS ====================

  savePromo(): void {
    this.formError.set('');

    const code = this.formMaKhuyenMai().trim().toUpperCase();
    const name = this.formTenKhuyenMai().trim();
    const type = this.formLoaiGiamGia();
    const value = Number(this.formGiaTriGiam());
    const minOrder = Number(this.formDonHangToiThieu()) || 0;
    const maxDiscount =
      type === 'PERCENT' && this.formGiamToiDa() !== null && String(this.formGiamToiDa()) !== ''
        ? Number(this.formGiamToiDa())
        : null;
    const startStr = this.formNgayBatDau();
    const endStr = this.formNgayKetThuc();

    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) {
      this.formError.set(
        'Mã khuyến mãi dài 3–30 ký tự, chỉ gồm chữ in hoa không dấu (A-Z), số (0-9), dấu - hoặc _.'
      );
      return;
    }
    if (name.length < 3) {
      this.formError.set('Tên chương trình khuyến mãi phải có ít nhất 3 ký tự.');
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      this.formError.set('Giá trị giảm phải lớn hơn 0.');
      return;
    }
    if (type === 'PERCENT' && value > 100) {
      this.formError.set('Mức giảm theo phần trăm không được vượt quá 100%.');
      return;
    }
    if (minOrder < 0) {
      this.formError.set('Giá trị đơn hàng tối thiểu không được âm.');
      return;
    }
    if (maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount <= 0)) {
      this.formError.set('Mức giảm tối đa phải lớn hơn 0đ (hoặc để trống nếu không giới hạn).');
      return;
    }
    if (!startStr || !endStr) {
      this.formError.set('Vui lòng chọn đầy đủ Ngày bắt đầu và Ngày kết thúc.');
      return;
    }
    if (new Date(endStr) <= new Date(startStr)) {
      this.formError.set('Ngày kết thúc phải lớn hơn Ngày bắt đầu.');
      return;
    }

    let quantity: number | null = null;
    if (!this.formKhongGioiHanLuot()) {
      const qVal = Number(this.formSoLuong());
      const isEdit = !!this.editingItem();
      if (!Number.isInteger(qVal) || (isEdit ? qVal < 0 : qVal <= 0)) {
        this.formError.set(
          isEdit
            ? 'Số lượng mã phải là số nguyên lớn hơn hoặc bằng 0.'
            : 'Số lượng mã khi tạo mới phải là số nguyên lớn hơn 0.'
        );
        return;
      }
      quantity = qVal;
    }

    const selectedDays = this.formThuApDung();
    const specialDate = this.formNgayApDungDacBiet().trim() || null;

    const payload: CreateUpdateKhuyenMaiPayload = {
      maKhuyenMai: code,
      tenKhuyenMai: name,
      loaiGiamGia: type,
      giaTriGiam: value,
      donHangToiThieu: minOrder,
      giamToiDa: maxDiscount,
      ngayBatDau: this.normalizeDateTimeForApi(startStr),
      ngayKetThuc: this.normalizeDateTimeForApi(endStr),
      soLuong: quantity,
      trangThai: this.formTrangThai(),
      chiDanhChoThanhVien: this.formChiDanhChoThanhVien(),
      thuApDung: selectedDays.length > 0 && selectedDays.length < 7 ? selectedDays.join(',') : null,
      ngayApDungDacBiet: specialDate,
    };

    this.isSaving.set(true);
    const editing = this.editingItem();

    const obs$ = editing
      ? this.promoService.update(editing.khuyenMaiId, payload)
      : this.promoService.create(payload);

    obs$.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.isModalOpen.set(false);
        this.editingItem.set(null);
        this.showToast(
          editing
            ? `Đã cập nhật chương trình khuyến mãi ${code}.`
            : `Đã tạo mã khuyến mãi ${code} thành công!`,
          'success'
        );
        this.loadData();
      },
      error: (err: HttpErrorResponse) => {
        this.isSaving.set(false);
        this.formError.set(
          err?.error?.message || 'Không thể lưu chương trình khuyến mãi. Vui lòng kiểm tra lại.'
        );
      },
    });
  }

  toggleStatus(item: KhuyenMaiAdminItem): void {
    if (this.togglingId() === item.khuyenMaiId) return;
    const nextStatus = !item.trangThai;
    this.togglingId.set(item.khuyenMaiId);

    this.promoService.toggleStatus(item.khuyenMaiId, nextStatus).subscribe({
      next: () => {
        this.togglingId.set(null);
        this.showToast(
          nextStatus
            ? `Đã kích hoạt lại mã ${item.maKhuyenMai}.`
            : `Đã tạm ngưng mã ${item.maKhuyenMai}.`,
          'success'
        );
        this.loadData();
      },
      error: (err: HttpErrorResponse) => {
        this.togglingId.set(null);
        this.showToast(
          err?.error?.message || 'Không thể thay đổi trạng thái mã khuyến mãi.',
          'error'
        );
      },
    });
  }

  confirmDelete(item: KhuyenMaiAdminItem): void {
    if (!item.coTheXoa) {
      this.showToast(
        `Mã ${item.maKhuyenMai} đã có ${item.tongDonLienKet} đơn hàng sử dụng nên không thể xóa. Hãy dùng nút Tạm ngưng.`,
        'error'
      );
      return;
    }
    this.deletingItem.set(item);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.deletingItem.set(null);
  }

  executeDelete(): void {
    const target = this.deletingItem();
    if (!target || this.isDeleting()) return;

    this.isDeleting.set(true);
    this.promoService.delete(target.khuyenMaiId).subscribe({
      next: (res) => {
        this.isDeleting.set(false);
        this.deletingItem.set(null);
        this.showToast(res.message || `Đã xóa mã ${target.maKhuyenMai}.`, 'success');
        this.loadData();
      },
      error: (err: HttpErrorResponse) => {
        this.isDeleting.set(false);
        this.deletingItem.set(null);
        this.showToast(
          err?.error?.message || 'Không thể xóa chương trình khuyến mãi.',
          'error'
        );
      },
    });
  }

  copyCode(code: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    this.copiedCode.set(code);
    this.showToast(`Đã sao chép mã ${code}`, 'success');
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      if (this.copiedCode() === code) this.copiedCode.set(null);
    }, 2000);
  }

  // ==================== FORMATTERS ====================

  formatCurrency(value: number | null | undefined): string {
    const num = Math.round(Number(value) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  formatDiscountLabel(item: { loaiGiamGia: KhuyenMaiDiscountType; giaTriGiam: number }): string {
    if (item.loaiGiamGia === 'PERCENT') {
      const pct = Number(item.giaTriGiam) || 0;
      const clean = Number.isInteger(pct) ? pct.toString() : pct.toFixed(1);
      return `Giảm ${clean}%`;
    }
    return `Giảm ${this.formatCurrency(item.giaTriGiam)}đ`;
  }

  formatDateTime(iso: string | null | undefined): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
  }

  getTimeHint(item: KhuyenMaiAdminItem): string {
    const now = Date.now();
    const start = new Date(item.ngayBatDau).getTime();
    const end = new Date(item.ngayKetThuc).getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) return '';

    if (now < start) {
      const days = Math.ceil((start - now) / (1000 * 60 * 60 * 24));
      return days <= 1 ? 'Bắt đầu trong hôm nay' : `Bắt đầu sau ${days} ngày`;
    }
    if (now > end) {
      return 'Đã quá hạn hiệu lực';
    }
    const leftDays = Math.ceil((end - now) / (1000 * 60 * 60 * 24));
    if (leftDays <= 1) {
      const leftHours = Math.max(1, Math.ceil((end - now) / (1000 * 60 * 60)));
      return `Còn ${leftHours} giờ`;
    }
    return `Còn ${leftDays} ngày`;
  }

  getQuotaPercent(item: KhuyenMaiAdminItem): number {
    if (item.soLuong === null) return 0;
    const total = item.soLuong + item.soLuotDaDung;
    if (total <= 0) return 100;
    return Math.min(100, Math.round((item.soLuotDaDung / total) * 100));
  }

  toggleWeekday(day: number): void {
    const current = this.formThuApDung();
    if (current.includes(day)) {
      this.formThuApDung.set(current.filter((d) => d !== day));
    } else {
      this.formThuApDung.set([...current, day]);
    }
  }

  setWeekdayPreset(days: number[]): void {
    this.formThuApDung.set([...days]);
  }

  formatWeekdaysCompact(raw: string | null | undefined): string {
    const nums = this.parseWeekdaysString(raw);
    if (nums.length === 0) return '';
    return nums
      .map((d) => this.weekdayOptions.find((o) => o.value === d)?.short ?? '')
      .filter(Boolean)
      .join(', ');
  }

  formatDateOnly(iso: string | null | undefined): string {
    if (!iso) return '';
    const parts = iso.slice(0, 10).split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
  }

  private parseWeekdaysString(raw: string | null | undefined): number[] {
    if (!raw) return [];
    return raw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  }

  private toDateTimeLocalInput(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
      date.getHours()
    )}:${pad(date.getMinutes())}`;
  }

  private normalizeDateTimeForApi(localStr: string): string {
    return localStr.length === 16 ? `${localStr}:00` : localStr;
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
