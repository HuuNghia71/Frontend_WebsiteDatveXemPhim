import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { TheLoai, TheLoaiSummary } from '../../../core/models/the-loai.model';
import { TheLoaiService } from '../../../core/services/the-loai.service';

type StatusFilter = 'all' | 'visible' | 'hidden';

@Component({
  selector: 'app-admin-the-loai',
  imports: [FormsModule, ReactiveFormsModule],
  templateUrl: './admin-the-loai.html',
  styleUrl: './admin-the-loai.scss',
})
export class AdminTheLoai implements OnInit {
  private readonly theLoaiService = inject(TheLoaiService);
  private readonly fb = inject(FormBuilder);

  protected readonly genres = signal<TheLoai[]>([]);
  protected readonly summary = signal<TheLoaiSummary>({
    tongSoTheLoai: 0,
    dangHienThi: 0,
    theLoaiNhieuPhimNhatTen: null,
    theLoaiNhieuPhimNhatSoPhim: 0,
  });

  // Chỉ hiện khung loading lần đầu tiên tải trang (tránh phá DOM gây nhảy scroll)
  protected readonly isInitialLoading = signal(true);
  protected readonly isRefreshing = signal(false);
  protected readonly togglingIds = signal<Set<number>>(new Set());
  protected readonly loadError = signal('');
  protected readonly toastMessage = signal('');

  protected readonly statusFilter = signal<StatusFilter>('all');
  protected searchQuery = '';

  // Add/Edit Modal state
  protected readonly isModalOpen = signal(false);
  protected readonly editingGenre = signal<TheLoai | null>(null);
  protected readonly isSaving = signal(false);
  protected readonly modalError = signal('');
  private slugManuallyEdited = false;

  // Delete Modal state
  protected readonly deletingGenre = signal<TheLoai | null>(null);
  protected readonly isDeleting = signal(false);
  protected readonly deleteError = signal('');

  protected readonly genreForm = this.fb.nonNullable.group({
    tenTheLoai: ['', [Validators.required, Validators.maxLength(100)]],
    slug: ['', [Validators.maxLength(120)]],
    moTa: ['', [Validators.maxLength(500)]],
    trangThai: [true],
  });

  ngOnInit(): void {
    this.loadSummary();
    this.loadGenres(true);
  }

  protected loadSummary(): void {
    this.theLoaiService.getSummary().subscribe({
      next: (data) => this.summary.set(data),
      error: () => {
        // Giữ nguyên KPI hiện tại nếu lỗi mạng tạm thời
      },
    });
  }

  protected loadGenres(initial = false): void {
    if (initial) {
      this.isInitialLoading.set(true);
    } else {
      this.isRefreshing.set(true);
    }
    this.loadError.set('');

    const filter = this.statusFilter();
    const trangThaiParam = filter === 'all' ? null : filter === 'visible';

    this.theLoaiService.getAll(this.searchQuery, trangThaiParam).subscribe({
      next: (items) => {
        this.genres.set(items);
        this.isInitialLoading.set(false);
        this.isRefreshing.set(false);
      },
      error: (err) => {
        this.isInitialLoading.set(false);
        this.isRefreshing.set(false);
        this.loadError.set(
          err.error?.message || 'Không thể tải danh sách thể loại từ máy chủ.'
        );
      },
    });
  }

  protected setStatusFilter(filter: StatusFilter): void {
    if (this.statusFilter() === filter) return;
    this.statusFilter.set(filter);
    this.loadGenres(false);
  }

  protected onSearchChange(): void {
    this.loadGenres(false);
  }

  protected openCreateModal(): void {
    this.editingGenre.set(null);
    this.modalError.set('');
    this.slugManuallyEdited = false;
    this.genreForm.reset({
      tenTheLoai: '',
      slug: '',
      moTa: '',
      trangThai: true,
    });
    this.isModalOpen.set(true);
  }

  protected openEditModal(item: TheLoai): void {
    this.editingGenre.set(item);
    this.modalError.set('');
    this.slugManuallyEdited = true;
    this.genreForm.reset({
      tenTheLoai: item.tenTheLoai,
      slug: item.slug,
      moTa: item.moTa ?? '',
      trangThai: item.trangThai,
    });
    this.isModalOpen.set(true);
  }

  protected closeModal(): void {
    if (this.isSaving()) return;
    this.isModalOpen.set(false);
  }

  protected onNameInput(): void {
    if (!this.slugManuallyEdited) {
      const nameVal = this.genreForm.controls.tenTheLoai.value;
      this.genreForm.controls.slug.setValue(this.toSlug(nameVal));
    }
  }

  protected onSlugInput(): void {
    this.slugManuallyEdited = true;
  }

  protected onSubmitForm(): void {
    if (this.genreForm.invalid) {
      this.genreForm.markAllAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.modalError.set('');

    const raw = this.genreForm.getRawValue();
    const payload = {
      tenTheLoai: raw.tenTheLoai.trim(),
      slug: raw.slug.trim() || this.toSlug(raw.tenTheLoai),
      moTa: raw.moTa.trim(),
      trangThai: raw.trangThai,
    };

    const editing = this.editingGenre();
    const request$ = editing
      ? this.theLoaiService.update(editing.theLoaiId, payload)
      : this.theLoaiService.create(payload);

    request$.subscribe({
      next: (savedItem) => {
        this.isSaving.set(false);
        this.isModalOpen.set(false);

        if (editing) {
          // Cập nhật tại chỗ đúng card vừa sửa, không reload toàn trang
          this.genres.update((list) => {
            if (!this.matchesCurrentFilters(savedItem)) {
              return list.filter((g) => g.theLoaiId !== savedItem.theLoaiId);
            }
            return list.map((g) => (g.theLoaiId === savedItem.theLoaiId ? savedItem : g));
          });
          this.showToast('Đã cập nhật thể loại thành công.');
        } else {
          // Chèn trực tiếp card mới lên đầu nếu khớp bộ lọc hiện tại
          if (this.matchesCurrentFilters(savedItem)) {
            this.genres.update((list) => [savedItem, ...list]);
          }
          this.showToast('Đã thêm thể loại mới thành công.');
        }

        // Cập nhật ngầm 3 thẻ KPI ở nền
        this.loadSummary();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.modalError.set(
          err.error?.message || 'Không thể lưu thể loại. Vui lòng thử lại.'
        );
      },
    });
  }

  protected isToggling(id: number): boolean {
    return this.togglingIds().has(id);
  }

  protected toggleStatus(item: TheLoai): void {
    if (this.isToggling(item.theLoaiId)) return;

    const nextStatus = !item.trangThai;
    this.togglingIds.update((set) => {
      const next = new Set(set);
      next.add(item.theLoaiId);
      return next;
    });

    this.theLoaiService.updateStatus(item.theLoaiId, nextStatus).subscribe({
      next: (updatedItem) => {
        this.removeTogglingId(item.theLoaiId);

        // Cập nhật đúng card vừa bấm tại chỗ, giữ nguyên vị trí cuộn
        this.genres.update((list) => {
          if (!this.matchesCurrentFilters(updatedItem)) {
            return list.filter((g) => g.theLoaiId !== updatedItem.theLoaiId);
          }
          return list.map((g) => (g.theLoaiId === updatedItem.theLoaiId ? updatedItem : g));
        });

        this.showToast(
          updatedItem.trangThai
            ? `Đã chuyển "${updatedItem.tenTheLoai}" sang Hiển thị.`
            : `Đã ẩn thể loại "${updatedItem.tenTheLoai}".`
        );
        this.loadSummary();
      },
      error: (err) => {
        this.removeTogglingId(item.theLoaiId);
        this.loadError.set(err.error?.message || 'Không thể cập nhật trạng thái.');
      },
    });
  }

  protected openDeleteModal(item: TheLoai): void {
    this.deletingGenre.set(item);
    this.deleteError.set('');
  }

  protected closeDeleteModal(): void {
    if (this.isDeleting()) return;
    this.deletingGenre.set(null);
  }

  protected confirmDelete(): void {
    const target = this.deletingGenre();
    if (!target) return;

    this.isDeleting.set(true);
    this.deleteError.set('');

    this.theLoaiService.delete(target.theLoaiId).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.deletingGenre.set(null);

        // Chỉ gỡ đúng card đã xóa khỏi danh sách, không reload toàn trang
        this.genres.update((list) =>
          list.filter((g) => g.theLoaiId !== target.theLoaiId)
        );

        this.showToast(`Đã xóa thể loại "${target.tenTheLoai}".`);
        this.loadSummary();
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.deleteError.set(
          err.error?.message || 'Không thể xóa thể loại này.'
        );
      },
    });
  }

  protected getGenreIcon(item: TheLoai): string {
    const key = `${item.slug} ${item.tenTheLoai}`.toLowerCase();
    if (key.includes('hanh-dong') || key.includes('hanh dong')) return 'bolt';
    if (key.includes('tinh-cam') || key.includes('tinh cam') || key.includes('tam-ly') || key.includes('tam ly')) return 'favorite';
    if (key.includes('vien-tuong') || key.includes('vien tuong')) return 'rocket_launch';
    if (key.includes('hoat-hinh') || key.includes('hoat hinh')) return 'animation';
    if (key.includes('lich-su') || key.includes('lich su')) return 'history_edu';
    if (key.includes('tai-lieu') || key.includes('tai lieu')) return 'videocam';
    if (key.includes('kinh-di') || key.includes('kinh di')) return 'theater_comedy';
    if (key.includes('hai')) return 'sentiment_very_satisfied';
    if (key.includes('phieu-luu') || key.includes('phieu luu')) return 'explore';
    return 'category';
  }

  private matchesCurrentFilters(item: TheLoai): boolean {
    const filter = this.statusFilter();
    if (filter === 'visible' && !item.trangThai) return false;
    if (filter === 'hidden' && item.trangThai) return false;

    const kw = this.searchQuery.trim().toLowerCase();
    if (kw) {
      const okName = item.tenTheLoai.toLowerCase().includes(kw);
      const okSlug = item.slug.toLowerCase().includes(kw);
      if (!okName && !okSlug) return false;
    }

    return true;
  }

  private removeTogglingId(id: number): void {
    this.togglingIds.update((set) => {
      const next = new Set(set);
      next.delete(id);
      return next;
    });
  }

  private toSlug(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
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
