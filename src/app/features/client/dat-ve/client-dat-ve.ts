import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, switchMap } from 'rxjs';
import { Phim } from '../../../core/models/phim.model';
import { Ghe, PhongChieu, PhongChieuSeatMap } from '../../../core/models/phong-chieu.model';
import { Combo } from '../../../core/models/san-pham.model';
import { SuatChieuDetail } from '../../../core/models/suat-chieu.model';
import { BookingFlowCacheService } from '../../../core/services/booking-flow-cache.service';
import { PhimService } from '../../../core/services/phim.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { SuatChieuService } from '../../../core/services/suat-chieu.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';

interface DayStripItem {
  isoDate: string; // YYYY-MM-DD
  dowLabel: string;
  dayNum: string;
  monthLabel: string;
  isToday: boolean;
  sessionCount: number;
}

interface RoomTabItem {
  id: number | 'all';
  label: string;
  badge: string;
  desc: string;
  tags: string[];
  minPrice: number | null;
}

interface SeatGridRow {
  rowLabel: string;
  cells: (Ghe | null)[];
}

const FALLBACK_BACKDROP =
  'https://lh3.googleusercontent.com/aida/ALJJyrAhefLRKCEShDvfpO94ed87oSmxyxvqjOuGV_hdyRbnEPZLW5WdRXDlSPecBwwd-eq36R1-aus0rII9v3-TEJwODpUSElzcmJMpwH0BGUhvYbMYpa_OCzcKBezdNfXg2pScdPDBJcdqMxin3JA0rFRf2V1eWPXOcrUvlRFSq4thpKnQyRs5PXHk0H1VRUOUUTYFSbC4lGJ0IpOly3BW5iX74duixdJcgJ3I9y4Pe_N_8bfLaTeaMRn-KK8';

const FALLBACK_COMBO_IMG =
  'https://lh3.googleusercontent.com/aida/ALJJyrA7g3wKxM_EI0iZVIWz4xk8xpSmnzE0Ru0D9PFEjVcQtsWjYC0aYeNBbqLkmn-WOOmTh4BxhRHPQOk631RjGAMMdi6c05YHF0R6uhzdJbuoH7RauewtC3zpt0-QTbFCRl8rL1JEAHbCLw6nGja2silT-FeVnDt0xbiFe-TZ4ixk9VHOHk7iZq5vhKPNlCTzs4Kjb7um0zn3oRRImYxXiAB8__9FOzJ9GRuspo846jet-eer9rRR29ZZnA';

@Component({
  selector: 'app-client-dat-ve',
  standalone: true,
  imports: [CommonModule, RouterLink, ClientTopbar],
  templateUrl: './client-dat-ve.html',
  styleUrl: './client-dat-ve.scss',
})
export class ClientDatVe implements OnInit, AfterViewInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly phimService = inject(PhimService);
  private readonly suatChieuService = inject(SuatChieuService);
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly bookingCache = inject(BookingFlowCacheService);

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Core data from Backend
  readonly movie = signal<Phim | null>(null);
  readonly allShowtimes = signal<SuatChieuDetail[]>([]);
  readonly allRooms = signal<PhongChieu[]>([]);
  readonly featuredCombo = signal<Combo | null>(null);

  readonly isLoading = signal(true);
  readonly isLoadingShowtimes = signal(false);
  readonly errorMessage = signal('');

  // Interactive Booking Step 1 State
  readonly dayOffset = signal(0); // shifts the 7-day window in multiples of 7
  readonly selectedDate = signal(this.toLocalIsoDate(new Date()));
  readonly selectedRoomId = signal<number | 'all'>('all');
  readonly selectedShowtimeId = signal<number | null>(null);

  // Animation trigger keys
  readonly stageReady = signal(false);
  readonly expAnimKey = signal(0);
  readonly sessionAnimKey = signal(0);
  readonly summaryPulseKey = signal(0);
  readonly bottomVisible = signal(false);

  // Step 2 Quick Seat Preview Modal
  readonly showSeatModal = signal(false);
  readonly isSeatModalClosing = signal(false);
  readonly isLoadingSeatMap = signal(false);
  readonly seatMap = signal<PhongChieuSeatMap | null>(null);
  readonly selectedSeatIds = signal<number[]>([]);

  // Toast
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private seatCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private bottomObserver: IntersectionObserver | null = null;

  // All open showtimes sorted chronologically
  readonly openShowtimes = computed<SuatChieuDetail[]>(() =>
    [...this.allShowtimes()]
      .filter((s) => s.trangThai.toLowerCase() === 'dang mo ban')
      .sort((a, b) => a.thoiGianBatDau.localeCompare(b.thoiGianBatDau))
  );

  // Room / Experience tabs built from real rooms
  readonly roomTabs = computed<RoomTabItem[]>(() => {
    const showtimes = this.openShowtimes();
    const rooms = this.allRooms();
    const roomMap = new Map<number, PhongChieu>();
    rooms.forEach((r) => roomMap.set(r.phongChieuId, r));

    const screeningRoomIds = Array.from(new Set(showtimes.map((s) => s.phongChieuId)));
    const targetRooms: PhongChieu[] =
      screeningRoomIds.length > 0
        ? screeningRoomIds
            .map((id) => roomMap.get(id))
            .filter((r): r is PhongChieu => !!r)
        : rooms.slice(0, 3);

    const tabs: RoomTabItem[] = [];

    if (targetRooms.length > 1) {
      const totalSeats = targetRooms.reduce((sum, r) => sum + (r.tongSoGhe || r.soHang * r.soCot), 0);
      const minPrice =
        showtimes.length > 0 ? Math.min(...showtimes.map((s) => s.giaVeCoBan)) : null;
      tabs.push({
        id: 'all',
        label: 'TẤT CẢ PHÒNG',
        badge: `${targetRooms.length} phòng chiếu`,
        desc: 'Hiển thị toàn bộ suất chiếu đang mở bán của phim trên mọi phòng chiếu tại Aura Cinema, giúp bạn chọn khung giờ thuận tiện nhất.',
        tags: [`${targetRooms.length} phòng chiếu`, `${totalSeats} tổng ghế`, 'Âm thanh vòm'],
        minPrice,
      });
    }

    for (const r of targetRooms) {
      const roomSessions = showtimes.filter((s) => s.phongChieuId === r.phongChieuId);
      const minPrice =
        roomSessions.length > 0 ? Math.min(...roomSessions.map((s) => s.giaVeCoBan)) : null;
      const lower = r.tenPhong.toLowerCase();
      const isImax = lower.includes('imax') || lower.includes('laser');
      const is3d = lower.includes('3d');
      const total = r.tongSoGhe || r.soHang * r.soCot;

      tabs.push({
        id: r.phongChieuId,
        label: r.tenPhong.toUpperCase(),
        badge: isImax ? 'IMAX LASER' : is3d ? '3D DIGITAL' : 'CLASSIC CINEMA',
        desc: isImax
          ? `Phòng chiếu ${r.tenPhong} chuẩn màn ảnh lớn với không gian rộng rãi, hình ảnh sắc nét và âm thanh vòm sống động.`
          : `Phòng chiếu ${r.tenPhong} bố trí ${r.soHang} hàng × ${r.soCot} cột bậc thang chuẩn rạp, tầm nhìn thoáng và ghế ngồi êm ái.`,
        tags: [
          `${total} ghế`,
          r.soGheVip > 0 ? `${r.soGheVip} ghế VIP` : `${r.soGheThuong} ghế Thường`,
          r.soGheDoi > 0 ? `${r.soGheDoi} ghế Đôi` : `${r.soHang} hàng × ${r.soCot} cột`,
        ],
        minPrice,
      });
    }

    if (tabs.length === 0) {
      tabs.push({
        id: 'all',
        label: 'CLASSIC CINEMA',
        badge: 'STANDARD 2D',
        desc: 'Trải nghiệm rạp chiếu truyền thống cỡ lớn: ghế nhung êm ái, bậc thang chuẩn rạp và màn hình sắc nét.',
        tags: ['Màn ảnh rộng', 'Âm thanh vòm', 'Bậc thang chuẩn rạp'],
        minPrice: 95000,
      });
    }

    return tabs;
  });

  readonly activeRoomTab = computed<RoomTabItem>(() => {
    const tabs = this.roomTabs();
    const sel = this.selectedRoomId();
    return tabs.find((t) => t.id === sel) ?? tabs[0];
  });

  // 7-day strip with real session count per day
  readonly dayStrip = computed<DayStripItem[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = this.toLocalIsoDate(today);
    const offset = this.dayOffset();
    const roomId = this.selectedRoomId();
    const sessions = this.openShowtimes().filter(
      (s) => roomId === 'all' || s.phongChieuId === roomId
    );

    const countByDate = new Map<string, number>();
    for (const s of sessions) {
      if (this.isPastSession(s)) continue;
      const d = s.thoiGianBatDau.slice(0, 10);
      countByDate.set(d, (countByDate.get(d) ?? 0) + 1);
    }

    const dowNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const items: DayStripItem[] = [];

    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + offset + i);
      const iso = this.toLocalIsoDate(d);
      const dayNum = String(d.getDate()).padStart(2, '0');
      const monthLabel = `TH${String(d.getMonth() + 1).padStart(2, '0')}`;
      items.push({
        isoDate: iso,
        dowLabel: iso === todayIso ? 'Hôm nay' : dowNames[d.getDay()],
        dayNum,
        monthLabel,
        isToday: iso === todayIso,
        sessionCount: countByDate.get(iso) ?? 0,
      });
    }
    return items;
  });

  // Showtimes for currently selected date + room filter
  readonly filteredSessions = computed<SuatChieuDetail[]>(() => {
    const date = this.selectedDate();
    const roomId = this.selectedRoomId();
    return this.openShowtimes().filter((s) => {
      const matchDate = s.thoiGianBatDau.slice(0, 10) === date;
      const matchRoom = roomId === 'all' || s.phongChieuId === roomId;
      return matchDate && matchRoom;
    });
  });

  // Nearest date that has upcoming open showtimes (for quick jump when selected date is empty)
  readonly nearestAvailableDate = computed<string | null>(() => {
    const roomId = this.selectedRoomId();
    const todayIso = this.toLocalIsoDate(new Date());
    const candidates = this.openShowtimes()
      .filter((s) => (roomId === 'all' || s.phongChieuId === roomId) && !this.isPastSession(s))
      .map((s) => s.thoiGianBatDau.slice(0, 10));

    if (candidates.length === 0) return null;
    const unique = Array.from(new Set(candidates)).sort();
    return unique.find((d) => d >= todayIso) ?? unique[0];
  });

  readonly selectedSession = computed<SuatChieuDetail | null>(() => {
    const id = this.selectedShowtimeId();
    const bookableList = this.filteredSessions().filter((s) => this.isSessionBookable(s));
    if (bookableList.length === 0) return null;
    return bookableList.find((s) => s.suatChieuId === id) ?? bookableList[0];
  });

  // Pricing reference card (real prices from selected session or movie's first session)
  readonly pricingSummary = computed(() => {
    const session = this.selectedSession() ?? this.openShowtimes()[0] ?? null;
    if (session) {
      return {
        thuong: session.giaVeThuong || session.giaVeCoBan,
        vip: session.giaVeVip || session.giaVeCoBan + 25000,
        doi: session.giaVeDoi || session.giaVeCoBan * 2 + 10000,
      };
    }
    return {
      thuong: 95000,
      vip: 120000,
      doi: 200000,
    };
  });

  // Seat grid rows for Quick Seat Preview Modal
  readonly seatGridRows = computed<SeatGridRow[]>(() => {
    const map = this.seatMap();
    if (!map) return [];
    const { soHang, soCot } = map.phongChieu;
    const lookup = new Map<string, Ghe>();
    for (const g of map.ghes) {
      lookup.set(`${g.hangGhe.toUpperCase()}-${g.cotGhe}`, g);
    }

    const rows: SeatGridRow[] = [];
    for (let r = 0; r < soHang; r++) {
      const rowLabel = String.fromCharCode(65 + r);
      const cells: (Ghe | null)[] = [];
      for (let c = 1; c <= soCot; c++) {
        cells.push(lookup.get(`${rowLabel}-${c}`) ?? null);
      }
      rows.push({ rowLabel, cells });
    }
    return rows;
  });

  readonly selectedSeatObjects = computed<Ghe[]>(() => {
    const map = this.seatMap();
    if (!map) return [];
    const idSet = new Set(this.selectedSeatIds());
    return map.ghes.filter((g) => idSet.has(g.gheId));
  });

  readonly selectedSeatsTotal = computed<number>(() => {
    const pricing = this.pricingSummary();
    return this.selectedSeatObjects().reduce((sum, g) => {
      const kind = this.getSeatKind(g.tenLoaiGhe);
      if (kind === 'vip') return sum + pricing.vip;
      if (kind === 'couple') return sum + pricing.doi;
      return sum + pricing.thuong;
    }, 0);
  });

  readonly selectedSeatsLabel = computed<string>(() => {
    const list = this.selectedSeatObjects()
      .map((g) => g.tenGhe)
      .sort();
    return list.length > 0 ? list.join(', ') : 'Chưa chọn';
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.showSeatModal()) {
      this.closeSeatModal();
    }
  }

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    // Non-blocking session-cached rooms & featured combo (never block page entry!)
    this.bookingCache.getRoomsCached().subscribe((rooms) => {
      this.allRooms.set(rooms);
    });
    this.bookingCache.getCombosCached().subscribe((combos) => {
      const bestCombo =
        [...combos].sort((a, b) => b.soLuongDaBan - a.soLuongDaBan || a.giaCombo - b.giaCombo)[0] ??
        null;
      this.featuredCombo.set(bestCombo);
    });

    this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.errorMessage.set('');
          const rawId = Number(params.get('phimId'));
          const preselectShowtimeId = Number(this.route.snapshot.queryParamMap.get('suatChieuId')) || null;
          const preselectDate = (this.route.snapshot.queryParamMap.get('ngay') || '').trim() || null;

          if (rawId > 0) {
            const cachedMovie = this.bookingCache.getMovie(rawId);
            if (cachedMovie) {
              // Instant 0ms paint using cached movie from Home/Phim while showtimes load in background
              this.movie.set(cachedMovie);
              this.allShowtimes.set([]);
              this.isLoading.set(false);
              this.isLoadingShowtimes.set(true);
              this.stageReady.set(false);
              requestAnimationFrame(() => {
                this.stageReady.set(true);
                this.observeBottomStrip();
              });

              return this.suatChieuService
                .getAll({ phimId: rawId, trangThai: 'Dang mo ban' })
                .pipe(
                  catchError(() => of([] as SuatChieuDetail[])),
                  switchMap((showtimes) =>
                    of({ movie: cachedMovie, showtimes, preselectShowtimeId, preselectDate, fromCache: true })
                  )
                );
            }

            // Direct URL reload without cache: only wait for movie + showtimes (not rooms/combos)
            this.isLoading.set(true);
            this.isLoadingShowtimes.set(true);
            this.stageReady.set(false);
            return forkJoin({
              movie: this.phimService.getById(rawId).pipe(catchError(() => of(null))),
              showtimes: this.suatChieuService
                .getAll({ phimId: rawId, trangThai: 'Dang mo ban' })
                .pipe(catchError(() => of([] as SuatChieuDetail[]))),
              preselectShowtimeId: of(preselectShowtimeId),
              preselectDate: of(preselectDate),
              fromCache: of(false),
            });
          }

          // No phimId provided (/dat-ve): pick first active movie automatically
          this.isLoading.set(true);
          this.isLoadingShowtimes.set(true);
          this.stageReady.set(false);
          return this.phimService.getAll('', 'Dang chieu', null, 1, 1).pipe(
            catchError(() => of(null)),
            switchMap((paged) => {
              const firstMovie = paged?.items?.[0] ?? null;
              if (!firstMovie) {
                return of({
                  movie: null,
                  showtimes: [] as SuatChieuDetail[],
                  preselectShowtimeId: null,
                  preselectDate: null,
                  fromCache: false,
                });
              }
              return this.suatChieuService
                .getAll({ phimId: firstMovie.phimId, trangThai: 'Dang mo ban' })
                .pipe(
                  catchError(() => of([] as SuatChieuDetail[])),
                  switchMap((showtimes) =>
                    of({ movie: firstMovie, showtimes, preselectShowtimeId, preselectDate, fromCache: false })
                  )
                );
            })
          );
        })
      )
      .subscribe({
        next: ({ movie, showtimes, preselectShowtimeId, preselectDate, fromCache }) => {
          this.isLoading.set(false);
          this.isLoadingShowtimes.set(false);
          if (!movie) {
            this.errorMessage.set('Không tìm thấy thông tin phim để đặt vé.');
            return;
          }

          this.bookingCache.setMovie(movie);
          this.movie.set(movie);
          this.allShowtimes.set(showtimes);
          this.initializeSelection(showtimes, preselectShowtimeId, preselectDate);
          this.sessionAnimKey.update((k) => k + 1);

          if (!fromCache) {
            requestAnimationFrame(() => {
              this.stageReady.set(true);
              this.observeBottomStrip();
            });
          }
        },
        error: () => {
          this.isLoading.set(false);
          this.isLoadingShowtimes.set(false);
          this.errorMessage.set('Không thể tải dữ liệu đặt vé từ máy chủ.');
        },
      });
  }

  ngAfterViewInit(): void {
    this.observeBottomStrip();
  }

  ngOnDestroy(): void {
    this.bottomObserver?.disconnect();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.seatCloseTimer) clearTimeout(this.seatCloseTimer);
  }

  private initializeSelection(
    showtimes: SuatChieuDetail[],
    preselectShowtimeId: number | null,
    preselectDate: string | null = null
  ): void {
    const open = [...showtimes]
      .filter((s) => s.trangThai.toLowerCase() === 'dang mo ban')
      .sort((a, b) => a.thoiGianBatDau.localeCompare(b.thoiGianBatDau));

    const tabs = this.roomTabs();
    this.selectedRoomId.set(tabs[0]?.id ?? 'all');

    // 1. Honor explicit ?suatChieuId=... from MovieDetailModal (chỉ tự chọn nếu chưa qua giờ)
    if (preselectShowtimeId) {
      const target = open.find((s) => s.suatChieuId === preselectShowtimeId);
      if (target && !this.isPastSession(target)) {
        const targetDate = target.thoiGianBatDau.slice(0, 10);
        this.jumpWeekToDate(targetDate);
        this.selectedDate.set(targetDate);
        this.selectedShowtimeId.set(target.suatChieuId);
        return;
      }
    }

    // 1b. Honor explicit ?ngay=YYYY-MM-DD from Movies date filter
    if (preselectDate && /^\d{4}-\d{2}-\d{2}$/.test(preselectDate)) {
      this.jumpWeekToDate(preselectDate);
      this.selectedDate.set(preselectDate);
      const firstOnDate = open.find(
        (s) => s.thoiGianBatDau.slice(0, 10) === preselectDate && !this.isPastSession(s)
      );
      this.selectedShowtimeId.set(firstOnDate?.suatChieuId ?? null);
      return;
    }

    // 2. Otherwise pick today if it has upcoming bookable showtimes, else nearest upcoming date
    const todayIso = this.toLocalIsoDate(new Date());
    const upcomingOpen = open.filter((s) => !this.isPastSession(s));
    const firstBookableToday = upcomingOpen.find((s) => s.thoiGianBatDau.slice(0, 10) === todayIso);

    if (firstBookableToday) {
      this.dayOffset.set(0);
      this.selectedDate.set(todayIso);
      this.selectedShowtimeId.set(firstBookableToday.suatChieuId);
    } else if (upcomingOpen.length > 0) {
      const upcoming = upcomingOpen[0];
      const upcomingDate = upcoming.thoiGianBatDau.slice(0, 10);
      this.jumpWeekToDate(upcomingDate);
      this.selectedDate.set(upcomingDate);
      this.selectedShowtimeId.set(upcoming.suatChieuId);
    } else {
      this.dayOffset.set(0);
      this.selectedDate.set(todayIso);
      this.selectedShowtimeId.set(null);
    }
  }

  private observeBottomStrip(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.bottomVisible.set(true);
      return;
    }
    const host = this.hostEl.nativeElement as HTMLElement;
    const target = host.querySelector('[data-booking-bottom]');
    if (!target) return;

    this.bottomObserver?.disconnect();
    this.bottomObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          this.bottomVisible.set(entry.isIntersecting);
        }
      },
      { rootMargin: '-74px 0px -20px 0px', threshold: 0 }
    );
    this.bottomObserver.observe(target);
  }

  // ==================== INTERACTIONS ====================

  selectRoomTab(roomId: number | 'all'): void {
    if (this.selectedRoomId() === roomId) return;
    this.selectedRoomId.set(roomId);
    this.expAnimKey.update((k) => k + 1);
    this.sessionAnimKey.update((k) => k + 1);

    const firstBookable = this.filteredSessions().find((s) => this.isSessionBookable(s));
    this.selectedShowtimeId.set(firstBookable?.suatChieuId ?? null);
    this.summaryPulseKey.update((k) => k + 1);
  }

  selectDay(isoDate: string): void {
    if (this.selectedDate() === isoDate) return;
    this.selectedDate.set(isoDate);
    this.sessionAnimKey.update((k) => k + 1);

    const firstBookable = this.filteredSessions().find((s) => this.isSessionBookable(s));
    this.selectedShowtimeId.set(firstBookable?.suatChieuId ?? null);
    this.summaryPulseKey.update((k) => k + 1);
  }

  shiftWeek(deltaDays: number): void {
    const next = Math.max(0, this.dayOffset() + deltaDays);
    if (next === this.dayOffset()) return;
    this.dayOffset.set(next);
    const firstDay = this.dayStrip()[0];
    if (firstDay) {
      this.selectDay(firstDay.isoDate);
    }
  }

  jumpToNearestDate(): void {
    const nearest = this.nearestAvailableDate();
    if (!nearest) return;
    this.jumpWeekToDate(nearest);
    this.selectedDate.set(nearest);
    this.sessionAnimKey.update((k) => k + 1);
    const firstBookable = this.filteredSessions().find((s) => this.isSessionBookable(s));
    this.selectedShowtimeId.set(firstBookable?.suatChieuId ?? null);
    this.summaryPulseKey.update((k) => k + 1);
  }

  selectSession(session: SuatChieuDetail): void {
    if (!this.isSessionBookable(session)) return;
    this.selectedShowtimeId.set(session.suatChieuId);
    this.summaryPulseKey.update((k) => k + 1);
  }

  // ==================== STEP 2 NAVIGATION ====================

  openSeatSelection(): void {
    const session = this.selectedSession();
    const activeMovie = this.movie();
    if (!session || !activeMovie || !this.isSessionBookable(session)) {
      this.showToast('Vui lòng chọn ngày và suất chiếu chưa quá giờ trước khi chọn ghế.');
      return;
    }

    void this.router.navigate(['/dat-ve', activeMovie.phimId, 'chon-ghe', session.suatChieuId]);
  }

  closeSeatModal(): void {
    if (!this.showSeatModal() || this.isSeatModalClosing()) return;
    this.isSeatModalClosing.set(true);
    if (this.seatCloseTimer) clearTimeout(this.seatCloseTimer);
    this.seatCloseTimer = setTimeout(() => {
      this.showSeatModal.set(false);
      this.isSeatModalClosing.set(false);
      this.seatCloseTimer = null;
    }, 230);
  }

  toggleSeat(ghe: Ghe): void {
    if (!ghe.trangThai) return;
    const current = this.selectedSeatIds();
    if (current.includes(ghe.gheId)) {
      this.selectedSeatIds.set(current.filter((id) => id !== ghe.gheId));
    } else {
      if (current.length >= 8) {
        this.showToast('Bạn chỉ có thể chọn tối đa 8 ghế trong một lần đặt.');
        return;
      }
      this.selectedSeatIds.set([...current, ghe.gheId]);
    }
  }

  isSeatSelected(gheId: number): boolean {
    return this.selectedSeatIds().includes(gheId);
  }

  confirmSeatSelection(): void {
    const session = this.selectedSession();
    const seats = this.selectedSeatObjects();
    if (!session || seats.length === 0) {
      this.showToast('Vui lòng chọn ít nhất 1 ghế ngồi trước khi tiếp tục.');
      return;
    }
    const total = this.formatCurrency(this.selectedSeatsTotal());
    this.closeSeatModal();
    this.showToast(
      `Đã chọn ${seats.length} ghế (${this.selectedSeatsLabel()}) • Suất ${this.formatTimeHHMM(session.thoiGianBatDau)} • ${total}đ.`
    );
  }

  goBackToMovies(): void {
    void this.router.navigate(['/phim']);
  }

  // ==================== HELPERS ====================

  private jumpWeekToDate(isoDate: string): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [y, m, d] = isoDate.split('-').map(Number);
    const target = new Date(y, (m || 1) - 1, d || 1);
    const diffDays = Math.floor((target.getTime() - today.getTime()) / 86400000);
    if (diffDays >= 0 && diffDays < 7) {
      this.dayOffset.set(0);
    } else if (diffDays >= 7) {
      this.dayOffset.set(Math.floor(diffDays / 7) * 7);
    } else {
      this.dayOffset.set(0);
    }
  }

  private toLocalIsoDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  getBackdropUrl(movie: Phim): string {
    if (movie.anhNen?.trim()) return movie.anhNen.trim();
    if (movie.poster?.trim()) return movie.poster.trim();
    return FALLBACK_BACKDROP;
  }

  isUsingPosterFallback(movie: Phim): boolean {
    return !movie.anhNen?.trim() && !!movie.poster?.trim();
  }

  getComboImage(): string {
    const img = this.featuredCombo()?.hinhAnh?.trim();
    return img || FALLBACK_COMBO_IMG;
  }

  getComboDiscountPercent(): number {
    const c = this.featuredCombo();
    if (!c || !c.giaGoc || c.giaGoc <= c.giaCombo) return 0;
    return Math.round(((c.giaGoc - c.giaCombo) / c.giaGoc) * 100);
  }

  isPastSession(session: SuatChieuDetail): boolean {
    if (!session.thoiGianBatDau) return false;
    const start = new Date(session.thoiGianBatDau);
    return !Number.isNaN(start.getTime()) && start.getTime() <= Date.now();
  }

  isSessionBookable(session: SuatChieuDetail): boolean {
    return !this.isPastSession(session) && this.getRemainingSeats(session) > 0;
  }

  getRemainingSeats(session: SuatChieuDetail): number {
    const total = session.tongSoGhe || 0;
    return Math.max(0, total - (session.soGheDaDat || 0));
  }

  isLowSeats(session: SuatChieuDetail): boolean {
    const remaining = this.getRemainingSeats(session);
    const total = session.tongSoGhe || 1;
    return remaining > 0 && (remaining <= 15 || remaining / total <= 0.2);
  }

  getSeatKind(tenLoaiGhe: string): 'standard' | 'vip' | 'couple' {
    const lower = (tenLoaiGhe || '').toLowerCase();
    if (lower.includes('vip')) return 'vip';
    if (lower.includes('doi') || lower.includes('đôi') || lower.includes('sweet')) return 'couple';
    return 'standard';
  }

  formatAge(age: number | null): string {
    if (age === null || age === undefined || age === 0) return 'P';
    return `T${age}`;
  }

  formatAgeNotice(age: number | null): string {
    if (age === null || age === undefined || age === 0) {
      return 'Phim phân loại P — phù hợp với khán giả ở mọi lứa tuổi.';
    }
    return `Phim phân loại T${age} dành cho khán giả từ ${age} tuổi trở lên.`;
  }

  formatGenres(movie: Phim): string {
    if (!movie.theLoais || movie.theLoais.length === 0) return 'Đang cập nhật';
    return movie.theLoais.map((t) => t.tenTheLoai).join(' / ');
  }

  formatDateVN(isoDate: string | null | undefined): string {
    if (!isoDate) return '--/--/----';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  formatShortDateVN(isoDate: string | null | undefined): string {
    if (!isoDate) return '';
    const parts = isoDate.slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}`;
  }

  formatTimeHHMM(dateTimeStr: string): string {
    if (!dateTimeStr) return '';
    const part = dateTimeStr.includes('T') ? dateTimeStr.split('T')[1] : dateTimeStr;
    return part.slice(0, 5);
  }

  formatCurrency(value: number | null | undefined): string {
    const num = Math.round(Number(value) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  private showToast(message: string): void {
    this.toastMessage.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3400);
  }
}
