import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Phim } from '../../../core/models/phim.model';
import {
  SuatChieuDetail,
  SuatChieuSeatItem,
  SuatChieuSeatMap,
} from '../../../core/models/suat-chieu.model';
import { BookingFlowCacheService } from '../../../core/services/booking-flow-cache.service';
import { PhimService } from '../../../core/services/phim.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { SuatChieuService } from '../../../core/services/suat-chieu.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';
import { AuditoriumScene3D, OpticalTelemetry3D } from './auditorium-scene-3d';

interface MiniMapRow {
  rowLabel: string;
  cells: (SuatChieuSeatItem | null)[];
}

const DEFAULT_TELEMETRY: OpticalTelemetry3D = {
  distanceMeters: 10.4,
  distanceLabel: '10.4 m',
  fovDeg: 52,
  fovLabel: '52°',
  verticalTiltDeg: 0,
  verticalTiltLabel: 'Ngang tầm mắt',
  offsetMeters: 0,
  offsetLabel: '0.0 m',
  offsetDirLabel: 'chính giữa tâm',
  screenSizeLabel: '10.0m × 5.0m',
  qualityScore: 95,
  qualityLabel: 'Góc nhìn vàng',
};

@Component({
  selector: 'app-client-xem-truoc-ghe',
  standalone: true,
  imports: [CommonModule, RouterLink, ClientTopbar],
  templateUrl: './client-xem-truoc-ghe.html',
  styleUrl: './client-xem-truoc-ghe.scss',
})
export class ClientXemTruocGhe implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly phimService = inject(PhimService);
  private readonly suatChieuService = inject(SuatChieuService);
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly bookingCache = inject(BookingFlowCacheService);

  @ViewChild('webglHost')
  set webglHostRef(el: ElementRef<HTMLElement> | undefined) {
    this.canvasHostEl = el?.nativeElement ?? null;
    if (this.canvasHostEl && this.seatMapData() && !this.scene3d) {
      this.initThreeScene();
    }
  }

  private canvasHostEl: HTMLElement | null = null;
  private scene3d: AuditoriumScene3D | null = null;

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Core data from Backend
  readonly seatMapData = signal<SuatChieuSeatMap | null>(null);
  readonly movie = signal<Phim | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly stageReady = signal(false);

  // Active viewed seat + synced selected seats
  readonly activeSeatId = signal<number | null>(null);
  readonly selectedSeatIds = signal<number[]>([]);
  readonly telemetry = signal<OpticalTelemetry3D>(DEFAULT_TELEMETRY);

  // 3D Cinema Screen mode: defaults to 'trailer' with sound ON by default
  readonly screenMode = signal<'backdrop' | 'trailer'>('trailer');
  readonly isTrailerSoundOn = signal(true);
  readonly isOverviewMode = signal(false);
  readonly isHudHidden = signal(false);

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isHudHidden()) {
      this.isHudHidden.set(false);
    }
  }

  // Toast
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly showtime = computed<SuatChieuDetail | null>(() => this.seatMapData()?.suatChieu ?? null);

  readonly activeSeatsList = computed<SuatChieuSeatItem[]>(() =>
    (this.seatMapData()?.ghes ?? []).filter((g) => g.trangThai)
  );

  readonly activeSeat = computed<SuatChieuSeatItem | null>(() => {
    const id = this.activeSeatId();
    const list = this.activeSeatsList();
    if (list.length === 0) return null;
    return list.find((s) => s.gheId === id) ?? list[0];
  });

  // Quick Seat Switcher Pills (selected seats + representative front/left/center/back positions)
  readonly quickPresetSeats = computed<SuatChieuSeatItem[]>(() => {
    const data = this.seatMapData();
    const list = this.activeSeatsList();
    if (!data || list.length === 0) return [];

    const result: SuatChieuSeatItem[] = [];
    const seen = new Set<number>();
    const add = (seat: SuatChieuSeatItem | undefined) => {
      if (seat && !seen.has(seat.gheId)) {
        seen.add(seat.gheId);
        result.push(seat);
      }
    };

    const pickedSet = new Set(this.selectedSeatIds());
    list.filter((s) => pickedSet.has(s.gheId)).slice(0, 3).forEach(add);

    const findNearest = (rRatio: number, cRatio: number) => {
      const targetR = rRatio * Math.max(1, data.soHang - 1);
      const targetC = 1 + cRatio * Math.max(1, data.soCot - 1);
      return [...list].sort((a, b) => {
        const da = Math.hypot(this.rowToIndex(a.hangGhe) - targetR, a.cotGhe - targetC);
        const db = Math.hypot(this.rowToIndex(b.hangGhe) - targetR, b.cotGhe - targetC);
        return da - db;
      })[0];
    };

    [
      findNearest(0.02, 0.5),
      findNearest(0.35, 0.15),
      findNearest(0.55, 0.5),
      findNearest(0.75, 0.85),
      findNearest(0.98, 0.5),
    ].forEach(add);

    return result.slice(0, 6);
  });

  // Clickable Mini Auditorium Map from real room dimensions
  readonly miniMapRows = computed<MiniMapRow[]>(() => {
    const data = this.seatMapData();
    if (!data) return [];
    const lookup = new Map<string, SuatChieuSeatItem>();
    for (const g of data.ghes) {
      if (g.trangThai) {
        lookup.set(`${g.hangGhe.toUpperCase()}_${g.cotGhe}`, g);
      }
    }

    const rows: MiniMapRow[] = [];
    for (let r = 0; r < data.soHang; r++) {
      const rowLabel = String.fromCharCode(65 + r);
      const cells: (SuatChieuSeatItem | null)[] = [];
      for (let c = 1; c <= data.soCot; c++) {
        cells.push(lookup.get(`${rowLabel}_${c}`) ?? null);
      }
      rows.push({ rowLabel, cells });
    }
    return rows;
  });

  readonly youtubeVideoId = computed<string | null>(() =>
    this.extractYoutubeId(this.movie()?.trailer ?? '')
  );

  readonly hasTrailer = computed<boolean>(() => !!this.youtubeVideoId());

  readonly isActiveSeatSelected = computed<boolean>(() => {
    const seat = this.activeSeat();
    return !!seat && this.selectedSeatIds().includes(seat.gheId);
  });

  readonly isActiveSeatUnavailable = computed<boolean>(() => {
    const seat = this.activeSeat();
    return !seat || seat.trangThaiDat !== 'trong';
  });

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.isLoading.set(true);
          this.errorMessage.set('');
          this.stageReady.set(false);
          this.disposeThreeScene();

          const suatChieuId = Number(params.get('suatChieuId'));
          if (!suatChieuId || suatChieuId <= 0) {
            return of(null);
          }

          const rawSeats = this.route.snapshot.queryParamMap.get('seats') ?? '';
          const parsedSelected = rawSeats
            .split(',')
            .map((v) => Number(v.trim()))
            .filter((n) => Number.isFinite(n) && n > 0);
          this.selectedSeatIds.set(parsedSelected);

          const requestedSeatId = Number(this.route.snapshot.queryParamMap.get('seatId')) || null;

          // Instant zero-lag path: reuse seatMap & movie preloaded from Step 2 (ClientChonGhe)
          const cachedSeatMap = this.bookingCache.getSeatMap(suatChieuId);
          if (cachedSeatMap) {
            const cachedMovie = this.bookingCache.getMovie(cachedSeatMap.suatChieu.phimId);
            if (cachedMovie) {
              return of({
                seatMap: cachedSeatMap,
                movie: cachedMovie,
                requestedSeatId,
              });
            }
            return forkJoin({
              seatMap: of(cachedSeatMap),
              movie: this.phimService
                .getById(cachedSeatMap.suatChieu.phimId)
                .pipe(catchError(() => of(null))),
              requestedSeatId: of(requestedSeatId),
            });
          }

          return this.suatChieuService.getSeatMap(suatChieuId).pipe(
            catchError(() =>
              this.suatChieuService.getById(suatChieuId).pipe(
                catchError(() => of(null)),
                switchMap((detail) => {
                  if (!detail) return of(null);
                  return this.phongChieuService.getSeatMap(detail.phongChieuId).pipe(
                    catchError(() => of(null)),
                    map((roomMap) => {
                      if (!roomMap) return null;
                      const ghes: SuatChieuSeatItem[] = roomMap.ghes.map((g) => {
                        const kind = this.getSeatKind(g.tenLoaiGhe);
                        const price =
                          kind === 'vip'
                            ? detail.giaVeVip || detail.giaVeCoBan + 25000
                            : kind === 'couple'
                              ? detail.giaVeDoi || detail.giaVeCoBan * 2 + 10000
                              : detail.giaVeThuong || detail.giaVeCoBan;
                        return {
                          gheId: g.gheId,
                          tenGhe: g.tenGhe,
                          hangGhe: g.hangGhe,
                          cotGhe: g.cotGhe,
                          loaiGheId: g.loaiGheId,
                          tenLoaiGhe: g.tenLoaiGhe,
                          trangThai: g.trangThai,
                          trangThaiDat: 'trong',
                          giaVe: price,
                        };
                      });
                      return {
                        suatChieu: detail,
                        soHang: roomMap.phongChieu.soHang,
                        soCot: roomMap.phongChieu.soCot,
                        ghes,
                      } as SuatChieuSeatMap;
                    })
                  );
                })
              )
            ),
            switchMap((seatMap) => {
              if (!seatMap) return of(null);
              return forkJoin({
                seatMap: of(seatMap),
                movie: this.phimService
                  .getById(seatMap.suatChieu.phimId)
                  .pipe(catchError(() => of(null))),
                requestedSeatId: of(requestedSeatId),
              });
            })
          );
        })
      )
      .subscribe({
        next: (bundle) => {
          this.isLoading.set(false);
          if (!bundle) {
            this.errorMessage.set('Không tìm thấy suất chiếu hoặc sơ đồ phòng chiếu.');
            return;
          }

          this.seatMapData.set(bundle.seatMap);
          this.movie.set(bundle.movie);
          this.bookingCache.setSeatMap(bundle.seatMap.suatChieu.suatChieuId, bundle.seatMap);
          if (bundle.movie) {
            this.bookingCache.setMovie(bundle.movie);
          }

          // Automatically play trailer on the 3D screen if available; fall back to backdrop otherwise
          this.screenMode.set(this.youtubeVideoId() ? 'trailer' : 'backdrop');

          const activeList = bundle.seatMap.ghes.filter((g) => g.trangThai);
          const pickedIds = this.selectedSeatIds();

          if (bundle.requestedSeatId && activeList.some((g) => g.gheId === bundle.requestedSeatId)) {
            this.activeSeatId.set(bundle.requestedSeatId);
          } else if (pickedIds.length > 0 && activeList.some((g) => g.gheId === pickedIds[0])) {
            this.activeSeatId.set(pickedIds[0]);
          } else if (activeList.length > 0) {
            const targetR = Math.round((bundle.seatMap.soHang - 1) * 0.58);
            const targetC = (bundle.seatMap.soCot + 1) / 2;
            const best = [...activeList].sort((a, b) => {
              const da = Math.hypot(this.rowToIndex(a.hangGhe) - targetR, a.cotGhe - targetC);
              const db = Math.hypot(this.rowToIndex(b.hangGhe) - targetR, b.cotGhe - targetC);
              return da - db;
            })[0];
            this.activeSeatId.set(best?.gheId ?? activeList[0].gheId);
          }

          requestAnimationFrame(() => {
            this.initThreeScene();
            this.stageReady.set(true);
          });
        },
        error: () => {
          this.isLoading.set(false);
          this.errorMessage.set('Không thể tải dữ liệu mô phỏng phòng chiếu 3D.');
        },
      });
  }

  ngOnDestroy(): void {
    this.disposeThreeScene();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  private initThreeScene(): void {
    const data = this.seatMapData();
    const host = this.canvasHostEl;
    if (!data || !host) return;

    this.disposeThreeScene();

    const m = this.movie();
    const screenUrl = m?.anhNen?.trim() || m?.poster?.trim() || data.suatChieu.poster || null;

    const engine = new AuditoriumScene3D(host);
    engine.buildAuditorium({
      soHang: data.soHang,
      soCot: data.soCot,
      seats: data.ghes,
      movieTitle: data.suatChieu.tenPhim,
      roomName: data.suatChieu.tenPhong,
      screenImageUrl: screenUrl,
    });
    engine.setSelectedSeats(this.selectedSeatIds());

    const initialSeat = this.activeSeat();
    if (initialSeat) {
      this.telemetry.set(engine.focusSeat(initialSeat, true));
    }

    this.scene3d = engine;
    this.syncScreenTrailerState(0);
  }

  private disposeThreeScene(): void {
    if (this.scene3d) {
      this.scene3d.dispose();
      this.scene3d = null;
    }
  }

  // ==================== 3D MOUSE-FOLLOW HEAD LOOK ====================

  onViewportMouseMove(event: MouseEvent): void {
    if (!this.scene3d) return;
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    this.scene3d.setMouseLook(nx, ny);
  }

  onViewportMouseLeave(): void {
    this.scene3d?.resetMouseLook();
  }

  // ==================== SEAT & TRAILER ACTIONS ====================

  selectViewSeat(seat: SuatChieuSeatItem): void {
    this.activeSeatId.set(seat.gheId);
    this.isOverviewMode.set(false);
    if (this.scene3d) {
      // Smoothly flies the 3D WebGL camera to the newly selected seat!
      this.telemetry.set(this.scene3d.focusSeat(seat, false));
    }
  }

  toggleOverviewMode(): void {
    if (!this.scene3d) return;
    if (this.isOverviewMode()) {
      this.isOverviewMode.set(false);
      const seat = this.activeSeat();
      if (seat) {
        this.telemetry.set(this.scene3d.focusSeat(seat, false));
      }
    } else {
      this.isOverviewMode.set(true);
      this.scene3d.focusOverview();
    }
  }

  toggleHudVisibility(): void {
    this.isHudHidden.update((v) => !v);
  }

  togglePickActiveSeat(): void {
    const seat = this.activeSeat();
    if (!seat) return;
    if (seat.trangThaiDat !== 'trong') {
      this.showToast(
        seat.trangThaiDat === 'da-dat'
          ? `Ghế ${seat.tenGhe} đã có người đặt.`
          : `Ghế ${seat.tenGhe} đang được khách khác tạm giữ.`
      );
      return;
    }

    const current = this.selectedSeatIds();
    let next: number[];
    if (current.includes(seat.gheId)) {
      next = current.filter((id) => id !== seat.gheId);
      this.showToast(`Đã bỏ chọn ghế ${seat.tenGhe}.`);
    } else {
      if (current.length >= 8) {
        this.showToast('Bạn chỉ có thể chọn tối đa 8 ghế trong một đơn.');
        return;
      }
      next = [...current, seat.gheId];
      this.showToast(`Đã thêm ghế ${seat.tenGhe} (${this.formatCurrency(seat.giaVe)}đ) vào lựa chọn.`);
    }

    this.selectedSeatIds.set(next);
    this.scene3d?.setSelectedSeats(next);
  }

  setScreenMode(mode: 'backdrop' | 'trailer'): void {
    if (mode === 'trailer' && !this.youtubeVideoId()) {
      this.showToast('Phim này chưa cập nhật đường dẫn trailer YouTube.');
      return;
    }
    this.screenMode.set(mode);
    this.syncScreenTrailerState();
  }

  toggleTrailerSound(): void {
    if (!this.youtubeVideoId()) {
      this.showToast('Phim này chưa cập nhật đường dẫn trailer YouTube.');
      return;
    }
    if (this.screenMode() !== 'trailer') {
      this.screenMode.set('trailer');
      this.isTrailerSoundOn.set(true);
    } else {
      this.isTrailerSoundOn.update((v) => !v);
    }
    this.syncScreenTrailerState();
  }

  private syncScreenTrailerState(deferMountMs = 0): void {
    if (!this.scene3d) return;
    if (this.screenMode() === 'trailer' && this.youtubeVideoId()) {
      this.scene3d.setScreenTrailer(this.youtubeVideoId(), !this.isTrailerSoundOn(), deferMountMs);
    } else {
      this.scene3d.setScreenTrailer(null, true, 0);
    }
  }

  goBackToSeatMap(): void {
    const s = this.showtime();
    const seatsParam = this.selectedSeatIds().join(',');
    if (s) {
      void this.router.navigate(['/dat-ve', s.phimId, 'chon-ghe', s.suatChieuId], {
        queryParams: seatsParam ? { seats: seatsParam } : undefined,
      });
      return;
    }
    void this.router.navigate(['/phim']);
  }

  // ==================== HELPERS ====================

  isSeatInSelection(gheId: number): boolean {
    return this.selectedSeatIds().includes(gheId);
  }

  getSeatKind(tenLoaiGhe: string): 'standard' | 'vip' | 'couple' {
    const lower = (tenLoaiGhe || '').toLowerCase();
    if (lower.includes('vip')) return 'vip';
    if (lower.includes('doi') || lower.includes('đôi') || lower.includes('sweet')) return 'couple';
    return 'standard';
  }

  getSeatTypeFullLabel(tenLoaiGhe: string): string {
    const kind = this.getSeatKind(tenLoaiGhe);
    if (kind === 'vip') return 'Ghế VIP';
    if (kind === 'couple') return 'Ghế Đôi Sweetbox';
    return 'Ghế Thường';
  }

  formatSeatHeading(seat: SuatChieuSeatItem): string {
    const numPart = seat.tenGhe.replace(/^[A-Za-z]+/, '') || String(seat.cotGhe);
    return `HÀNG ${seat.hangGhe.toUpperCase()}, GHẾ ${numPart}`;
  }

  formatCurrency(value: number | null | undefined): string {
    const num = Math.round(Number(value) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  private rowToIndex(hangGhe: string): number {
    const total = this.seatMapData()?.soHang ?? 8;
    if (!hangGhe) return 0;
    const idx = hangGhe.trim().toUpperCase().charCodeAt(0) - 65;
    return Math.max(0, Math.min(total - 1, idx));
  }

  private extractYoutubeId(url: string): string | null {
    if (!url) return null;
    const m1 = /[?&]v=([a-zA-Z0-9_-]{11})/.exec(url);
    if (m1) return m1[1];
    const m2 = /youtu\.be\/([a-zA-Z0-9_-]{11})/.exec(url);
    if (m2) return m2[1];
    const m3 = /youtube\.com\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/.exec(url);
    if (m3) return m3[1];
    return null;
  }

  private showToast(message: string): void {
    this.toastMessage.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3000);
  }
}
