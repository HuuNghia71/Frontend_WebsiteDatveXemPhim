import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Phim } from '../../../core/models/phim.model';
import { SanPham } from '../../../core/models/san-pham.model';
import { TheLoai } from '../../../core/models/the-loai.model';
import { PhimService } from '../../../core/services/phim.service';
import { SanPhamService } from '../../../core/services/san-pham.service';
import { TheLoaiService } from '../../../core/services/the-loai.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';
import { MovieDetailModal } from '../phim/movie-detail-modal/movie-detail-modal';
import { MovieTrailerModal } from '../phim/movie-trailer-modal/movie-trailer-modal';

const REMINDER_STORAGE_KEY = 'aura_upcoming_reminders_v1';
const FALLBACK_BACKDROP =
  'https://lh3.googleusercontent.com/aida/ALJJyrB8vGh4fZgERwkcGe1bb9S4nyv3K3j3cM0MGNbUhm5vBAUHVGDL7ANrncB6QMwNgOqQSxp6kHS0VtrPeHwJEwYW5CnjeSDdm5cME-6_-xWT16MYQtpLDaSW1Uwa9TXvhZzNlil3cANBC4bcOVMRFzVnt6j7NY17noPmj00WYCtLNM5KRQHyNaLDR8Wr1d0UU5I0PKYS7ZJxk_7M4DugV_52JU-2UuxGcXwHHKm9j9hfIJfmp2mrNrJaVbQ';

type MerchSort = 'featured' | 'price-asc' | 'price-desc';

@Component({
  selector: 'app-client-tin-tuc',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    ClientTopbar,
    MovieDetailModal,
    MovieTrailerModal,
  ],
  templateUrl: './client-tin-tuc.html',
  styleUrl: './client-tin-tuc.scss',
})
export class ClientTinTuc implements OnInit, OnDestroy {
  private readonly phimService = inject(PhimService);
  private readonly theLoaiService = inject(TheLoaiService);
  private readonly sanPhamService = inject(SanPhamService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);

  readonly isLoading = signal(true);
  readonly upcomingMovies = signal<Phim[]>([]);
  readonly genres = signal<TheLoai[]>([]);
  readonly otherProducts = signal<SanPham[]>([]);

  // Spotlight state
  readonly spotlightIndex = signal(0);

  // Upcoming filter state
  readonly selectedMonth = signal<string>('all');
  readonly selectedGenreId = signal<number>(0);
  readonly onlyReminded = signal(false);
  readonly movieSearch = signal('');
  readonly remindedIds = signal<number[]>(this.loadReminders());

  // Merch ("Khac") filter state
  readonly merchSearch = signal('');
  readonly merchSort = signal<MerchSort>('featured');
  readonly selectedMerch = signal<SanPham | null>(null);

  // Existing Movie Detail & Trailer Modals
  readonly detailMovie = signal<Phim | null>(null);
  readonly isDetailClosing = signal(false);
  readonly trailerMovie = signal<Phim | null>(null);
  readonly trailerEmbedUrl = signal<SafeResourceUrl | null>(null);
  readonly isTrailerClosing = signal(false);

  // Toast
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly spotlightMovie = computed<Phim | null>(() => {
    const list = this.upcomingMovies();
    if (list.length === 0) return null;
    const idx = Math.min(this.spotlightIndex(), list.length - 1);
    return list[idx] ?? list[0];
  });

  readonly availableMonths = computed<{ key: string; label: string; count: number }[]>(() => {
    const map = new Map<string, number>();
    for (const m of this.upcomingMovies()) {
      const key = this.extractMonthKey(m.ngayKhoiChieu);
      if (key) map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, count]) => {
        const [yyyy, mm] = key.split('-');
        return { key, label: `Tháng ${mm}/${yyyy}`, count };
      });
  });

  readonly filteredMovies = computed(() => {
    const month = this.selectedMonth();
    const genreId = this.selectedGenreId();
    const onlyRem = this.onlyReminded();
    const remSet = new Set(this.remindedIds());
    const q = this.movieSearch().trim().toLowerCase();

    return this.upcomingMovies().filter((m) => {
      if (month !== 'all' && this.extractMonthKey(m.ngayKhoiChieu) !== month) return false;
      if (genreId > 0 && !m.theLoais.some((g) => g.theLoaiId === genreId)) return false;
      if (onlyRem && !remSet.has(m.phimId)) return false;
      if (q) {
        const hay = `${m.tenPhim} ${m.daoDien ?? ''} ${m.dienVien ?? ''} ${m.moTa ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  readonly filteredMerch = computed(() => {
    const q = this.merchSearch().trim().toLowerCase();
    const sort = this.merchSort();

    const list = this.otherProducts().filter((p) => {
      if (!q) return true;
      const hay = `${p.tenSanPham} ${p.moTa ?? ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (sort === 'price-asc') return [...list].sort((a, b) => a.donGia - b.donGia);
    if (sort === 'price-desc') return [...list].sort((a, b) => b.donGia - a.donGia);
    return [...list].sort((a, b) => b.soLuongDaBan - a.soLuongDaBan || b.sanPhamId - a.sanPhamId);
  });

  ngOnInit(): void {
    this.loadData();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadData(): void {
    this.isLoading.set(true);

    forkJoin({
      movies: this.phimService
        .getAll('', 'Sap chieu', null, 1, 50)
        .pipe(catchError(() => of({ items: [] as Phim[] }))),
      genres: this.theLoaiService.getAll().pipe(catchError(() => of([] as TheLoai[]))),
      merch: this.sanPhamService
        .getAllSanPhams(undefined, 'Khac', true)
        .pipe(catchError(() => of([] as SanPham[]))),
    }).subscribe(({ movies, genres, merch }) => {
      const sortedUpcoming = [...(movies.items ?? [])].sort((a, b) => {
        const da = a.ngayKhoiChieu || '9999-12-31';
        const db = b.ngayKhoiChieu || '9999-12-31';
        return da.localeCompare(db);
      });
      this.upcomingMovies.set(sortedUpcoming);
      this.genres.set(genres.filter((g) => g.trangThai));
      this.otherProducts.set(merch);
      this.spotlightIndex.set(0);
      this.isLoading.set(false);
    });
  }

  scrollToBlock(elementId: string): void {
    const el = document.getElementById(elementId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ==================== REMINDER BOOKMARKS ====================

  isReminded(phimId: number): boolean {
    return this.remindedIds().includes(phimId);
  }

  toggleReminder(movie: Phim): void {
    const current = this.remindedIds();
    const exists = current.includes(movie.phimId);
    const updated = exists
      ? current.filter((id) => id !== movie.phimId)
      : [...current, movie.phimId];

    this.remindedIds.set(updated);
    this.saveReminders(updated);
    this.showToast(
      exists
        ? `Đã hủy nhắc lịch chiếu phim "${movie.tenPhim}".`
        : `Đã lưu nhắc lịch chiếu "${movie.tenPhim}" (${this.formatDateVN(movie.ngayKhoiChieu)})!`
    );
  }

  // ==================== MOVIE DETAIL & TRAILER MODALS ====================

  openMovieDetail(movie: Phim): void {
    this.isDetailClosing.set(false);
    this.detailMovie.set(movie);
  }

  closeMovieDetail(): void {
    if (!this.detailMovie()) return;
    this.isDetailClosing.set(true);
    setTimeout(() => {
      this.detailMovie.set(null);
      this.isDetailClosing.set(false);
    }, 180);
  }

  openTrailer(movie: Phim): void {
    const embed = this.buildSafeTrailerUrl(movie.trailer);
    if (!embed) {
      this.showToast(`Phim "${movie.tenPhim}" hiện chưa cập nhật liên kết trailer.`);
      return;
    }
    this.detailMovie.set(null);
    this.isTrailerClosing.set(false);
    this.trailerEmbedUrl.set(embed);
    this.trailerMovie.set(movie);
  }

  closeTrailer(): void {
    if (!this.trailerMovie()) return;
    this.isTrailerClosing.set(true);
    setTimeout(() => {
      this.trailerMovie.set(null);
      this.trailerEmbedUrl.set(null);
      this.isTrailerClosing.set(false);
    }, 180);
  }

  onBookMovie(movie: Phim): void {
    this.detailMovie.set(null);
    this.trailerMovie.set(null);
    void this.router.navigate(['/dat-ve', movie.phimId]);
  }

  // ==================== FORMATTERS ====================

  getBackdropUrl(movie: Phim): string {
    if (movie.anhNen?.trim()) return movie.anhNen.trim();
    if (movie.poster?.trim()) return movie.poster.trim();
    return FALLBACK_BACKDROP;
  }

  formatAge(age: number | null | undefined): string {
    if (age === null || age === undefined || age === 0) return 'P';
    return `T${age}`;
  }

  formatDateVN(isoDate: string | null | undefined): string {
    if (!isoDate) return 'Đang cập nhật';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  getPremiereCountdown(isoDate: string | null | undefined): string {
    if (!isoDate) return 'Sắp ra mắt';
    const target = new Date(isoDate.slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(target.getTime())) return 'Sắp ra mắt';
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((target.getTime() - today.getTime()) / 86400000);
    if (diffDays <= 0) return 'Khởi chiếu hôm nay';
    if (diffDays === 1) return 'Khởi chiếu ngày mai';
    return `Còn ${diffDays} ngày`;
  }

  formatGenres(movie: Phim): string {
    return movie.theLoais?.map((g) => g.tenTheLoai).join(' • ') || 'Điện ảnh';
  }

  formatCurrency(val: number | null | undefined): string {
    const num = Math.round(Number(val) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  private extractMonthKey(isoDate: string | null | undefined): string | null {
    if (!isoDate || isoDate.length < 7) return null;
    return isoDate.slice(0, 7);
  }

  private buildSafeTrailerUrl(raw: string | null | undefined): SafeResourceUrl | null {
    const url = (raw || '').trim();
    if (!url) return null;

    let embed = url;
    const ytWatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/);
    if (ytWatch?.[1]) {
      embed = `https://www.youtube.com/embed/${ytWatch[1]}?autoplay=1&rel=0`;
    } else if (url.includes('youtube.com/embed/') && !url.includes('autoplay=')) {
      embed = url.includes('?') ? `${url}&autoplay=1&rel=0` : `${url}?autoplay=1&rel=0`;
    }
    return this.sanitizer.bypassSecurityTrustResourceUrl(embed);
  }

  private loadReminders(): number[] {
    try {
      const raw = localStorage.getItem(REMINDER_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'number') : [];
    } catch {
      return [];
    }
  }

  private saveReminders(ids: number[]): void {
    try {
      localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // Ignore storage quota errors
    }
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3400);
  }
}
