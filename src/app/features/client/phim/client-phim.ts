import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  OnInit,
  afterRenderEffect,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { Phim, PhimSuatChieuTheoNgay } from '../../../core/models/phim.model';
import { SuatChieuDetail } from '../../../core/models/suat-chieu.model';
import { TheLoai } from '../../../core/models/the-loai.model';
import { BookingFlowCacheService } from '../../../core/services/booking-flow-cache.service';
import { PhimService } from '../../../core/services/phim.service';
import { SuatChieuService } from '../../../core/services/suat-chieu.service';
import { TheLoaiService } from '../../../core/services/the-loai.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';
import { MovieDetailModal } from './movie-detail-modal/movie-detail-modal';
import { MovieTrailerModal } from './movie-trailer-modal/movie-trailer-modal';

const FALLBACK_BACKDROP =
  'https://lh3.googleusercontent.com/aida/ALJJyrB8vGh4fZgERwkcGe1bb9S4nyv3K3j3cM0MGNbUhm5vBAUHVGDL7ANrncB6QMwNgOqQSxp6kHS0VtrPeHwJEwYW5CnjeSDdm5cME-6_-xWT16MYQtpLDaSW1Uwa9TXvhZzNlil3cANBC4bcOVMRFzVnt6j7NY17noPmj00WYCtLNM5KRQHyNaLDR8Wr1d0UU5I0PKYS7ZJxk_7M4DugV_52JU-2UuxGcXwHHKm9j9hfIJfmp2mrNrJaVbQ';

@Component({
  selector: 'app-client-phim',
  standalone: true,
  imports: [CommonModule, FormsModule, ClientTopbar, MovieDetailModal, MovieTrailerModal],
  templateUrl: './client-phim.html',
  styleUrl: './client-phim.scss',
})
export class ClientPhim implements OnInit, AfterViewInit, OnDestroy {
  private readonly phimService = inject(PhimService);
  private readonly suatChieuService = inject(SuatChieuService);
  private readonly theLoaiService = inject(TheLoaiService);
  private readonly bookingCache = inject(BookingFlowCacheService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  /** True when embedded inside ClientHome (hides duplicate topbar) */
  @Input() embedded = false;

  /** Incremented by Hero CTA ("Xem phim" / "Đặt vé ngay") to trigger a snappier reveal */
  @Input() set fastRevealTrigger(val: number) {
    if (val > 0) {
      this.pendingFastReveal = true;
      if (this.fastPendingTimer) clearTimeout(this.fastPendingTimer);
      this.fastPendingTimer = setTimeout(() => {
        this.pendingFastReveal = false;
      }, 2200);
      if (this.stageVisible()) {
        this.isFastReveal.set(true);
      }
    }
  }

  /** Scroll-reveal state (bi-directional: replays when scrolling down OR up) */
  readonly stageVisible = signal(false);
  readonly stagePlayKey = signal(0);
  readonly filterNonce = signal(0);
  readonly isManualSpotlightSwitch = signal(false);
  readonly isStripPaging = signal(false);
  readonly isFilterRefresh = signal(false);
  readonly isFastReveal = signal(false);

  /** 3D Card-flip animation state when clicking a poster in ĐANG MỞ BÁN & SẮP CHIẾU */
  readonly flippingMovieId = signal<number | null>(null);
  private flipTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingFastReveal = false;
  private fastPendingTimer: ReturnType<typeof setTimeout> | null = null;

  private stageObserver: IntersectionObserver | null = null;
  private itemObserver: IntersectionObserver | null = null;
  private readonly observedItems = new WeakSet<Element>();

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Raw data from Backend
  readonly allMovies = signal<Phim[]>([]);
  readonly openShowtimes = signal<SuatChieuDetail[]>([]);
  readonly genres = signal<TheLoai[]>([]);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');

  // Spotlight & numbered strip pagination (8 cards per strip page)
  readonly spotlightIndex = signal(0);
  readonly prevSpotlightMovie = signal<Phim | null>(null);
  readonly stripPage = signal(0);
  readonly stripPageSize = 8;

  // Search, Genre & Showtime Date filters
  readonly selectedGenreId = signal<number | 'all'>('all');
  readonly searchQuery = signal('');
  readonly todayIso = this.toLocalDateIso(new Date());
  readonly tomorrowIso = this.toLocalDateIso(this.addDays(new Date(), 1));
  readonly dateFilterMode = signal<'all' | 'today' | 'tomorrow' | 'custom'>('all');
  readonly customDateValue = signal('');

  readonly activeFilterDate = computed<string | null>(() => {
    const mode = this.dateFilterMode();
    if (mode === 'today') return this.todayIso;
    if (mode === 'tomorrow') return this.tomorrowIso;
    if (mode === 'custom') return this.customDateValue().trim() || null;
    return null;
  });

  // Map phimId -> số suất chiếu khả dụng (chưa qua giờ) trong ngày đang lọc
  readonly showtimeCountMapForActiveDate = computed<Map<number, number>>(() => {
    const targetDate = this.activeFilterDate();
    const map = new Map<number, number>();
    if (!targetDate) return map;

    const nowMs = Date.now();
    for (const sc of this.openShowtimes()) {
      if (sc.trangThai.toLowerCase() !== 'dang mo ban') continue;
      if (!sc.thoiGianBatDau || sc.thoiGianBatDau.slice(0, 10) !== targetDate) continue;
      // Nếu lọc hôm nay (hoặc bất kỳ ngày nào): bỏ các suất đã qua giờ bắt đầu
      const startMs = new Date(sc.thoiGianBatDau).getTime();
      if (!Number.isNaN(startMs) && startMs <= nowMs) continue;
      map.set(sc.phimId, (map.get(sc.phimId) ?? 0) + 1);
    }
    return map;
  });

  // Modals
  readonly detailMovie = signal<Phim | null>(null);
  readonly detailSchedule = signal<PhimSuatChieuTheoNgay | null>(null);
  readonly isLoadingDetailSchedule = signal(false);
  readonly isDetailClosing = signal(false);
  private detailCloseTimer: ReturnType<typeof setTimeout> | null = null;

  readonly trailerMovie = signal<Phim | null>(null);
  readonly trailerEmbedUrl = signal<SafeResourceUrl | null>(null);
  readonly isTrailerClosing = signal(false);
  private trailerCloseTimer: ReturnType<typeof setTimeout> | null = null;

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
    const targetDate = this.activeFilterDate();
    const dateCounts = this.showtimeCountMapForActiveDate();

    return this.catalogMovies().filter((m) => {
      const matchGenre =
        genreId === 'all' || m.theLoais.some((t) => t.theLoaiId === genreId);
      const matchSearch =
        !q ||
        m.tenPhim.toLowerCase().includes(q) ||
        (m.daoDien && m.daoDien.toLowerCase().includes(q)) ||
        (m.ngonNgu && m.ngonNgu.toLowerCase().includes(q)) ||
        m.theLoais.some((t) => t.tenTheLoai.toLowerCase().includes(q));
      const matchDate = !targetDate || (dateCounts.get(m.phimId) ?? 0) > 0;
      return matchGenre && matchSearch && matchDate;
    });
  });

  readonly nowShowingMovies = computed<Phim[]>(() =>
    this.filteredMovies().filter((m) => m.trangThai.toLowerCase() === 'dang chieu')
  );

  readonly comingSoonMovies = computed<Phim[]>(() =>
    this.filteredMovies().filter((m) => m.trangThai.toLowerCase() === 'sap chieu')
  );

  constructor() {
    afterRenderEffect(() => {
      // Runs guaranteed AFTER Angular commits updated DOM on load or genre/search filter
      this.isLoading();
      this.filteredMovies();
      this.filterNonce();
      this.observeScrollItems();
    });
  }

  ngOnInit(): void {
    if (!this.embedded) {
      this.stageVisible.set(true);
    }
    this.loadCatalog();
  }

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.stageVisible.set(true);
      const host = this.hostEl.nativeElement as HTMLElement;
      host.querySelectorAll('[data-scroll-reveal]').forEach((el) => el.classList.add('is-in-view'));
      return;
    }

    const host = this.hostEl.nativeElement as HTMLElement;

    // 1. Observe full Phim Stage (replays sequentially top -> bottom on scroll down OR scroll up)
    this.stageObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.08) {
            if (!this.stageVisible()) {
              this.isManualSpotlightSwitch.set(false);
              this.isStripPaging.set(false);
              this.isFilterRefresh.set(false);
              this.isFastReveal.set(this.pendingFastReveal);
              this.pendingFastReveal = false;
              this.stagePlayKey.update((k) => k + 1);
              this.stageVisible.set(true);
            }
          } else if (!entry.isIntersecting || entry.intersectionRatio <= 0.02) {
            if (this.stageVisible()) {
              this.stageVisible.set(false);
              this.isFastReveal.set(false);
              this.isManualSpotlightSwitch.set(false);
              this.isStripPaging.set(false);
              this.isFilterRefresh.set(false);
            }
          }
        }
      },
      {
        rootMargin: '-74px 0px -24px 0px',
        threshold: [0, 0.02, 0.08],
      }
    );

    const stageNode = host.querySelector('[data-reveal="stage"]');
    if (stageNode) {
      this.stageObserver.observe(stageNode);
    }

    // 2. Observe individual catalog headers, movie cards & footer for bi-directional repeatable reveals
    this.itemObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting) {
            el.classList.add('is-in-view');
          } else {
            el.classList.remove('is-in-view');
          }
        }
      },
      {
        rootMargin: '-74px 0px -24px 0px',
        threshold: 0,
      }
    );

    this.observeScrollItems();
  }

  private observeScrollItems(): void {
    if (!this.itemObserver) return;
    const host = this.hostEl.nativeElement as HTMLElement;
    const nodes = host.querySelectorAll('[data-scroll-reveal]');
    nodes.forEach((node) => {
      if (!this.observedItems.has(node)) {
        this.observedItems.add(node);
        this.itemObserver?.observe(node);
      }
    });
  }

  ngOnDestroy(): void {
    this.stageObserver?.disconnect();
    this.itemObserver?.disconnect();
    if (this.flipTimer) clearTimeout(this.flipTimer);
    if (this.fastPendingTimer) clearTimeout(this.fastPendingTimer);
    if (this.detailCloseTimer) clearTimeout(this.detailCloseTimer);
    if (this.trailerCloseTimer) clearTimeout(this.trailerCloseTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadCatalog(): void {
    this.isLoading.set(true);
    this.errorMessage.set('');

    forkJoin({
      moviesPaged: this.phimService.getAll('', null, null, 1, 100).pipe(catchError(() => of(null))),
      genres: this.theLoaiService.getAll().pipe(catchError(() => of([] as TheLoai[]))),
      showtimes: this.suatChieuService
        .getAll({ trangThai: 'Dang mo ban' })
        .pipe(catchError(() => of([] as SuatChieuDetail[]))),
    }).subscribe({
      next: ({ moviesPaged, genres, showtimes }) => {
        this.isLoading.set(false);
        if (moviesPaged) {
          this.allMovies.set(moviesPaged.items);
          this.bookingCache.setMovies(moviesPaged.items);
        } else {
          this.errorMessage.set('Không thể tải danh sách phim từ máy chủ.');
        }
        this.genres.set(genres.filter((g) => g.trangThai));
        this.openShowtimes.set(showtimes);
      },
      error: () => {
        this.isLoading.set(false);
        this.errorMessage.set('Không thể kết nối tới máy chủ Backend.');
      },
    });
  }

  // ==================== SPOTLIGHT CONTROLS ====================

  selectSpotlight(globalIndex: number): void {
    const current = this.spotlightMovie();
    if (current && globalIndex !== this.spotlightIndex()) {
      this.prevSpotlightMovie.set(current);
    }
    this.isManualSpotlightSwitch.set(true);
    this.isFastReveal.set(false);
    this.spotlightIndex.set(globalIndex);

    const movie = this.spotlightSource()[globalIndex];
    if (movie) {
      this.triggerCardFlip(movie.phimId);
    }
  }

  private triggerCardFlip(movieId: number): void {
    if (this.flipTimer) clearTimeout(this.flipTimer);
    this.flippingMovieId.set(null);
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => {
        this.flippingMovieId.set(movieId);
        this.flipTimer = setTimeout(() => {
          this.flippingMovieId.set(null);
        }, 900);
      });
    } else {
      this.flippingMovieId.set(movieId);
    }
  }

  prevStripPage(): void {
    const totalPages = this.totalStripPages();
    if (totalPages <= 1) return;
    const current = this.spotlightMovie();
    if (current) this.prevSpotlightMovie.set(current);
    this.isManualSpotlightSwitch.set(true);
    this.isFilterRefresh.set(false);
    this.isStripPaging.set(true);
    const prevPage = (this.safeStripPage() - 1 + totalPages) % totalPages;
    this.stripPage.set(prevPage);
    this.spotlightIndex.set(prevPage * this.stripPageSize);
  }

  nextStripPage(): void {
    const totalPages = this.totalStripPages();
    if (totalPages <= 1) return;
    const current = this.spotlightMovie();
    if (current) this.prevSpotlightMovie.set(current);
    this.isManualSpotlightSwitch.set(true);
    this.isFilterRefresh.set(false);
    this.isStripPaging.set(true);
    const nextPage = (this.safeStripPage() + 1) % totalPages;
    this.stripPage.set(nextPage);
    this.spotlightIndex.set(nextPage * this.stripPageSize);
  }

  // ==================== FILTER CONTROLS ====================

  private triggerFilterRefresh(): void {
    const current = this.spotlightMovie();
    if (current) this.prevSpotlightMovie.set(current);
    this.isFastReveal.set(false);
    this.isStripPaging.set(false);
    this.isManualSpotlightSwitch.set(true);
    this.isFilterRefresh.set(true);
    this.stripPage.set(0);
    this.spotlightIndex.set(0);
    this.filterNonce.update((n) => n + 1);
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.triggerFilterRefresh();
  }

  clearSearch(): void {
    if (!this.searchQuery()) return;
    this.searchQuery.set('');
    this.triggerFilterRefresh();
  }

  selectGenre(genreId: number | 'all'): void {
    if (this.selectedGenreId() === genreId) return;
    this.selectedGenreId.set(genreId);
    this.triggerFilterRefresh();
  }

  selectDateMode(mode: 'all' | 'today' | 'tomorrow'): void {
    if (this.dateFilterMode() === mode) return;
    this.dateFilterMode.set(mode);
    if (mode !== 'all') {
      this.customDateValue.set(mode === 'today' ? this.todayIso : this.tomorrowIso);
    } else {
      this.customDateValue.set('');
    }
    this.triggerFilterRefresh();
  }

  onCustomDateChange(isoDate: string): void {
    const cleaned = (isoDate || '').trim();
    this.customDateValue.set(cleaned);
    if (!cleaned) {
      this.dateFilterMode.set('all');
    } else if (cleaned === this.todayIso) {
      this.dateFilterMode.set('today');
    } else if (cleaned === this.tomorrowIso) {
      this.dateFilterMode.set('tomorrow');
    } else {
      this.dateFilterMode.set('custom');
    }
    this.triggerFilterRefresh();
  }

  getMovieShowtimeCountOnActiveDate(phimId: number): number {
    return this.showtimeCountMapForActiveDate().get(phimId) ?? 0;
  }

  formatShortDate(isoDate: string | null): string {
    if (!isoDate) return '';
    const parts = isoDate.slice(0, 10).split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}` : isoDate;
  }

  resetFilters(): void {
    this.selectedGenreId.set('all');
    this.searchQuery.set('');
    this.dateFilterMode.set('all');
    this.customDateValue.set('');
    this.triggerFilterRefresh();
  }

  private toLocalDateIso(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private addDays(date: Date, days: number): Date {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  // ==================== DETAIL, TRAILER & BOOKING ====================

  openDetailModal(movie: Phim, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    if (this.detailCloseTimer) {
      clearTimeout(this.detailCloseTimer);
      this.detailCloseTimer = null;
    }
    this.isDetailClosing.set(false);
    this.detailMovie.set(movie);
    this.detailSchedule.set(null);
    this.isLoadingDetailSchedule.set(true);

    this.phimService
      .getSuatChieusByDate(movie.phimId, this.activeFilterDate() ?? undefined)
      .pipe(catchError(() => of(null)))
      .subscribe((schedule) => {
        this.isLoadingDetailSchedule.set(false);
        this.detailSchedule.set(schedule);
      });
  }

  closeDetailModal(): void {
    if (!this.detailMovie() || this.isDetailClosing()) return;
    this.isDetailClosing.set(true);
    if (this.detailCloseTimer) clearTimeout(this.detailCloseTimer);
    this.detailCloseTimer = setTimeout(() => {
      this.detailMovie.set(null);
      this.detailSchedule.set(null);
      this.isDetailClosing.set(false);
      this.detailCloseTimer = null;
    }, 230);
  }

  openTrailerModal(movie: Phim, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    if (this.trailerCloseTimer) {
      clearTimeout(this.trailerCloseTimer);
      this.trailerCloseTimer = null;
    }
    this.isTrailerClosing.set(false);
    this.trailerMovie.set(movie);
    const embedUrl = this.buildYoutubeEmbedUrl(movie.trailer);
    this.trailerEmbedUrl.set(
      embedUrl ? this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl) : null
    );
  }

  closeTrailerModal(): void {
    if (!this.trailerMovie() || this.isTrailerClosing()) return;
    this.isTrailerClosing.set(true);
    if (this.trailerCloseTimer) clearTimeout(this.trailerCloseTimer);
    this.trailerCloseTimer = setTimeout(() => {
      this.trailerMovie.set(null);
      this.trailerEmbedUrl.set(null);
      this.isTrailerClosing.set(false);
      this.trailerCloseTimer = null;
    }, 230);
  }

  switchTrailerToDetail(movie: Phim): void {
    this.trailerMovie.set(null);
    this.trailerEmbedUrl.set(null);
    this.isTrailerClosing.set(false);
    if (this.trailerCloseTimer) {
      clearTimeout(this.trailerCloseTimer);
      this.trailerCloseTimer = null;
    }
    this.openDetailModal(movie);
  }

  onBookNow(movie: Phim, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.bookingCache.setMovie(movie);
    this.detailMovie.set(null);
    this.isDetailClosing.set(false);
    this.trailerMovie.set(null);
    this.trailerEmbedUrl.set(null);
    this.isTrailerClosing.set(false);
    const activeDate = this.activeFilterDate();
    void this.router.navigate(['/dat-ve', movie.phimId], {
      queryParams: activeDate ? { ngay: activeDate } : undefined,
    });
  }

  onBookShowtime(payload: { movie: Phim; suatChieuId: number }): void {
    this.bookingCache.setMovie(payload.movie);
    this.detailMovie.set(null);
    this.isDetailClosing.set(false);
    void this.router.navigate(['/dat-ve', payload.movie.phimId], {
      queryParams: { suatChieuId: payload.suatChieuId },
    });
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
    const embedMatch = /youtube\.com\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/.exec(url);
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
