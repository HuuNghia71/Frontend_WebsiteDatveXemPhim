import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  CreateUpdatePhimRequest,
  Phim,
  PhimDanhGia,
  PhimSuatChieuTheoNgay,
} from '../../../core/models/phim.model';
import { TheLoai } from '../../../core/models/the-loai.model';
import { PhimService } from '../../../core/services/phim.service';
import { TheLoaiService } from '../../../core/services/the-loai.service';
import { UploadService } from '../../../core/services/upload.service';
import {
  ImageQualityBadge,
  enhanceImageFileForUpload,
  enhanceImageUrlToFile,
  evaluateImageQuality,
  inspectImageFromUrl,
} from '../../../core/utils/image-enhancer.util';

type StatusTab = 'all' | 'Dang chieu' | 'Sap chieu' | 'Ngung chieu';
type ViewMode = 'grid' | 'table';

@Component({
  selector: 'app-admin-phim',
  imports: [FormsModule, ReactiveFormsModule],
  templateUrl: './admin-phim.html',
  styleUrl: './admin-phim.scss',
})
export class AdminPhim implements OnInit {
  @ViewChild('showtimesPanelRef') showtimesPanelRef?: ElementRef<HTMLElement>;

  private readonly phimService = inject(PhimService);
  private readonly theLoaiService = inject(TheLoaiService);
  private readonly uploadService = inject(UploadService);
  private readonly fb = inject(FormBuilder);

  protected readonly movies = signal<Phim[]>([]);
  protected readonly allGenres = signal<TheLoai[]>([]);
  protected readonly totalMoviesCount = signal(0);

  // Phân trang: mỗi trang tải tối đa 9 bộ phim từ Backend
  protected readonly pageSize = 9;
  protected readonly currentPage = signal(1);
  protected readonly totalPages = signal(1);
  protected readonly totalFilteredCount = signal(0);

  protected readonly isInitialLoading = signal(true);
  protected readonly isRefreshing = signal(false);
  protected readonly loadError = signal('');
  protected readonly toastMessage = signal('');

  protected readonly statusFilter = signal<StatusTab>('all');
  protected selectedGenreId: number = 0;
  protected searchQuery = '';
  protected readonly viewMode = signal<ViewMode>('grid');

  // Inline Showtimes Panel (hiển thị ngay bên dưới khung phim)
  protected readonly selectedShowtimeMovie = signal<Phim | null>(null);
  protected readonly selectedShowtimeDate = signal<string>('');
  protected readonly showtimeSchedule = signal<PhimSuatChieuTheoNgay | null>(null);
  protected readonly isLoadingShowtimes = signal(false);
  protected readonly showtimeError = signal('');

  // Reviews Modal
  protected readonly reviewsMovie = signal<Phim | null>(null);
  protected readonly reviewsList = signal<PhimDanhGia[]>([]);
  protected readonly isLoadingReviews = signal(false);
  protected readonly reviewsError = signal('');

  // Add / Edit Modal
  protected readonly isModalOpen = signal(false);
  protected readonly editingMovie = signal<Phim | null>(null);
  protected readonly selectedFormGenreIds = signal<number[]>([]);
  protected readonly isUploadingPoster = signal(false);
  protected readonly isUploadingBackdrop = signal(false);
  protected readonly autoEnhanceUploads = signal(true);
  protected readonly posterQuality = signal<ImageQualityBadge | null>(null);
  protected readonly backdropQuality = signal<ImageQualityBadge | null>(null);
  protected readonly isSaving = signal(false);
  protected readonly modalError = signal('');

  // Delete Modal
  protected readonly deletingMovie = signal<Phim | null>(null);
  protected readonly isDeleting = signal(false);
  protected readonly deleteError = signal('');

  protected readonly movieForm = this.fb.nonNullable.group({
    tenPhim: ['', [Validators.required, Validators.maxLength(200)]],
    thoiLuong: [120, [Validators.required, Validators.min(1), Validators.max(600)]],
    ngayKhoiChieu: ['', [Validators.required]],
    ngayKetThuc: [''],
    gioiHanDoTuoi: [13],
    trangThai: ['Dang chieu', [Validators.required]],
    daoDien: ['', [Validators.maxLength(150)]],
    dienVien: ['', [Validators.maxLength(500)]],
    ngonNgu: ['Tiếng Việt - Phụ đề', [Validators.maxLength(50)]],
    poster: ['', [Validators.maxLength(500)]],
    anhNen: ['', [Validators.maxLength(500)]],
    trailer: ['', [Validators.maxLength(500)]],
    moTa: [''],
  });

  ngOnInit(): void {
    this.loadGenres();
    this.loadMovies(true);
  }

  protected loadGenres(): void {
    this.theLoaiService.getAll().subscribe({
      next: (list) => this.allGenres.set(list),
      error: () => {
        // Ignore non-blocking genre dropdown error
      },
    });
  }

  protected loadMovies(initial = false): void {
    if (initial) {
      this.isInitialLoading.set(true);
    } else {
      this.isRefreshing.set(true);
    }
    this.loadError.set('');

    const status = this.statusFilter();
    const genreId = this.selectedGenreId > 0 ? this.selectedGenreId : null;

    this.phimService
      .getAll(this.searchQuery, status, genreId, this.currentPage(), this.pageSize)
      .subscribe({
        next: (res) => {
          this.movies.set(res.items);
          this.currentPage.set(res.page);
          this.totalPages.set(res.totalPages);
          this.totalFilteredCount.set(res.totalCount);
          this.totalMoviesCount.set(res.totalAllCount);
          this.isInitialLoading.set(false);
          this.isRefreshing.set(false);
        },
        error: (err) => {
          this.isInitialLoading.set(false);
          this.isRefreshing.set(false);
          this.loadError.set(err.error?.message || 'Không thể tải danh sách phim từ máy chủ.');
        },
      });
  }

  protected setStatusFilter(status: StatusTab): void {
    if (this.statusFilter() === status) return;
    this.statusFilter.set(status);
    this.currentPage.set(1);
    this.loadMovies(false);
  }

  protected onFilterChange(): void {
    this.currentPage.set(1);
    this.loadMovies(false);
  }

  protected goToPage(page: number): void {
    const target = Math.max(1, Math.min(page, this.totalPages()));
    if (target === this.currentPage()) return;
    this.currentPage.set(target);
    this.loadMovies(false);
  }

  protected setViewMode(mode: ViewMode): void {
    this.viewMode.set(mode);
  }

  // ==================== INLINE SHOWTIMES PANEL ====================
  protected toggleShowtimesPanel(movie: Phim): void {
    const current = this.selectedShowtimeMovie();
    if (current && current.phimId === movie.phimId) {
      this.closeShowtimesPanel();
      return;
    }

    this.selectedShowtimeMovie.set(movie);
    const defaultDate = this.resolveInitialShowtimeDate(movie);
    this.selectedShowtimeDate.set(defaultDate);
    this.fetchShowtimes(movie.phimId, defaultDate);

    setTimeout(() => {
      this.showtimesPanelRef?.nativeElement.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }, 60);
  }

  protected closeShowtimesPanel(): void {
    this.selectedShowtimeMovie.set(null);
    this.showtimeSchedule.set(null);
    this.showtimeError.set('');
  }

  protected shiftShowtimeDate(deltaDays: number): void {
    const movie = this.selectedShowtimeMovie();
    if (!movie) return;

    const currentIso = this.selectedShowtimeDate() || this.getTodayIso();
    const nextIso = this.addDaysIso(currentIso, deltaDays);
    this.selectedShowtimeDate.set(nextIso);
    this.fetchShowtimes(movie.phimId, nextIso);
  }

  protected onPickShowtimeDate(newDate: string): void {
    const movie = this.selectedShowtimeMovie();
    if (!movie || !newDate) return;
    this.selectedShowtimeDate.set(newDate);
    this.fetchShowtimes(movie.phimId, newDate);
  }

  private fetchShowtimes(phimId: number, ngayIso: string): void {
    this.isLoadingShowtimes.set(true);
    this.showtimeError.set('');

    this.phimService.getSuatChieusByDate(phimId, ngayIso).subscribe({
      next: (data) => {
        this.showtimeSchedule.set(data);
        this.isLoadingShowtimes.set(false);
      },
      error: (err) => {
        this.isLoadingShowtimes.set(false);
        this.showtimeError.set(
          err.error?.message || 'Không thể tải lịch chiếu của phim.'
        );
      },
    });
  }

  /**
   * Ngày mặc định khi bấm xem suất chiếu:
   * - Nếu ngày hiện tại nằm trong khoảng [ngayKhoiChieu, ngayKetThuc] -> hiển thị ngày hiện tại.
   * - Nếu chưa tới ngày khởi chiếu hoặc đã qua ngày kết thúc -> hiển thị ngayKhoiChieu.
   */
  private resolveInitialShowtimeDate(movie: Phim): string {
    const today = this.getTodayIso();
    const start = movie.ngayKhoiChieu;
    const end = movie.ngayKetThuc;

    const isInSchedule =
      (!start || today >= start) &&
      (!end || today <= end);

    if (isInSchedule) {
      return today;
    }

    return start || today;
  }

  // ==================== REVIEWS MODAL ====================
  protected openReviewsModal(movie: Phim): void {
    this.reviewsMovie.set(movie);
    this.reviewsList.set([]);
    this.reviewsError.set('');
    this.isLoadingReviews.set(true);

    this.phimService.getDanhGias(movie.phimId).subscribe({
      next: (list) => {
        this.reviewsList.set(list);
        this.isLoadingReviews.set(false);
      },
      error: (err) => {
        this.isLoadingReviews.set(false);
        this.reviewsError.set(err.error?.message || 'Không thể tải đánh giá phim.');
      },
    });
  }

  protected closeReviewsModal(): void {
    this.reviewsMovie.set(null);
  }

  // ==================== ADD / EDIT MODAL ====================
  protected openCreateModal(): void {
    this.editingMovie.set(null);
    this.modalError.set('');
    this.selectedFormGenreIds.set([]);
    this.movieForm.reset({
      tenPhim: '',
      thoiLuong: 120,
      ngayKhoiChieu: this.getTodayIso(),
      ngayKetThuc: '',
      gioiHanDoTuoi: 13,
      trangThai: 'Dang chieu',
      daoDien: '',
      dienVien: '',
      ngonNgu: 'Tiếng Việt - Phụ đề',
      poster: '',
      anhNen: '',
      trailer: '',
      moTa: '',
    });
    this.posterQuality.set(null);
    this.backdropQuality.set(null);
    this.isModalOpen.set(true);
  }

  protected openEditModal(movie: Phim): void {
    this.editingMovie.set(movie);
    this.modalError.set('');
    this.selectedFormGenreIds.set(movie.theLoais.map((t) => t.theLoaiId));
    this.movieForm.reset({
      tenPhim: movie.tenPhim,
      thoiLuong: movie.thoiLuong,
      ngayKhoiChieu: movie.ngayKhoiChieu ?? this.getTodayIso(),
      ngayKetThuc: movie.ngayKetThuc ?? '',
      gioiHanDoTuoi: movie.gioiHanDoTuoi ?? 0,
      trangThai: movie.trangThai,
      daoDien: movie.daoDien ?? '',
      dienVien: movie.dienVien ?? '',
      ngonNgu: movie.ngonNgu ?? '',
      poster: movie.poster ?? '',
      anhNen: movie.anhNen ?? '',
      trailer: movie.trailer ?? '',
      moTa: movie.moTa ?? '',
    });
    this.syncStatusWithDates();
    this.isModalOpen.set(true);
    void this.refreshImageQuality('poster', movie.poster ?? '');
    void this.refreshImageQuality('backdrop', movie.anhNen ?? '');
  }

  protected closeModal(): void {
    if (this.isSaving() || this.isUploadingPoster() || this.isUploadingBackdrop()) return;
    this.isModalOpen.set(false);
  }

  protected onPosterUrlInput(): void {
    void this.refreshImageQuality('poster', this.movieForm.controls.poster.value);
  }

  protected onBackdropUrlInput(): void {
    void this.refreshImageQuality('backdrop', this.movieForm.controls.anhNen.value);
  }

  protected async refreshImageQuality(kind: 'poster' | 'backdrop', url: string): Promise<void> {
    const trimmed = (url || '').trim();
    if (!trimmed) {
      if (kind === 'poster') this.posterQuality.set(null);
      else this.backdropQuality.set(null);
      return;
    }
    const dims = await inspectImageFromUrl(trimmed);
    const badge = dims ? evaluateImageQuality(dims.width, dims.height, kind) : null;
    if (kind === 'poster') this.posterQuality.set(badge);
    else this.backdropQuality.set(badge);
  }

  protected async onPosterFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.modalError.set('Vui lòng chọn đúng file hình ảnh (.jpg, .png, .webp).');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      this.modalError.set('Dung lượng ảnh tối đa là 15 MB.');
      return;
    }

    this.isUploadingPoster.set(true);
    this.modalError.set('');

    const processed = await enhanceImageFileForUpload(file, 'poster', this.autoEnhanceUploads());

    this.uploadService.uploadPoster(processed.file).subscribe({
      next: (res) => {
        this.isUploadingPoster.set(false);
        this.movieForm.controls.poster.setValue(res.url);
        void this.refreshImageQuality('poster', res.url);
        this.showToast(
          processed.wasUpscaled
            ? `Đã tự động nâng nét Poster (${processed.origW}×${processed.origH} → ${processed.newW}×${processed.newH} px) và tải lên!`
            : 'Đã tải ảnh poster lên máy chủ.'
        );
      },
      error: (err) => {
        this.isUploadingPoster.set(false);
        this.modalError.set(
          err.error?.message || 'Không thể tải ảnh poster lên máy chủ.'
        );
      },
    });
  }

  protected async enhanceExistingImage(kind: 'poster' | 'backdrop'): Promise<void> {
    const currentUrl =
      kind === 'poster'
        ? this.movieForm.controls.poster.value
        : this.movieForm.controls.anhNen.value;
    if (!currentUrl?.trim()) return;

    if (kind === 'poster') this.isUploadingPoster.set(true);
    else this.isUploadingBackdrop.set(true);
    this.modalError.set('');

    const processed = await enhanceImageUrlToFile(currentUrl, kind);
    if (!processed) {
      if (kind === 'poster') this.isUploadingPoster.set(false);
      else this.isUploadingBackdrop.set(false);
      this.modalError.set(
        'Không thể xử lý trực tiếp URL ảnh ngoài do giới hạn CORS. Hãy tải file ảnh về máy rồi chọn tải lên.'
      );
      return;
    }

    if (!processed.wasUpscaled) {
      if (kind === 'poster') this.isUploadingPoster.set(false);
      else this.isUploadingBackdrop.set(false);
      this.showToast('Ảnh này đã đạt chuẩn độ phân giải HD rồi.');
      return;
    }

    const req$ =
      kind === 'poster'
        ? this.uploadService.uploadPoster(processed.file)
        : this.uploadService.uploadBackdrop(processed.file);

    req$.subscribe({
      next: (res) => {
        if (kind === 'poster') {
          this.isUploadingPoster.set(false);
          this.movieForm.controls.poster.setValue(res.url);
        } else {
          this.isUploadingBackdrop.set(false);
          this.movieForm.controls.anhNen.setValue(res.url);
        }
        void this.refreshImageQuality(kind, res.url);
        this.showToast(
          `Đã nâng nét thành công (${processed.origW}×${processed.origH} → ${processed.newW}×${processed.newH} px)!`
        );
      },
      error: (err) => {
        if (kind === 'poster') this.isUploadingPoster.set(false);
        else this.isUploadingBackdrop.set(false);
        this.modalError.set(err.error?.message || 'Không thể lưu ảnh đã nâng nét.');
      },
    });
  }

  protected clearPoster(): void {
    this.movieForm.controls.poster.setValue('');
    this.posterQuality.set(null);
  }

  protected async onBackdropFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.modalError.set('Vui lòng chọn đúng file hình ảnh (.jpg, .png, .webp).');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      this.modalError.set('Dung lượng ảnh tối đa là 15 MB.');
      return;
    }

    this.isUploadingBackdrop.set(true);
    this.modalError.set('');

    const processed = await enhanceImageFileForUpload(file, 'backdrop', this.autoEnhanceUploads());

    this.uploadService.uploadBackdrop(processed.file).subscribe({
      next: (res) => {
        this.isUploadingBackdrop.set(false);
        this.movieForm.controls.anhNen.setValue(res.url);
        void this.refreshImageQuality('backdrop', res.url);
        this.showToast(
          processed.wasUpscaled
            ? `Đã tự động nâng nét Ảnh nền (${processed.origW}×${processed.origH} → ${processed.newW}×${processed.newH} px) và tải lên!`
            : 'Đã tải ảnh nền (16:9) lên máy chủ.'
        );
      },
      error: (err) => {
        this.isUploadingBackdrop.set(false);
        this.modalError.set(
          err.error?.message || 'Không thể tải ảnh nền lên máy chủ.'
        );
      },
    });
  }

  protected clearBackdrop(): void {
    this.movieForm.controls.anhNen.setValue('');
    this.backdropQuality.set(null);
  }

  protected isGenreSelected(theLoaiId: number): boolean {
    return this.selectedFormGenreIds().includes(theLoaiId);
  }

  protected toggleFormGenre(theLoaiId: number): void {
    this.selectedFormGenreIds.update((ids) =>
      ids.includes(theLoaiId) ? ids.filter((id) => id !== theLoaiId) : [...ids, theLoaiId]
    );
  }

  protected onDateChanged(): void {
    this.syncStatusWithDates();
  }

  protected isStatusOptionAllowed(status: 'Dang chieu' | 'Sap chieu' | 'Ngung chieu'): boolean {
    const start = this.movieForm.controls.ngayKhoiChieu.value;
    const end = this.movieForm.controls.ngayKetThuc.value;
    if (!start) return true;

    const today = this.getTodayIso();
    if (start > today) {
      return status === 'Sap chieu';
    }
    if (end && end < today) {
      return status === 'Ngung chieu';
    }
    return status === 'Dang chieu' || status === 'Ngung chieu';
  }

  protected getStatusConstraintHint(): string {
    const start = this.movieForm.controls.ngayKhoiChieu.value;
    const end = this.movieForm.controls.ngayKetThuc.value;
    if (!start) return '';

    const today = this.getTodayIso();
    if (end && start > end) {
      return 'Ngày khởi chiếu không được lớn hơn ngày kết thúc.';
    }
    if (start > today) {
      return 'Ngày khởi chiếu lớn hơn hôm nay → chỉ cho phép trạng thái "Sắp chiếu".';
    }
    if (end && end < today) {
      return 'Ngày kết thúc đã qua → chỉ cho phép trạng thái "Ngừng chiếu".';
    }
    return 'Phim đã tới ngày chiếu → cho phép "Đang chiếu" hoặc "Ngừng chiếu".';
  }

  private syncStatusWithDates(): void {
    const start = this.movieForm.controls.ngayKhoiChieu.value;
    const end = this.movieForm.controls.ngayKetThuc.value;
    if (!start) return;

    const today = this.getTodayIso();
    const currentStatus = this.movieForm.controls.trangThai.value;

    if (start > today) {
      if (currentStatus !== 'Sap chieu') {
        this.movieForm.controls.trangThai.setValue('Sap chieu');
      }
    } else if (end && end < today) {
      if (currentStatus !== 'Ngung chieu') {
        this.movieForm.controls.trangThai.setValue('Ngung chieu');
      }
    } else if (currentStatus === 'Sap chieu') {
      this.movieForm.controls.trangThai.setValue('Dang chieu');
    }
  }

  protected onSubmitForm(): void {
    if (this.movieForm.invalid) {
      this.movieForm.markAllAsTouched();
      this.modalError.set('Vui lòng kiểm tra lại các trường bắt buộc.');
      return;
    }

    if (this.selectedFormGenreIds().length === 0) {
      this.modalError.set('Vui lòng chọn ít nhất 1 thể loại cho phim.');
      return;
    }

    const raw = this.movieForm.getRawValue();
    const start = raw.ngayKhoiChieu;
    const end = raw.ngayKetThuc;
    const today = this.getTodayIso();

    if (!start) {
      this.modalError.set('Vui lòng chọn ngày khởi chiếu.');
      return;
    }

    if (end && start > end) {
      this.modalError.set('Ngày khởi chiếu không được lớn hơn ngày kết thúc.');
      return;
    }

    if (start > today && raw.trangThai !== 'Sap chieu') {
      this.modalError.set('Ngày khởi chiếu lớn hơn hôm nay nên trạng thái bắt buộc phải là "Sắp chiếu".');
      return;
    }

    if (end && end < today && raw.trangThai !== 'Ngung chieu') {
      this.modalError.set('Ngày kết thúc đã qua nên trạng thái bắt buộc phải là "Ngừng chiếu".');
      return;
    }

    if (start <= today && (!end || end >= today) && raw.trangThai === 'Sap chieu') {
      this.modalError.set('Phim đã đến hoặc qua ngày khởi chiếu nên không thể để trạng thái "Sắp chiếu".');
      return;
    }

    const trailer = raw.trailer.trim();
    if (trailer && !/^https?:\/\/.+/i.test(trailer)) {
      this.modalError.set('Đường dẫn Trailer phải bắt đầu bằng http:// hoặc https://.');
      return;
    }

    const poster = raw.poster.trim();
    if (poster && !poster.startsWith('/uploads/') && !/^https?:\/\/.+/i.test(poster)) {
      this.modalError.set('Đường dẫn Poster phải là ảnh tải lên (/uploads/...) hoặc URL http(s) hợp lệ.');
      return;
    }

    const anhNen = raw.anhNen.trim();
    if (anhNen && !anhNen.startsWith('/uploads/') && !/^https?:\/\/.+/i.test(anhNen)) {
      this.modalError.set('Đường dẫn Ảnh nền phải là ảnh tải lên (/uploads/...) hoặc URL http(s) hợp lệ.');
      return;
    }

    this.isSaving.set(true);
    this.modalError.set('');

    const payload: CreateUpdatePhimRequest = {
      tenPhim: raw.tenPhim.trim(),
      thoiLuong: Number(raw.thoiLuong) || 120,
      ngayKhoiChieu: raw.ngayKhoiChieu || null,
      ngayKetThuc: raw.ngayKetThuc || null,
      gioiHanDoTuoi: Number(raw.gioiHanDoTuoi),
      trangThai: raw.trangThai,
      daoDien: raw.daoDien.trim() || null,
      dienVien: raw.dienVien.trim() || null,
      ngonNgu: raw.ngonNgu.trim() || null,
      poster: poster || null,
      anhNen: anhNen || null,
      trailer: raw.trailer.trim() || null,
      moTa: raw.moTa.trim() || null,
      theLoaiIds: this.selectedFormGenreIds(),
    };

    const editing = this.editingMovie();
    const request$ = editing
      ? this.phimService.update(editing.phimId, payload)
      : this.phimService.create(payload);

    request$.subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.isModalOpen.set(false);

        if (editing) {
          if (this.matchesCurrentFilters(saved)) {
            this.movies.update((list) =>
              list.map((m) => (m.phimId === saved.phimId ? saved : m))
            );
          } else {
            this.loadMovies(false);
          }
          if (this.selectedShowtimeMovie()?.phimId === saved.phimId) {
            this.selectedShowtimeMovie.set(saved);
          }
          this.showToast('Đã cập nhật thông tin phim thành công.');
        } else {
          this.currentPage.set(1);
          this.loadMovies(false);
          this.showToast('Đã thêm phim mới thành công.');
        }
      },
      error: (err) => {
        this.isSaving.set(false);
        this.modalError.set(err.error?.message || 'Không thể lưu phim. Vui lòng thử lại.');
      },
    });
  }

  // ==================== DELETE MODAL ====================
  protected openDeleteModal(movie: Phim): void {
    this.deletingMovie.set(movie);
    this.deleteError.set('');
  }

  protected closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.deletingMovie.set(null);
  }

  protected confirmDelete(): void {
    const target = this.deletingMovie();
    if (!target) return;

    this.isDeleting.set(true);
    this.deleteError.set('');

    this.phimService.delete(target.phimId).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.deletingMovie.set(null);
        if (this.selectedShowtimeMovie()?.phimId === target.phimId) {
          this.closeShowtimesPanel();
        }
        this.loadMovies(false);
        this.showToast(`Đã xóa phim "${target.tenPhim}".`);
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.deleteError.set(err.error?.message || 'Không thể xóa phim này.');
      },
    });
  }

  // ==================== FORMATTERS & HELPERS ====================
  protected getStatusLabel(status: string): string {
    switch (status) {
      case 'Dang chieu':
        return 'Đang chiếu';
      case 'Sap chieu':
        return 'Sắp chiếu';
      case 'Ngung chieu':
        return 'Ngừng chiếu';
      default:
        return status;
    }
  }

  protected isShowtimeEnded(thoiGianKetThuc: string): boolean {
    if (!thoiGianKetThuc) return false;
    const d = new Date(thoiGianKetThuc);
    return !Number.isNaN(d.getTime()) && d.getTime() < Date.now();
  }

  protected getShowtimeStatusLabel(
    status: string,
    sold: number,
    total: number,
    thoiGianKetThuc?: string
  ): string {
    if (status === 'Da huy') return 'Đã hủy';
    if (status === 'Hoan tat') return 'Hoàn tất';
    if (thoiGianKetThuc && this.isShowtimeEnded(thoiGianKetThuc)) return 'Đã qua giờ';
    if (status === 'Dang mo ban') {
      if (total > 0 && sold / total >= 0.85) return 'Sắp đầy';
      return 'Đang mở bán';
    }
    if (status === 'Da dong') return 'Đã đóng';
    return status;
  }

  protected getAgeLabel(age: number | null): string {
    if (age === null || age === undefined || age <= 0) return 'P';
    return `T${age}`;
  }

  protected formatGenres(movie: Phim): string {
    if (!movie.theLoais || movie.theLoais.length === 0) return 'Chưa gắn thể loại';
    return movie.theLoais.map((t) => t.tenTheLoai).join(', ');
  }

  protected formatDateRange(start: string | null, end: string | null): string {
    const s = this.formatDateVN(start);
    const e = this.formatDateVN(end);
    if (s && e) return `${s} - ${e}`;
    if (s) return `${s} - Chưa có ngày kết thúc`;
    if (e) return `Chưa có ngày chiếu - ${e}`;
    return 'Chưa có lịch chiếu';
  }

  protected formatDateVN(isoDate: string | null | undefined): string {
    if (!isoDate) return '';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  protected formatFullWeekdayDate(isoDate: string): string {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const weekdays = [
      'Chủ Nhật',
      'Thứ Hai',
      'Thứ Ba',
      'Thứ Tư',
      'Thứ Năm',
      'Thứ Sáu',
      'Thứ Bảy',
    ];
    return `${weekdays[dateObj.getDay()]}, ${this.formatDateVN(isoDate)}`;
  }

  protected getDateContextBadge(): string {
    const current = this.selectedShowtimeDate();
    if (!current) return '';
    if (current === this.getTodayIso()) return 'Hôm nay';
    const movie = this.selectedShowtimeMovie();
    if (movie?.ngayKhoiChieu && current === movie.ngayKhoiChieu) return 'Ngày khởi chiếu';
    if (movie?.ngayKetThuc && current === movie.ngayKetThuc) return 'Ngày kết thúc';
    return '';
  }

  protected formatTimeHHMM(isoDateTime: string): string {
    if (!isoDateTime) return '';
    const dt = new Date(isoDateTime);
    if (Number.isNaN(dt.getTime())) return isoDateTime.slice(11, 16);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  protected formatCurrency(amount: number): string {
    return `${new Intl.NumberFormat('vi-VN').format(amount)} ₫`;
  }

  private getTodayIso(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private addDaysIso(isoDate: string, delta: number): string {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d + delta);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }

  private matchesCurrentFilters(movie: Phim): boolean {
    const status = this.statusFilter();
    if (status !== 'all' && movie.trangThai !== status) return false;

    if (
      this.selectedGenreId > 0 &&
      !movie.theLoais.some((t) => t.theLoaiId === this.selectedGenreId)
    ) {
      return false;
    }

    const kw = this.searchQuery.trim().toLowerCase();
    if (kw) {
      const okTitle = movie.tenPhim.toLowerCase().includes(kw);
      const okDirector = (movie.daoDien ?? '').toLowerCase().includes(kw);
      const okGenre = movie.theLoais.some((t) => t.tenTheLoai.toLowerCase().includes(kw));
      if (!okTitle && !okDirector && !okGenre) return false;
    }

    return true;
  }

  private showToast(message: string): void {
    this.toastMessage.set(message);
    setTimeout(() => {
      if (this.toastMessage() === message) {
        this.toastMessage.set('');
      }
    }, 3200);
  }
}
