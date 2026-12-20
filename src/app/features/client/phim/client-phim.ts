import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { catchError, forkJoin, of } from 'rxjs';
import { Phim, PhimSuatChieuTheoNgay } from '../../../core/models/phim.model';
import { TheLoai } from '../../../core/models/the-loai.model';
import { PhimService } from '../../../core/services/phim.service';
import { TheLoaiService } from '../../../core/services/the-loai.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';

const FALLBACK_BACKDROP =
  'https://lh3.googleusercontent.com/aida/ALJJyrB8vGh4fZgERwkcGe1bb9S4nyv3K3j3cM0MGNbUhm5vBAUHVGDL7ANrncB6QMwNgOqQSxp6kHS0VtrPeHwJEwYW5CnjeSDdm5cME-6_-xWT16MYQtpLDaSW1Uwa9TXvhZzNlil3cANBC4bcOVMRFzVnt6j7NY17noPmj00WYCtLNM5KRQHyNaLDR8Wr1d0UU5I0PKYS7ZJxk_7M4DugV_52JU-2UuxGcXwHHKm9j9hfIJfmp2mrNrJaVbQ';

@Component({
  selector: 'app-client-phim',
  standalone: true,
  imports: [CommonModule, FormsModule, ClientTopbar],
  templateUrl: './client-phim.html',
  styleUrl: './client-phim.scss',
})
export class ClientPhim implements OnInit, AfterViewInit, OnDestroy {
  private readonly phimService = inject(PhimService);
  private readonly theLoaiService = inject(TheLoaiService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  /** True when embedded inside ClientHome (hides duplicate topbar) */
  @Input() embedded = false;

  /** Scroll-reveal state (bi-directional: replays when scrolling down OR up) */
  readonly stageVisible = signal(false);
  readonly stagePlayKey = signal(0);
  readonly isManualSpotlightSwitch = signal(false);

  readonly catalogVisible = signal(false);
  readonly catalogPlayKey = signal(0);

  private intersectionObserver: IntersectionObserver | null = null;

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Raw data from Backend
  readonly allMovies = signal<Phim[]>([]);
  readonly genres = signal<TheLoai[]>([]);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');

  // Spotlight & numbered strip pagination (8 cards per strip page)
  readonly spotlightIndex = signal(0);
  readonly stripPage = signal(0);
  readonly stripPageSize = 8;

  // Search & Genre filters
  readonly selectedGenreId = signal<number | 'all'>('all');
  readonly searchQuery = signal('');

  // Modals
  readonly detailMovie = signal<Phim | null>(null);
  readonly detailSchedule = signal<PhimSuatChieuTheoNgay | null>(null);
  readonly isLoadingDetailSchedule = signal(false);

  readonly trailerMovie = signal<Phim | null>(null);
  readonly trailerEmbedUrl = signal<SafeResourceUrl | null>(null);

  // Toast notice (e.g. when clicking Đặt ngay for upcoming flow)
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Active catalog movies (Dang chieu first, then Sap chieu; exclude Ngung chieu)
  readonly catalogMovies = computed<Phim[]>(() => {
    const list = this.allMovies().filter(
      (m) => m.trangThai.toLowerCase() !== 'ngung chieu'
    );
    return [...list].sort((a, b) => {
      const rankA = a.trangThai.toLowerCase() === 'dang chieu' ? 0 : 1;
      const rankB = b.trangThai.toLowerCase() === 'dang chieu' ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      return b.diemTrungBinh - a.diemTrungBinh || a.phimId - b.phimId;
    });
  });

  readonly spotlightSource = computed<Phim[]>(() => {
    const filtered = this.filteredMovies();
    return filtered.length > 0 ? filtered : this.catalogMovies();
  });

  readonly spotlightMovie = computed<Phim | null>(() => {
    const list = this.spotlightSource();
    if (list.length === 0) return null;
    const idx = Math.min(this.spotlightIndex(), list.length - 1);
    return list[idx] ?? list[0];
  });

  readonly totalStripPages = computed(() =>
    Math.max(1, Math.ceil(this.spotlightSource().length / this.stripPageSize))
  );

  readonly safeStripPage = computed(() =>
    Math.min(this.stripPage(), this.totalStripPages() - 1)
  );

  readonly stripWindow = computed<{ items: { movie: Phim; globalIndex: number }[] }>(() => {
    const list = this.spotlightSource();
    if (list.length === 0) return { items: [] };
    const pageStart = this.safeStripPage() * this.stripPageSize;
    const slice = list.slice(pageStart, pageStart + this.stripPageSize);
    return {
      items: slice.map((movie, offset) => ({
        movie,
        globalIndex: pageStart + offset,
      })),
    };
  });

  readonly filteredMovies = computed<Phim[]>(() => {
    const genreId = this.selectedGenreId();
    const q = this.searchQuery().trim().toLowerCase();

    return this.catalogMovies().filter((m) => {
      const matchGenre =
        genreId === 'all' || m.theLoais.some((t) => t.theLoaiId === genreId);
      const matchSearch =
        !q ||
        m.tenPhim.toLowerCase().includes(q) ||
        (m.daoDien && m.daoDien.toLowerCase().includes(q)) ||
        (m.ngonNgu && m.ngonNgu.toLowerCase().includes(q)) ||
        m.theLoais.some((t) => t.tenTheLoai.toLowerCase().includes(q));
      return matchGenre && matchSearch;
    });
  });

  readonly nowShowingMovies = computed<Phim[]>(() =>
    this.filteredMovies().filter((m) => m.trangThai.toLowerCase() === 'dang chieu')
  );

  readonly comingSoonMovies = computed<Phim[]>(() =>
    this.filteredMovies().filter((m) => m.trangThai.toLowerCase() === 'sap chieu')
  );

  ngOnInit(): void {
    if (!this.embedded) {
      this.stageVisible.set(true);
    }
    this.loadCatalog();
  }

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.stageVisible.set(true);
      this.catalogVisible.set(true);
      return;
    }

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          const kind = target.dataset['reveal'];

          if (entry.isIntersecting && entry.intersectionRatio >= 0.1) {
            if (kind === 'stage' && !this.stageVisible()) {
              this.isManualSpotlightSwitch.set(false);
              this.stagePlayKey.update((k) => k + 1);
              this.stageVisible.set(true);
            } else if (kind === 'catalog' && !this.catalogVisible()) {
              this.catalogPlayKey.update((k) => k + 1);
              this.catalogVisible.set(true);
            }
          } else if (!entry.isIntersecting) {
            if (kind === 'stage') {
              this.stageVisible.set(false);
              this.isManualSpotlightSwitch.set(false);
            } else if (kind === 'catalog') {
              this.catalogVisible.set(false);
            }
          }
        }
      },
      { threshold: [0, 0.1] }
    );

    const host = this.hostEl.nativeElement as HTMLElement;
    const nodes = host.querySelectorAll('[data-reveal]');
    nodes.forEach((node) => this.intersectionObserver?.observe(node));
  }

  ngOnDestroy(): void {
    this.intersectionObserver?.disconnect();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadCatalog(): void {
    this.isLoading.set(true);
    this.errorMessage.set('');

    forkJoin({
      moviesPaged: this.phimService.getAll('', null, null, 1, 100).pipe(catchError(() => of(null))),
      genres: this.theLoaiService.getAll().pipe(catchError(() => of([] as TheLoai[]))),
    }).subscribe({
      next: ({ moviesPaged, genres }) => {
        this.isLoading.set(false);
        if (moviesPaged) {
          this.allMovies.set(moviesPaged.items);
        } else {
          this.errorMessage.set('Không thể tải danh sách phim từ máy chủ.');
        }
        this.genres.set(genres.filter((g) => g.trangThai));
      },
      error: () => {
        this.isLoading.set(false);
        this.errorMessage.set('Không thể kết nối tới máy chủ Backend.');
      },
    });
  }

  // ==================== SPOTLIGHT CONTROLS ====================

  selectSpotlight(globalIndex: number): void {
    this.isManualSpotlightSwitch.set(true);
    this.spotlightIndex.set(globalIndex);
  }

  prevStripPage(): void {
    const totalPages = this.totalStripPages();
    if (totalPages <= 1) return;
    this.isManualSpotlightSwitch.set(true);
    const prevPage = (this.safeStripPage() - 1 + totalPages) % totalPages;
    this.stripPage.set(prevPage);
    this.spotlightIndex.set(prevPage * this.stripPageSize);
  }

  nextStripPage(): void {
    const totalPages = this.totalStripPages();
    if (totalPages <= 1) return;
    this.isManualSpotlightSwitch.set(true);
    const nextPage = (this.safeStripPage() + 1) % totalPages;
    this.stripPage.set(nextPage);
    this.spotlightIndex.set(nextPage * this.stripPageSize);
  }

  // ==================== FILTER CONTROLS ====================

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.stripPage.set(0);
    this.spotlightIndex.set(0);
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.stripPage.set(0);
    this.spotlightIndex.set(0);
  }

  selectGenre(genreId: number | 'all'): void {
    this.selectedGenreId.set(genreId);
    this.stripPage.set(0);
    this.spotlightIndex.set(0);
  }

  resetFilters(): void {
    this.selectedGenreId.set('all');
    this.searchQuery.set('');
    this.stripPage.set(0);
    this.spotlightIndex.set(0);
  }

  // ==================== DETAIL, TRAILER & BOOKING ====================

  openDetailModal(movie: Phim, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.detailMovie.set(movie);
    this.detailSchedule.set(null);
    this.isLoadingDetailSchedule.set(true);

    this.phimService
      .getSuatChieusByDate(movie.phimId)
      .pipe(catchError(() => of(null)))
      .subscribe((schedule) => {
        this.isLoadingDetailSchedule.set(false);
        this.detailSchedule.set(schedule);
      });
  }

  closeDetailModal(): void {
    this.detailMovie.set(null);
    this.detailSchedule.set(null);
  }

  openTrailerModal(movie: Phim, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.trailerMovie.set(movie);
    const embedUrl = this.buildYoutubeEmbedUrl(movie.trailer);
    this.trailerEmbedUrl.set(
      embedUrl ? this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl) : null
    );
  }

  closeTrailerModal(): void {
    this.trailerMovie.set(null);
    this.trailerEmbedUrl.set(null);
  }

  onBookNow(movie: Phim, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    if (movie.trangThai.toLowerCase() === 'sap chieu') {
      this.openDetailModal(movie);
      this.showToast(`"${movie.tenPhim}" dự kiến khởi chiếu ${this.formatDateVN(movie.ngayKhoiChieu)}.`);
      return;
    }
    this.openDetailModal(movie);
    this.showToast(`Đang mở lịch chiếu để đặt vé phim "${movie.tenPhim}".`);
  }

  // ==================== DISPLAY HELPERS ====================

  getBackdropUrl(movie: Phim): string {
    if (movie.anhNen?.trim()) return movie.anhNen.trim();
    if (movie.poster?.trim()) return movie.poster.trim();
    return FALLBACK_BACKDROP;
  }

  isUsingPosterFallback(movie: Phim): boolean {
    return !movie.anhNen?.trim() && !!movie.poster?.trim();
  }

  formatDateVN(isoDate: string | null): string {
    if (!isoDate) return 'Đang cập nhật';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  formatAge(age: number | null): string {
    if (age === null || age === undefined) return 'P';
    return age === 0 ? 'P' : `T${age}`;
  }

  formatGenres(movie: Phim): string {
    if (!movie.theLoais || movie.theLoais.length === 0) return 'Chưa phân loại';
    return movie.theLoais.map((t) => t.tenTheLoai).join(', ');
  }

  formatRating(movie: Phim): string {
    return movie.diemTrungBinh > 0 ? movie.diemTrungBinh.toFixed(1) : 'Mới';
  }

  formatTimeHHMM(dateTimeStr: string): string {
    if (!dateTimeStr) return '';
    const part = dateTimeStr.includes('T') ? dateTimeStr.split('T')[1] : dateTimeStr;
    return part.slice(0, 5);
  }

  formatIndex(idx: number): string {
    return idx + 1 < 10 ? `0${idx + 1}` : String(idx + 1);
  }

  isNowShowing(movie: Phim): boolean {
    return movie.trangThai.toLowerCase() === 'dang chieu';
  }

  private buildYoutubeEmbedUrl(rawUrl: string | null): string | null {
    if (!rawUrl || !rawUrl.trim()) return null;
    const url = rawUrl.trim();
    const watchMatch = /[?&]v=([a-zA-Z0-9_-]{11})/.exec(url);
    if (watchMatch) {
      return `https://www.youtube.com/embed/${watchMatch[1]}?autoplay=1&rel=0`;
    }
    const shortMatch = /youtu\.be\/([a-zA-Z0-9_-]{11})/.exec(url);
    if (shortMatch) {
      return `https://www.youtube.com/embed/${shortMatch[1]}?autoplay=1&rel=0`;
    }
    const embedMatch = /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/.exec(url);
    if (embedMatch) {
      return `https://www.youtube.com/embed/${embedMatch[1]}?autoplay=1&rel=0`;
    }
    return null;
  }

  private showToast(message: string): void {
    this.toastMessage.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3200);
  }
}
