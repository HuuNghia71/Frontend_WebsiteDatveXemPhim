import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TimeoutError, forkJoin, timeout } from 'rxjs';
import { Phim } from '../../../core/models/phim.model';
import { PhongChieu } from '../../../core/models/phong-chieu.model';
import {
  CheckSuatChieuConflictResponse,
  CreateUpdateSuatChieuRequest,
  SuatChieuDetail,
} from '../../../core/models/suat-chieu.model';
import { PhimService } from '../../../core/services/phim.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { SuatChieuService } from '../../../core/services/suat-chieu.service';

const CLEANUP_BUFFER_MINUTES = 15;
const DEFAULT_BASE_PRICE = 75000;
const VIP_SURCHARGE = 25000;
const DOI_EXTRA = 10000;

@Component({
  selector: 'app-admin-suat-chieu',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-suat-chieu.html',
  styleUrl: './admin-suat-chieu.scss',
})
export class AdminSuatChieu implements OnInit, OnDestroy {
  private readonly suatChieuService = inject(SuatChieuService);
  private readonly phimService = inject(PhimService);
  private readonly phongChieuService = inject(PhongChieuService);

  // Reference & list data
  readonly suatChieus = signal<SuatChieuDetail[]>([]);
  readonly phims = signal<Phim[]>([]);
  readonly phongChieus = signal<PhongChieu[]>([]);

  // Loading & error states (separate initial load from refresh to prevent scroll jump)
  readonly isInitialLoading = signal(true);
  readonly isRefreshing = signal(false);
  readonly isSubmitting = signal(false);
  readonly isDeleting = signal(false);
  readonly isCheckingConflict = signal(false);
  readonly errorMessage = signal('');

  // Floating toast
  readonly toastMessage = signal('');
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Debounce timers
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private conflictTimer: ReturnType<typeof setTimeout> | null = null;
  private conflictRequestSeq = 0;

  // Date quick tabs (local YYYY-MM-DD)
  readonly todayIso = this.toLocalDateIso(new Date());
  readonly tomorrowIso = this.toLocalDateIso(this.addDays(new Date(), 1));

  // Filter state
  readonly activeDateTab = signal<'all' | 'today' | 'tomorrow' | 'custom'>('all');
  readonly filterNgay = signal('');
  readonly filterSearch = signal('');
  readonly filterPhongChieuId = signal<number | null>(null);
  readonly filterTrangThai = signal<string>('all');

  // Form state (Right column)
  readonly editingId = signal<number | null>(null);
  readonly editingItem = signal<SuatChieuDetail | null>(null);
  readonly editingHasTickets = signal(false);
  readonly formPhimId = signal<number>(0);
  readonly formPhongChieuId = signal<number>(0);
  readonly formNgayChieu = signal<string>(this.todayIso);
  readonly formGioBatDau = signal<string>('19:30');
  readonly formGiaVeCoBan = signal<number>(DEFAULT_BASE_PRICE);
  readonly formGiaVeVip = signal<number>(DEFAULT_BASE_PRICE + VIP_SURCHARGE);
  readonly formGiaVeDoi = signal<number>(DEFAULT_BASE_PRICE * 2 + DOI_EXTRA);
  readonly isVipPriceCustom = signal(false);
  readonly isDoiPriceCustom = signal(false);
  readonly formTrangThai = signal<string>('Dang mo ban');
  readonly formError = signal('');

  // Conflict check result
  readonly conflictResult = signal<CheckSuatChieuConflictResponse | null>(null);
  readonly conflictError = signal('');

  // Delete confirmation modal
  readonly deleteTarget = signal<SuatChieuDetail | null>(null);

  // Computed movie & room selections (only "Dang chieu" when adding)
  readonly availableMoviesForSelect = computed(() => {
    const dangChieuMovies = this.phims().filter(
      (p) => p.trangThai.toLowerCase() === 'dang chieu'
    );
    const editing = this.editingItem();
    if (editing && !dangChieuMovies.some((p) => p.phimId === editing.phimId)) {
      const existingFromAll = this.phims().find((p) => p.phimId === editing.phimId);
      if (existingFromAll) {
        return [existingFromAll, ...dangChieuMovies];
      }
      return [
        {
          phimId: editing.phimId,
          tenPhim: editing.tenPhim,
          moTa: null,
          daoDien: null,
          dienVien: null,
          thoiLuong: editing.thoiLuong,
          ngayKhoiChieu: null,
          ngayKetThuc: null,
          gioiHanDoTuoi: editing.gioiHanDoTuoi,
          poster: editing.poster,
          anhNen: null,
          trailer: null,
          ngonNgu: null,
          trangThai: 'Ngung chieu',
          theLoais: [],
          diemTrungBinh: 0,
          soLuotDanhGia: 0,
          tongSuatChieu: 0,
        },
        ...dangChieuMovies,
      ];
    }
    return dangChieuMovies;
  });

  readonly selectedPhim = computed(() => {
    const id = this.formPhimId();
    return this.availableMoviesForSelect().find((p) => p.phimId === id) ?? null;
  });

  readonly selectedPhong = computed(() => {
    const id = this.formPhongChieuId();
    return this.phongChieus().find((r) => r.phongChieuId === id) ?? null;
  });

  readonly defaultGiaVip = computed(() => Math.max(0, Number(this.formGiaVeCoBan()) || 0) + VIP_SURCHARGE);
  readonly defaultGiaDoi = computed(() => Math.max(0, Number(this.formGiaVeCoBan()) || 0) * 2 + DOI_EXTRA);

  // Local immediate preview of end time (movie duration + 15m cleanup)
  readonly estimatedTimePreview = computed(() => {
    const phim = this.selectedPhim();
    const ngay = this.formNgayChieu();
    const gio = this.formGioBatDau();
    if (!phim || !ngay || !gio) {
      return null;
    }

    const start = this.parseLocalDateTime(`${ngay}T${gio}:00`);
    if (!start) {
      return null;
    }

    const end = new Date(start.getTime() + phim.thoiLuong * 60000);
    const cleanupEnd = new Date(end.getTime() + CLEANUP_BUFFER_MINUTES * 60000);
    return {
      endTime: this.formatTimeFromDate(end),
      cleanupTime: this.formatTimeFromDate(cleanupEnd),
      crossesMidnight: end.getDate() !== start.getDate(),
    };
  });

  readonly canSubmitForm = computed(() => {
    if (this.isSubmitting() || this.isCheckingConflict()) {
      return false;
    }
    if (!this.formPhimId() || !this.formPhongChieuId() || !this.formNgayChieu() || !this.formGioBatDau()) {
      return false;
    }
    if (
      Number(this.formGiaVeCoBan()) < 0 ||
      Number(this.formGiaVeVip()) < 0 ||
      Number(this.formGiaVeDoi()) < 0
    ) {
      return false;
    }
    const bypassConflict = this.editingId() !== null && this.formTrangThai() === 'Da huy';
    if (!bypassConflict && this.conflictResult()?.hasConflict) {
      return false;
    }
    return true;
  });

  ngOnInit(): void {
    this.loadInitialData();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.conflictTimer) clearTimeout(this.conflictTimer);
  }

  private loadInitialData(): void {
    this.isInitialLoading.set(true);
    this.errorMessage.set('');

    forkJoin({
      suatChieus: this.suatChieuService.getAll(),
      phimsPaged: this.phimService.getAll('', 'Dang chieu', null, 1, 100),
      phongChieus: this.phongChieuService.getAll(),
    })
      .pipe(timeout(15000))
      .subscribe({
      next: ({ suatChieus, phimsPaged, phongChieus }) => {
        this.suatChieus.set(suatChieus);
        this.phims.set(phimsPaged.items);
        this.phongChieus.set(phongChieus);
        this.isInitialLoading.set(false);

        this.initializeDefaultFormSelection();
      },
      error: (err: unknown) => {
        this.isInitialLoading.set(false);
        this.errorMessage.set(
          err instanceof TimeoutError
            ? 'Tải dữ liệu suất chiếu quá lâu (hết thời gian chờ). Vui lòng khởi động lại Backend và thử lại.'
            : this.extractErrorMessage(
                err as HttpErrorResponse,
                'Không thể tải dữ liệu quản lý suất chiếu.'
              )
        );
      },
    });
  }

  private initializeDefaultFormSelection(): void {
    const activeMovies = this.availableMoviesForSelect();
    if (activeMovies.length > 0 && this.formPhimId() === 0) {
      this.formPhimId.set(activeMovies[0].phimId);
      this.adjustDateToMovieRange(activeMovies[0]);
    }

    const rooms = this.phongChieus();
    const activeRoom = rooms.find((r) => r.trangThai) ?? rooms[0];
    if (activeRoom && this.formPhongChieuId() === 0) {
      this.formPhongChieuId.set(activeRoom.phongChieuId);
    }

    if (this.formPhimId() > 0 && this.formPhongChieuId() > 0) {
      this.triggerConflictCheck(false);
    }
  }

  private adjustDateToMovieRange(phim: Phim): void {
    const current = this.formNgayChieu();
    if (phim.ngayKhoiChieu && current < phim.ngayKhoiChieu) {
      this.formNgayChieu.set(phim.ngayKhoiChieu);
    } else if (phim.ngayKetThuc && current > phim.ngayKetThuc) {
      this.formNgayChieu.set(phim.ngayKetThuc);
    }
  }

  // ==================== FILTER ACTIONS ====================

  selectDateTab(tab: 'all' | 'today' | 'tomorrow'): void {
    this.activeDateTab.set(tab);
    if (tab === 'all') {
      this.filterNgay.set('');
    } else if (tab === 'today') {
      this.filterNgay.set(this.todayIso);
    } else {
      this.filterNgay.set(this.tomorrowIso);
    }
    this.refreshList();
  }

  onCustomFilterDateChange(value: string): void {
    this.filterNgay.set(value);
    if (!value) {
      this.activeDateTab.set('all');
    } else if (value === this.todayIso) {
      this.activeDateTab.set('today');
    } else if (value === this.tomorrowIso) {
      this.activeDateTab.set('tomorrow');
    } else {
      this.activeDateTab.set('custom');
    }
    this.refreshList();
  }

  onSearchInput(value: string): void {
    this.filterSearch.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.refreshList();
    }, 280);
  }

  onFilterRoomChange(value: string): void {
    const parsed = Number(value);
    this.filterPhongChieuId.set(parsed > 0 ? parsed : null);
    this.refreshList();
  }

  onFilterStatusChange(value: string): void {
    this.filterTrangThai.set(value || 'all');
    this.refreshList();
  }

  resetFilters(): void {
    this.activeDateTab.set('all');
    this.filterNgay.set('');
    this.filterSearch.set('');
    this.filterPhongChieuId.set(null);
    this.filterTrangThai.set('all');
    this.refreshList();
  }

  refreshList(): void {
    this.isRefreshing.set(true);
    this.errorMessage.set('');

    this.suatChieuService
      .getAll({
        search: this.filterSearch(),
        ngay: this.filterNgay(),
        phongChieuId: this.filterPhongChieuId(),
        trangThai: this.filterTrangThai(),
      })
      .subscribe({
        next: (items) => {
          this.suatChieus.set(items);
          this.isRefreshing.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.isRefreshing.set(false);
          this.errorMessage.set(
            this.extractErrorMessage(err, 'Không thể tải danh sách suất chiếu.')
          );
        },
      });
  }

  // ==================== FORM ACTIONS ====================

  startCreateNew(): void {
    this.editingId.set(null);
    this.editingItem.set(null);
    this.editingHasTickets.set(false);
    this.formError.set('');
    this.formTrangThai.set('Dang mo ban');
    this.formGiaVeCoBan.set(DEFAULT_BASE_PRICE);
    this.formGiaVeVip.set(DEFAULT_BASE_PRICE + VIP_SURCHARGE);
    this.formGiaVeDoi.set(DEFAULT_BASE_PRICE * 2 + DOI_EXTRA);
    this.isVipPriceCustom.set(false);
    this.isDoiPriceCustom.set(false);
    this.formGioBatDau.set('19:30');
    this.formNgayChieu.set(this.filterNgay() || this.todayIso);

    const activeMovies = this.availableMoviesForSelect();
    if (activeMovies.length > 0) {
      this.formPhimId.set(activeMovies[0].phimId);
      this.adjustDateToMovieRange(activeMovies[0]);
    } else {
      this.formPhimId.set(0);
    }

    const activeRoom = this.phongChieus().find((r) => r.trangThai) ?? this.phongChieus()[0];
    if (activeRoom) {
      this.formPhongChieuId.set(activeRoom.phongChieuId);
    }

    this.scheduleConflictCheck();
  }

  startEdit(item: SuatChieuDetail): void {
    this.editingId.set(item.suatChieuId);
    this.editingItem.set(item);
    this.editingHasTickets.set(item.soGheDaDat > 0);
    this.formError.set('');
    this.formPhimId.set(item.phimId);
    this.formPhongChieuId.set(item.phongChieuId);
    this.formNgayChieu.set(this.extractDatePart(item.thoiGianBatDau));
    this.formGioBatDau.set(this.extractTimePart(item.thoiGianBatDau));
    this.formGiaVeCoBan.set(item.giaVeCoBan);
    this.formGiaVeVip.set(item.giaVeVip);
    this.formGiaVeDoi.set(item.giaVeDoi);
    this.isVipPriceCustom.set(item.giaVeVip !== item.giaVeCoBan + VIP_SURCHARGE);
    this.isDoiPriceCustom.set(item.giaVeDoi !== item.giaVeCoBan * 2 + DOI_EXTRA);
    this.formTrangThai.set(item.trangThai);
    this.triggerConflictCheck(false);
  }

  onFormPhimChange(value: string | number): void {
    const id = Number(value);
    this.formPhimId.set(id);
    const phim = this.phims().find((p) => p.phimId === id);
    if (phim && this.editingId() === null) {
      this.adjustDateToMovieRange(phim);
    }
    this.formError.set('');
    this.scheduleConflictCheck();
  }

  onFormPhongChange(value: string | number): void {
    this.formPhongChieuId.set(Number(value));
    this.formError.set('');
    this.scheduleConflictCheck();
  }

  onFormNgayChange(value: string): void {
    this.formNgayChieu.set(value);
    this.formError.set('');
    this.scheduleConflictCheck();
  }

  onFormGioChange(value: string): void {
    this.formGioBatDau.set(value);
    this.formError.set('');
    this.scheduleConflictCheck();
  }

  onPriceInput(tier: 'base' | 'vip' | 'doi', event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '');
    const numericValue = digits ? Number(digits) : 0;

    if (tier === 'base') {
      this.onFormGiaVeChange(numericValue);
    } else if (tier === 'vip') {
      this.onFormGiaVipChange(numericValue);
    } else {
      this.onFormGiaDoiChange(numericValue);
    }

    input.value = digits ? this.formatNumberWithComma(numericValue) : '';
  }

  onPriceBlur(tier: 'base' | 'vip' | 'doi', event: Event): void {
    const input = event.target as HTMLInputElement;
    const currentVal =
      tier === 'base'
        ? this.formGiaVeCoBan()
        : tier === 'vip'
          ? this.formGiaVeVip()
          : this.formGiaVeDoi();
    input.value = this.formatNumberWithComma(currentVal);
  }

  onFormGiaVeChange(value: string | number): void {
    const parsed = Number(value);
    const safeBase = Number.isFinite(parsed) ? parsed : 0;
    this.formGiaVeCoBan.set(safeBase);
    const nonNegativeBase = Math.max(0, safeBase);
    if (!this.isVipPriceCustom()) {
      this.formGiaVeVip.set(nonNegativeBase + VIP_SURCHARGE);
    }
    if (!this.isDoiPriceCustom()) {
      this.formGiaVeDoi.set(nonNegativeBase * 2 + DOI_EXTRA);
    }
    this.formError.set('');
  }

  onFormGiaVipChange(value: string | number): void {
    const parsed = Number(value);
    const safeVal = Number.isFinite(parsed) ? parsed : 0;
    this.formGiaVeVip.set(safeVal);
    this.isVipPriceCustom.set(safeVal !== this.defaultGiaVip());
    this.formError.set('');
  }

  onFormGiaDoiChange(value: string | number): void {
    const parsed = Number(value);
    const safeVal = Number.isFinite(parsed) ? parsed : 0;
    this.formGiaVeDoi.set(safeVal);
    this.isDoiPriceCustom.set(safeVal !== this.defaultGiaDoi());
    this.formError.set('');
  }

  resetVipPrice(): void {
    this.formGiaVeVip.set(this.defaultGiaVip());
    this.isVipPriceCustom.set(false);
  }

  resetDoiPrice(): void {
    this.formGiaVeDoi.set(this.defaultGiaDoi());
    this.isDoiPriceCustom.set(false);
  }

  onFormTrangThaiChange(value: string): void {
    this.formTrangThai.set(value);
    this.formError.set('');
  }

  private scheduleConflictCheck(): void {
    if (this.conflictTimer) clearTimeout(this.conflictTimer);
    this.conflictTimer = setTimeout(() => {
      this.triggerConflictCheck(false);
    }, 220);
  }

  triggerConflictCheck(showToastOnResult = true): void {
    const phimId = this.formPhimId();
    const phongChieuId = this.formPhongChieuId();
    const ngay = this.formNgayChieu();
    const gio = this.formGioBatDau();

    if (!phimId || !phongChieuId || !ngay || !gio) {
      this.conflictResult.set(null);
      this.conflictError.set('');
      return;
    }

    const requestSeq = ++this.conflictRequestSeq;
    this.isCheckingConflict.set(true);
    this.conflictError.set('');

    this.suatChieuService
      .checkConflict({
        excludeSuatChieuId: this.editingId(),
        phimId,
        phongChieuId,
        thoiGianBatDau: `${ngay}T${gio}:00`,
      })
      .subscribe({
        next: (res) => {
          if (requestSeq !== this.conflictRequestSeq) return;
          this.isCheckingConflict.set(false);
          this.conflictResult.set(res);
          if (showToastOnResult) {
            this.showToast(
              res.hasConflict ? 'Phát hiện trùng lịch chiếu!' : 'Khung giờ hợp lệ, không bị trùng.',
              res.hasConflict ? 'error' : 'success'
            );
          }
        },
        error: (err: HttpErrorResponse) => {
          if (requestSeq !== this.conflictRequestSeq) return;
          this.isCheckingConflict.set(false);
          this.conflictResult.set(null);
          this.conflictError.set(
            this.extractErrorMessage(err, 'Không thể kiểm tra trùng lịch chiếu.')
          );
        },
      });
  }

  submitForm(): void {
    this.formError.set('');

    const phimId = this.formPhimId();
    const phongChieuId = this.formPhongChieuId();
    const ngay = this.formNgayChieu();
    const gio = this.formGioBatDau();
    const giaVe = Number(this.formGiaVeCoBan());
    const giaVip = Number(this.formGiaVeVip());
    const giaDoi = Number(this.formGiaVeDoi());

    if (!phimId) {
      this.formError.set('Vui lòng chọn phim.');
      return;
    }
    if (!phongChieuId) {
      this.formError.set('Vui lòng chọn phòng chiếu.');
      return;
    }
    if (!ngay || !gio) {
      this.formError.set('Vui lòng chọn đầy đủ ngày chiếu và giờ bắt đầu.');
      return;
    }
    if (!Number.isFinite(giaVe) || giaVe < 0) {
      this.formError.set('Giá vé cơ bản phải lớn hơn hoặc bằng 0.');
      return;
    }
    if (!Number.isFinite(giaVip) || giaVip < 0) {
      this.formError.set('Giá ghế VIP phải lớn hơn hoặc bằng 0.');
      return;
    }
    if (!Number.isFinite(giaDoi) || giaDoi < 0) {
      this.formError.set('Giá ghế Đôi phải lớn hơn hoặc bằng 0.');
      return;
    }

    const payload: CreateUpdateSuatChieuRequest = {
      phimId,
      phongChieuId,
      thoiGianBatDau: `${ngay}T${gio}:00`,
      giaVeCoBan: giaVe,
      giaVeVip: giaVip,
      giaVeDoi: giaDoi,
      trangThai: this.formTrangThai(),
    };

    const currentEditId = this.editingId();
    this.isSubmitting.set(true);

    const request$ =
      currentEditId !== null
        ? this.suatChieuService.update(currentEditId, payload)
        : this.suatChieuService.create(payload);

    request$.subscribe({
      next: (saved) => {
        this.isSubmitting.set(false);

        if (currentEditId !== null) {
          this.applyInPlaceUpdate(saved);
          this.showToast('Đã cập nhật suất chiếu thành công.', 'success');
          this.editingId.set(null);
          this.editingItem.set(null);
          this.editingHasTickets.set(false);
        } else {
          this.applyInPlaceInsert(saved);
          this.showToast(
            `Đã tạo suất chiếu "${saved.tenPhim}" lúc ${this.formatTime(saved.thoiGianBatDau)}.`,
            'success'
          );
        }

        this.triggerConflictCheck(false);
      },
      error: (err: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        const message = this.extractErrorMessage(err, 'Không thể lưu suất chiếu.');
        this.formError.set(message);
        this.showToast(message, 'error');
      },
    });
  }

  private applyInPlaceInsert(item: SuatChieuDetail): void {
    if (!this.matchesCurrentFilters(item)) {
      return;
    }
    const updated = [...this.suatChieus(), item].sort((a, b) =>
      a.thoiGianBatDau.localeCompare(b.thoiGianBatDau)
    );
    this.suatChieus.set(updated);
  }

  private applyInPlaceUpdate(item: SuatChieuDetail): void {
    if (!this.matchesCurrentFilters(item)) {
      this.suatChieus.set(this.suatChieus().filter((s) => s.suatChieuId !== item.suatChieuId));
      return;
    }
    const updated = this.suatChieus()
      .map((s) => (s.suatChieuId === item.suatChieuId ? item : s))
      .sort((a, b) => a.thoiGianBatDau.localeCompare(b.thoiGianBatDau));
    this.suatChieus.set(updated);
  }

  private matchesCurrentFilters(item: SuatChieuDetail): boolean {
    const ngay = this.filterNgay();
    if (ngay && this.extractDatePart(item.thoiGianBatDau) !== ngay) {
      return false;
    }

    const roomId = this.filterPhongChieuId();
    if (roomId && item.phongChieuId !== roomId) {
      return false;
    }

    const status = this.filterTrangThai();
    if (status && status !== 'all' && item.trangThai.toLowerCase() !== status.toLowerCase()) {
      return false;
    }

    const q = this.filterSearch().trim().toLowerCase();
    if (
      q &&
      !item.tenPhim.toLowerCase().includes(q) &&
      !item.tenPhong.toLowerCase().includes(q)
    ) {
      return false;
    }

    return true;
  }

  // ==================== DELETE ACTIONS ====================

  openDeleteModal(item: SuatChieuDetail): void {
    this.deleteTarget.set(item);
  }

  closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.deleteTarget.set(null);
  }

  confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;

    this.isDeleting.set(true);
    this.suatChieuService.delete(target.suatChieuId).subscribe({
      next: (res) => {
        this.isDeleting.set(false);
        this.deleteTarget.set(null);

        this.suatChieus.set(
          this.suatChieus().filter((s) => s.suatChieuId !== target.suatChieuId)
        );

        if (this.editingId() === target.suatChieuId) {
          this.startCreateNew();
        } else {
          this.triggerConflictCheck(false);
        }

        this.showToast(res.message || 'Đã xóa suất chiếu thành công.', 'success');
      },
      error: (err: HttpErrorResponse) => {
        this.isDeleting.set(false);
        this.deleteTarget.set(null);
        this.showToast(this.extractErrorMessage(err, 'Không thể xóa suất chiếu.'), 'error');
      },
    });
  }

  // ==================== DISPLAY HELPERS ====================

  isShowtimeEnded(item: SuatChieuDetail): boolean {
    const end = this.parseLocalDateTime(item.thoiGianKetThuc);
    return end !== null && end.getTime() < Date.now();
  }

  isShowtimeRunning(item: SuatChieuDetail): boolean {
    const start = this.parseLocalDateTime(item.thoiGianBatDau);
    const end = this.parseLocalDateTime(item.thoiGianKetThuc);
    if (!start || !end) return false;
    const now = Date.now();
    return start.getTime() <= now && now <= end.getTime();
  }

  getStatusBadge(item: SuatChieuDetail): { label: string; cssClass: string } {
    const status = item.trangThai.toLowerCase();
    if (status === 'da huy') {
      return { label: 'Đã hủy', cssClass: 'status-pill--cancelled' };
    }
    if (status === 'hoan tat') {
      return { label: 'Hoàn tất', cssClass: 'status-pill--past' };
    }
    if (this.isShowtimeEnded(item)) {
      return { label: 'Đã qua giờ', cssClass: 'status-pill--past' };
    }
    if (this.isShowtimeRunning(item)) {
      return { label: 'Đang chiếu', cssClass: 'status-pill--live' };
    }
    if (status === 'dang mo ban') {
      const ratio = item.tongSoGhe > 0 ? item.soGheDaDat / item.tongSoGhe : 0;
      if (ratio >= 0.85) {
        return { label: 'Sắp đầy', cssClass: 'status-pill--warning' };
      }
      return { label: 'Đang mở bán', cssClass: 'status-pill--open' };
    }
    if (status === 'da dong') {
      return { label: 'Đã đóng', cssClass: 'status-pill--closed' };
    }
    return { label: item.trangThai, cssClass: 'status-pill--closed' };
  }

  getOccupancyPercent(item: SuatChieuDetail): number {
    if (!item.tongSoGhe || item.tongSoGhe <= 0) return 0;
    return Math.min(100, Math.round((item.soGheDaDat / item.tongSoGhe) * 100));
  }

  formatNumberWithComma(amount: number): string {
    return new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(amount || 0)));
  }

  formatCurrency(amount: number): string {
    return this.formatNumberWithComma(amount) + 'đ';
  }

  formatDateShort(isoDate: string): string {
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}`;
  }

  formatDateFull(isoOrDateTime: string | null): string {
    if (!isoOrDateTime) return '—';
    const datePart = this.extractDatePart(isoOrDateTime);
    const parts = datePart.split('-');
    if (parts.length !== 3) return isoOrDateTime;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  formatTime(dateTimeStr: string): string {
    return this.extractTimePart(dateTimeStr);
  }

  formatAgeRating(age: number | null): string {
    if (age === null || age === undefined) return '';
    return age === 0 ? 'P' : `T${age}`;
  }

  private extractDatePart(value: string): string {
    if (!value) return '';
    return value.includes('T') ? value.split('T')[0] : value.slice(0, 10);
  }

  private extractTimePart(value: string): string {
    if (!value) return '';
    const timePart = value.includes('T') ? value.split('T')[1] : value;
    return timePart.slice(0, 5);
  }

  private parseLocalDateTime(localIso: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(localIso);
    if (!match) return null;
    return new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      0
    );
  }

  private formatTimeFromDate(d: Date): string {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  private toLocalDateIso(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  private showToast(message: string, type: 'success' | 'error'): void {
    this.toastMessage.set(message);
    this.toastType.set(type);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3600);
  }

  private extractErrorMessage(err: HttpErrorResponse, fallback: string): string {
    const body = err.error;
    if (typeof body === 'string' && body.trim()) {
      return body;
    }
    if (body && typeof body === 'object') {
      if (typeof body.message === 'string' && body.message.trim()) {
        return body.message;
      }
      if (body.errors && typeof body.errors === 'object') {
        const firstKey = Object.keys(body.errors)[0];
        const firstVal = body.errors[firstKey];
        if (Array.isArray(firstVal) && firstVal.length > 0) {
          return String(firstVal[0]);
        }
      }
    }
    return fallback;
  }
}
