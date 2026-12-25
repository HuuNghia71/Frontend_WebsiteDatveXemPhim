import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  DanhGiaAdminItem,
  DanhGiaAdminKpi,
  DanhGiaMovieSummary,
  DanhGiaStarBucket,
} from '../../../core/models/danh-gia-admin.model';
import { DanhGiaAdminService } from '../../../core/services/danh-gia-admin.service';

type StarFilter = 'all' | '5' | '4' | '3' | '2' | '1' | 'negative';
type VisibilityFilter = 'all' | 'visible' | 'hidden' | 'unreplied' | 'replied';
type SortOption = 'newest' | 'rating-desc' | 'rating-asc';

@Component({
  selector: 'app-admin-danh-gia',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-danh-gia.html',
  styleUrl: './admin-danh-gia.scss',
})
export class AdminDanhGia implements OnInit {
  private readonly service = inject(DanhGiaAdminService);

  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly toastMessage = signal('');
  readonly toastTone = signal<'success' | 'error'>('success');

  readonly kpi = signal<DanhGiaAdminKpi>({
    tongDanhGia: 0,
    diemTrungBinh: 0,
    dangHienThi: 0,
    daAn: 0,
    danhGiaTichCuc: 0,
    danhGiaTieuCuc: 0,
    daPhanHoi: 0,
    chuaPhanHoi: 0,
  });
  readonly starBuckets = signal<DanhGiaStarBucket[]>([]);
  readonly topPhims = signal<DanhGiaMovieSummary[]>([]);
  readonly items = signal<DanhGiaAdminItem[]>([]);

  // Filters
  readonly searchQuery = signal('');
  readonly selectedPhimId = signal<number>(0);
  readonly starFilter = signal<StarFilter>('all');
  readonly visibilityFilter = signal<VisibilityFilter>('all');
  readonly sortBy = signal<SortOption>('newest');

  // Action states
  readonly busyReviewId = signal<number | null>(null);

  // Reply Modal
  readonly replyTarget = signal<DanhGiaAdminItem | null>(null);
  readonly replyText = signal('');
  readonly replyError = signal('');
  readonly isSavingReply = signal(false);

  // Delete Confirm Modal
  readonly deleteTarget = signal<DanhGiaAdminItem | null>(null);
  readonly isDeleting = signal(false);

  readonly quickReplyTemplates = [
    {
      label: 'Cảm ơn lời khen',
      text: 'Cảm ơn bạn đã dành thời gian chia sẻ trải nghiệm tuyệt vời tại Aura Cinema! Rất mong sớm được đón tiếp bạn ở những suất chiếu sắp tới.',
    },
    {
      label: 'Xin lỗi trải nghiệm',
      text: 'Aura Cinema thành thật xin lỗi vì trải nghiệm chưa trọn vẹn của bạn. Bộ phận vận hành rạp đã ghi nhận góp ý này để kiểm tra và cải thiện ngay.',
    },
    {
      label: 'Ghi nhận góp ý',
      text: 'Cảm ơn những đóng góp thẳng thắn của bạn! Aura Cinema luôn lắng nghe khán giả để nâng cao chất lượng phòng chiếu và dịch vụ mỗi ngày.',
    },
  ];

  readonly replyRatePercent = computed(() => {
    const total = this.kpi().tongDanhGia;
    if (total <= 0) return 0;
    return Math.round((this.kpi().daPhanHoi * 100) / total);
  });

  readonly filteredItems = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const phimId = this.selectedPhimId();
    const star = this.starFilter();
    const vis = this.visibilityFilter();
    const sort = this.sortBy();

    const filtered = this.items().filter((r) => {
      if (phimId > 0 && r.phimId !== phimId) return false;

      if (star === 'negative') {
        if (r.soSao > 2) return false;
      } else if (star !== 'all') {
        if (r.soSao !== Number(star)) return false;
      }

      if (vis === 'visible' && !r.trangThai) return false;
      if (vis === 'hidden' && r.trangThai) return false;
      if (vis === 'replied' && !r.phanHoiAdmin) return false;
      if (vis === 'unreplied' && !!r.phanHoiAdmin) return false;

      if (q) {
        const hay = [
          r.tenPhim,
          r.tenKhachHang,
          r.emailKhachHang,
          r.maThanhVien,
          r.noiDung,
          r.phanHoiAdmin ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sort) {
        case 'rating-desc':
          return b.soSao - a.soSao || new Date(b.ngayDanhGia).getTime() - new Date(a.ngayDanhGia).getTime();
        case 'rating-asc':
          return a.soSao - b.soSao || new Date(b.ngayDanhGia).getTime() - new Date(a.ngayDanhGia).getTime();
        case 'newest':
        default:
          return new Date(b.ngayDanhGia).getTime() - new Date(a.ngayDanhGia).getTime();
      }
    });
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
        this.starBuckets.set(res.phanBoSao);
        this.topPhims.set(res.topPhims);
        this.items.set(res.items);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message || 'Không thể tải danh sách đánh giá phim.');
        this.isLoading.set(false);
      },
    });
  }

  toggleStarBucket(star: number): void {
    const key = String(star) as StarFilter;
    this.starFilter.set(this.starFilter() === key ? 'all' : key);
  }

  toggleMovieFilter(phimId: number): void {
    this.selectedPhimId.set(this.selectedPhimId() === phimId ? 0 : phimId);
  }

  resetFilters(): void {
    this.searchQuery.set('');
    this.selectedPhimId.set(0);
    this.starFilter.set('all');
    this.visibilityFilter.set('all');
    this.sortBy.set('newest');
  }

  toggleVisibility(item: DanhGiaAdminItem): void {
    const nextState = !item.trangThai;
    this.busyReviewId.set(item.danhGiaId);

    this.service.toggleStatus(item.danhGiaId, nextState).subscribe({
      next: () => {
        this.busyReviewId.set(null);
        this.showToast(
          nextState
            ? `Đã hiển thị lại đánh giá của ${item.tenKhachHang}.`
            : `Đã ẩn đánh giá của ${item.tenKhachHang} khỏi trang phim công khai.`,
          'success'
        );
        this.loadOverview();
      },
      error: (err) => {
        this.busyReviewId.set(null);
        this.showToast(err?.error?.message || 'Không thể cập nhật trạng thái hiển thị.', 'error');
      },
    });
  }

  openReplyModal(item: DanhGiaAdminItem): void {
    this.replyTarget.set(item);
    this.replyText.set(item.phanHoiAdmin ?? '');
    this.replyError.set('');
  }

  closeReplyModal(): void {
    if (this.isSavingReply()) return;
    this.replyTarget.set(null);
  }

  applyQuickReply(text: string): void {
    this.replyText.set(text);
    this.replyError.set('');
  }

  submitReply(clearReply = false): void {
    const target = this.replyTarget();
    if (!target) return;

    const payloadText = clearReply ? null : this.replyText().trim();
    if (!clearReply && !payloadText) {
      this.replyError.set('Vui lòng nhập nội dung phản hồi hoặc chọn "Gỡ phản hồi".');
      return;
    }

    this.isSavingReply.set(true);
    this.replyError.set('');

    this.service.reply(target.danhGiaId, payloadText).subscribe({
      next: () => {
        this.isSavingReply.set(false);
        this.replyTarget.set(null);
        this.showToast(
          clearReply
            ? 'Đã gỡ phản hồi khỏi đánh giá.'
            : `Đã gửi phản hồi cho đánh giá của ${target.tenKhachHang}.`,
          'success'
        );
        this.loadOverview();
      },
      error: (err) => {
        this.isSavingReply.set(false);
        this.replyError.set(err?.error?.message || 'Không thể lưu phản hồi.');
      },
    });
  }

  openDeleteModal(item: DanhGiaAdminItem): void {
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
    this.service.delete(target.danhGiaId).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.deleteTarget.set(null);
        this.showToast(`Đã xóa vĩnh viễn đánh giá của ${target.tenKhachHang}.`, 'success');
        this.loadOverview();
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.deleteTarget.set(null);
        this.showToast(err?.error?.message || 'Không thể xóa đánh giá.', 'error');
      },
    });
  }

  getStarsArray(count: number): number[] {
    return [1, 2, 3, 4, 5].map((i) => (i <= Math.round(count) ? 1 : 0));
  }

  getInitials(name: string): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'KH';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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

  resolveImageUrl(path: string | null): string {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    return path.startsWith('/') ? path : `/${path}`;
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
