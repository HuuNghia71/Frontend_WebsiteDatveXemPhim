import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import {
  SuatChieuDetail,
  SuatChieuSeatItem,
  SuatChieuSeatMap,
} from '../../../core/models/suat-chieu.model';
import { BookingFlowCacheService } from '../../../core/services/booking-flow-cache.service';
import { GiuGheService } from '../../../core/services/giu-ghe.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { SeatRealtimeService } from '../../../core/services/seat-realtime.service';
import { SuatChieuService } from '../../../core/services/suat-chieu.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';

interface AuditoriumRowVM {
  rowLabel: string;
  cells: (SuatChieuSeatItem | null)[];
  isCoupleRow: boolean;
}

const MAX_SELECTABLE_SEATS = 8;

@Component({
  selector: 'app-client-chon-ghe',
  standalone: true,
  imports: [CommonModule, RouterLink, ClientTopbar],
  templateUrl: './client-chon-ghe.html',
  styleUrl: './client-chon-ghe.scss',
})
export class ClientChonGhe implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly suatChieuService = inject(SuatChieuService);
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly bookingCache = inject(BookingFlowCacheService);
  private readonly giuGheService = inject(GiuGheService);
  private readonly seatRealtime = inject(SeatRealtimeService);

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Core data
  readonly seatMapData = signal<SuatChieuSeatMap | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly stageReady = signal(false);

  // Selection state
  readonly selectedSeatIds = signal<number[]>([]);
  readonly summaryPulseKey = signal(0);

  // Payment confirmation preview modal
  readonly showConfirmModal = signal(false);
  readonly isConfirmClosing = signal(false);
  readonly isHoldingSeats = signal(false);
  readonly isAgeConfirmed = signal(false);
  private confirmCloseTimer: ReturnType<typeof setTimeout> | null = null;

  // Floating toast
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Real-time fallback sync timer (only polls if SignalR is temporarily disconnected)
  private fallbackSyncTimer: ReturnType<typeof setInterval> | null = null;
  private isRefreshingSeatMap = false;
  private pendingRefreshAgain = false;

  readonly showtime = computed<SuatChieuDetail | null>(() => this.seatMapData()?.suatChieu ?? null);

  readonly ageLimit = computed<number>(() => {
    const raw = Number(this.showtime()?.gioiHanDoTuoi ?? 0);
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  });

  readonly hasAgeRestriction = computed<boolean>(() => this.ageLimit() > 0);

  readonly ageBadgeLabel = computed<string>(() => {
    const age = this.ageLimit();
    return age > 0 ? `T${age}` : 'P';
  });

  readonly ageSeverity = computed<'t18' | 't16' | 't13'>(() => {
    const age = this.ageLimit();
    if (age >= 18) return 't18';
    if (age >= 16) return 't16';
    return 't13';
  });

  readonly ageWarningNotice = computed<string>(() => {
    const age = this.ageLimit();
    if (age >= 18) {
      return 'Phim chỉ dành cho khán giả từ đủ 18 tuổi trở lên (18+). Vui lòng mang theo giấy tờ tùy thân (CCCD / CMND / Thẻ sinh viên) để đối chiếu tại quầy soát vé. Rạp không hoàn tiền nếu khán giả không đủ độ tuổi quy định.';
    }
    if (age >= 16) {
      return 'Phim dành cho khán giả từ đủ 16 tuổi trở lên (16+). Quý khách vui lòng xuất trình giấy tờ tùy thân khi nhân viên kiểm tra độ tuổi tại quầy soát vé.';
    }
    return `Phim dành cho khán giả từ đủ ${age} tuổi trở lên (${age}+). Khán giả dưới ${age} tuổi không được phép vào rạp theo quy định phân loại phim.`;
  });

  readonly pricing = computed(() => {
    const s = this.showtime();
    if (!s) {
      return { thuong: 95000, vip: 120000, doi: 200000 };
    }
    return {
      thuong: s.giaVeThuong || s.giaVeCoBan,
      vip: s.giaVeVip || s.giaVeCoBan + 25000,
      doi: s.giaVeDoi || s.giaVeCoBan * 2 + 10000,
    };
  });

  // Build authentic auditorium grid rows from SQL Server soHang x soCot
  readonly auditoriumRows = computed<AuditoriumRowVM[]>(() => {
    const data = this.seatMapData();
    if (!data) return [];

    const { soHang, soCot, ghes } = data;
    const lookup = new Map<string, SuatChieuSeatItem>();
    for (const g of ghes) {
      lookup.set(`${g.hangGhe.toUpperCase()}_${g.cotGhe}`, g);
    }

    const rows: AuditoriumRowVM[] = [];
    for (let r = 0; r < soHang; r++) {
      const rowLabel = String.fromCharCode(65 + r);
      const cells: (SuatChieuSeatItem | null)[] = [];
      let coupleCount = 0;
      let activeCount = 0;

      for (let c = 1; c <= soCot; c++) {
        const seat = lookup.get(`${rowLabel}_${c}`) ?? null;
        if (seat && seat.trangThai) {
          cells.push(seat);
          activeCount++;
          if (this.getSeatKind(seat.tenLoaiGhe) === 'couple') {
            coupleCount++;
          }
        } else {
          cells.push(null); // aisle / walking gap
        }
      }

      rows.push({
        rowLabel,
        cells,
        isCoupleRow: activeCount > 0 && coupleCount === activeCount,
      });
    }

    return rows;
  });

  readonly selectedSeats = computed<SuatChieuSeatItem[]>(() => {
    const data = this.seatMapData();
    if (!data) return [];
    const idSet = new Set(this.selectedSeatIds());
    return data.ghes
      .filter((g) => idSet.has(g.gheId))
      .sort((a, b) => a.hangGhe.localeCompare(b.hangGhe) || a.cotGhe - b.cotGhe);
  });

  readonly selectedSeatsSummary = computed<string>(() => {
    const list = this.selectedSeats();
    if (list.length === 0) return 'Chưa chọn ghế';
    return list
      .map((s) => `${s.tenGhe} (${this.getSeatTypeLabel(s.tenLoaiGhe)})`)
      .join(', ');
  });

  readonly totalTicketAmount = computed<number>(() =>
    this.selectedSeats().reduce((sum, s) => sum + s.giaVe, 0)
  );

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showConfirmModal()) {
      this.closeConfirmModal();
    }
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      const id = this.showtime()?.suatChieuId;
      if (id) {
        this.refreshLiveSeatMap(id, true);
      }
    }
  }

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.isLoading.set(true);
          this.errorMessage.set('');
          this.stageReady.set(false);
          this.selectedSeatIds.set([]);

          const suatChieuId = Number(params.get('suatChieuId'));
          if (!suatChieuId || suatChieuId <= 0) {
            return of(null);
          }

          // Primary: new Backend endpoint with real Ve (da-dat) & GiuGhe (tam-giu) statuses
          return this.suatChieuService.getSeatMap(suatChieuId).pipe(
            catchError(() =>
              // Graceful fallback if Backend hasn't been restarted yet
              this.suatChieuService.getById(suatChieuId).pipe(
                catchError(() => of(null)),
                switchMap((detail) => {
                  if (!detail) return of(null);
                  return forkJoin({
                    detail: of(detail),
                    roomMap: this.phongChieuService
                      .getSeatMap(detail.phongChieuId)
                      .pipe(catchError(() => of(null))),
                  }).pipe(
                    map(({ detail: d, roomMap }) => {
                      if (!roomMap) return null;
                      const ghes: SuatChieuSeatItem[] = roomMap.ghes.map((g) => {
                        const kind = this.getSeatKind(g.tenLoaiGhe);
                        const price =
                          kind === 'vip'
                            ? d.giaVeVip || d.giaVeCoBan + 25000
                            : kind === 'couple'
                              ? d.giaVeDoi || d.giaVeCoBan * 2 + 10000
                              : d.giaVeThuong || d.giaVeCoBan;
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
                        suatChieu: d,
                        soHang: roomMap.phongChieu.soHang,
                        soCot: roomMap.phongChieu.soCot,
                        ghes,
                      } as SuatChieuSeatMap;
                    })
                  );
                })
              )
            )
          );
        })
      )
      .subscribe({
        next: (data) => {
          this.isLoading.set(false);
          if (!data) {
            this.errorMessage.set('Không tìm thấy suất chiếu hoặc sơ đồ ghế phòng chiếu.');
            return;
          }

          this.seatMapData.set(data);
          this.bookingCache.setSeatMap(data.suatChieu.suatChieuId, data);
          // Silently preload Three.js 3D view + movie trailer in background so "Xem trước" opens & plays instantly!
          this.bookingCache.prewarm3DView(data.suatChieu.phimId);

          // Restore seats synced back from 3D Preview page (?seats=1,2,3)
          const rawSeats = this.route.snapshot.queryParamMap.get('seats') ?? '';
          if (rawSeats.trim()) {
            const validIds = new Set(
              data.ghes
                .filter((g) => g.trangThai && g.trangThaiDat === 'trong')
                .map((g) => g.gheId)
            );
            const restored = rawSeats
              .split(',')
              .map((v) => Number(v.trim()))
              .filter((id) => validIds.has(id))
              .slice(0, MAX_SELECTABLE_SEATS);
            this.selectedSeatIds.set(restored);
          }

          requestAnimationFrame(() => {
            this.stageReady.set(true);
          });

          // Subscribe to instant SignalR updates for this showtime (zero F5 needed!)
          this.startRealtimeSeatSync(data.suatChieu.suatChieuId);
        },
        error: () => {
          this.isLoading.set(false);
          this.errorMessage.set('Không thể tải sơ đồ ghế từ máy chủ Backend.');
        },
      });
  }

  ngOnDestroy(): void {
    this.stopRealtimeSeatSync();
    if (this.confirmCloseTimer) clearTimeout(this.confirmCloseTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  private startRealtimeSeatSync(suatChieuId: number): void {
    this.stopFallbackTimer();

    void this.seatRealtime.connectToShowtime(suatChieuId, () => {
      this.refreshLiveSeatMap(suatChieuId, true);
    });

    // Safety net: if SignalR is temporarily disconnected, sync silently every 4s
    this.fallbackSyncTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && !this.seatRealtime.isConnected) {
        this.refreshLiveSeatMap(suatChieuId, true);
      }
    }, 4000);
  }

  private stopRealtimeSeatSync(): void {
    this.stopFallbackTimer();
    void this.seatRealtime.disconnect();
  }

  private stopFallbackTimer(): void {
    if (this.fallbackSyncTimer) {
      clearInterval(this.fallbackSyncTimer);
      this.fallbackSyncTimer = null;
    }
  }

  // ==================== 3D SEAT-VIEW SIMULATOR NAVIGATION ("XEM TRƯỚC") ====================

  openPreviewModal(): void {
    const s = this.showtime();
    if (!s) return;
    const seatsParam = this.selectedSeatIds().join(',');
    const firstSelectedId = this.selectedSeatIds()[0];
    const queryParams: Record<string, string | number> = {};
    if (seatsParam) {
      queryParams['seats'] = seatsParam;
    }
    if (firstSelectedId) {
      queryParams['seatId'] = firstSelectedId;
    }
    void this.router.navigate(
      ['/dat-ve', s.phimId, 'chon-ghe', s.suatChieuId, 'xem-truoc'],
      { queryParams }
    );
  }

  // ==================== SEAT INTERACTIONS ====================

  toggleSeat(seat: SuatChieuSeatItem): void {
    if (!seat.trangThai || seat.trangThaiDat !== 'trong') return;

    const current = this.selectedSeatIds();
    if (current.includes(seat.gheId)) {
      this.selectedSeatIds.set(current.filter((id) => id !== seat.gheId));
    } else {
      if (current.length >= MAX_SELECTABLE_SEATS) {
        this.showToast(`Bạn chỉ có thể chọn tối đa ${MAX_SELECTABLE_SEATS} ghế trong một đơn đặt vé.`);
        return;
      }
      this.selectedSeatIds.set([...current, seat.gheId]);
    }
    this.summaryPulseKey.update((k) => k + 1);
  }

  isSelected(gheId: number): boolean {
    return this.selectedSeatIds().includes(gheId);
  }

  clearSelection(): void {
    if (this.selectedSeatIds().length === 0) return;
    this.selectedSeatIds.set([]);
    this.summaryPulseKey.update((k) => k + 1);
    this.showToast('Đã bỏ chọn tất cả ghế.');
  }

  goBackToShowtimes(): void {
    const s = this.showtime();
    if (s) {
      void this.router.navigate(['/dat-ve', s.phimId], {
        queryParams: { suatChieuId: s.suatChieuId },
      });
      return;
    }
    const routePhimId = Number(this.route.snapshot.paramMap.get('phimId'));
    if (routePhimId > 0) {
      void this.router.navigate(['/dat-ve', routePhimId]);
    } else {
      void this.router.navigate(['/phim']);
    }
  }

  // ==================== CONFIRM MODAL ====================

  openConfirmModal(): void {
    if (this.selectedSeats().length === 0) {
      this.showToast('Vui lòng chọn ít nhất 1 ghế trên sơ đồ phòng chiếu trước khi tiếp tục thanh toán.');
      return;
    }
    if (this.confirmCloseTimer) {
      clearTimeout(this.confirmCloseTimer);
      this.confirmCloseTimer = null;
    }
    this.isAgeConfirmed.set(false);
    this.isConfirmClosing.set(false);
    this.showConfirmModal.set(true);
  }

  closeConfirmModal(): void {
    if (!this.showConfirmModal() || this.isConfirmClosing() || this.isHoldingSeats()) return;
    this.isConfirmClosing.set(true);
    if (this.confirmCloseTimer) clearTimeout(this.confirmCloseTimer);
    this.confirmCloseTimer = setTimeout(() => {
      this.showConfirmModal.set(false);
      this.isConfirmClosing.set(false);
      this.confirmCloseTimer = null;
    }, 220);
  }

  proceedToPayment(): void {
    const s = this.showtime();
    const seatIds = this.selectedSeatIds();
    if (!s || seatIds.length === 0) {
      this.closeConfirmModal();
      return;
    }
    if (this.hasAgeRestriction() && !this.isAgeConfirmed()) {
      this.showToast(`Vui lòng tích xác nhận đủ từ ${this.ageLimit()} tuổi trở lên trước khi tiếp tục.`);
      return;
    }
    if (this.isHoldingSeats()) return;

    this.isHoldingSeats.set(true);

    this.giuGheService
      .holdSeats({
        suatChieuId: s.suatChieuId,
        gheIds: seatIds,
      })
      .subscribe({
        next: (res) => {
          this.isHoldingSeats.set(false);
          this.bookingCache.invalidateSeatMap(s.suatChieuId);

          this.showConfirmModal.set(false);
          this.isConfirmClosing.set(false);
          if (this.confirmCloseTimer) {
            clearTimeout(this.confirmCloseTimer);
            this.confirmCloseTimer = null;
          }

          void this.router.navigate(
            ['/dat-ve', s.phimId, 'chon-ghe', s.suatChieuId, 'bap-nuoc'],
            {
              queryParams: {
                seats: res.gheIds.join(','),
                donHangId: res.donHangId,
              },
            }
          );
        },
        error: (err: HttpErrorResponse) => {
          this.isHoldingSeats.set(false);
          this.showConfirmModal.set(false);
          this.isConfirmClosing.set(false);
          if (this.confirmCloseTimer) {
            clearTimeout(this.confirmCloseTimer);
            this.confirmCloseTimer = null;
          }

          const serverMsg =
            typeof err?.error === 'object' && err?.error?.message
              ? String(err.error.message)
              : err.status === 0
                ? 'Không kết nối được máy chủ giữ ghế. Vui lòng kiểm tra Backend.'
                : 'Không thể giữ ghế đã chọn. Vui lòng chọn lại ghế khác.';

          this.showToast(serverMsg, 4600);
          this.refreshLiveSeatMap(s.suatChieuId);
        },
      });
  }

  private refreshLiveSeatMap(suatChieuId: number, notifyIfConflict = false): void {
    if (this.isRefreshingSeatMap) {
      this.pendingRefreshAgain = true;
      return;
    }
    this.isRefreshingSeatMap = true;
    this.bookingCache.invalidateSeatMap(suatChieuId);

    this.suatChieuService
      .getSeatMap(suatChieuId)
      .pipe(catchError(() => of(null)))
      .subscribe((fresh) => {
        this.isRefreshingSeatMap = false;
        if (fresh) {
          this.seatMapData.set(fresh);
          this.bookingCache.setSeatMap(suatChieuId, fresh);

          const freeIds = new Set(
            fresh.ghes
              .filter((g) => g.trangThai && g.trangThaiDat === 'trong')
              .map((g) => g.gheId)
          );
          const currentPicked = this.selectedSeatIds();
          const removedIds = currentPicked.filter((id) => !freeIds.has(id));
          if (removedIds.length > 0) {
            const remaining = currentPicked.filter((id) => freeIds.has(id));
            this.selectedSeatIds.set(remaining);
            this.summaryPulseKey.update((k) => k + 1);

            if (notifyIfConflict) {
              const seatLookup = new Map(fresh.ghes.map((g) => [g.gheId, g.tenGhe]));
              const removedNames = removedIds
                .map((id) => seatLookup.get(id))
                .filter((name): name is string => !!name);
              if (removedNames.length > 0) {
                this.showToast(
                  `Ghế ${removedNames.join(', ')} vừa được khách khác tạm giữ hoặc đặt.`,
                  4200
                );
              }
            }
          }
        }

        if (this.pendingRefreshAgain) {
          this.pendingRefreshAgain = false;
          this.refreshLiveSeatMap(suatChieuId, notifyIfConflict);
        }
      });
  }

  // ==================== HELPERS ====================

  getSeatKind(tenLoaiGhe: string): 'standard' | 'vip' | 'couple' {
    const lower = (tenLoaiGhe || '').toLowerCase();
    if (lower.includes('vip')) return 'vip';
    if (lower.includes('doi') || lower.includes('đôi') || lower.includes('sweet')) return 'couple';
    return 'standard';
  }

  getSeatTypeLabel(tenLoaiGhe: string): string {
    const kind = this.getSeatKind(tenLoaiGhe);
    if (kind === 'vip') return 'VIP';
    if (kind === 'couple') return 'Ghế đôi';
    return 'Thường';
  }

  getSeatTooltip(seat: SuatChieuSeatItem): string {
    if (seat.trangThaiDat === 'da-dat') return `Ghế ${seat.tenGhe} — Đã đặt`;
    if (seat.trangThaiDat === 'tam-giu') return `Ghế ${seat.tenGhe} — Đang tạm giữ`;
    return `Ghế ${seat.tenGhe} (${this.getSeatTypeLabel(seat.tenLoaiGhe)}) • ${this.formatCurrency(seat.giaVe)}đ`;
  }

  inferRoomFormat(tenPhong: string): string {
    const upper = (tenPhong || '').toUpperCase();
    if (upper.includes('IMAX') || upper.includes('LASER')) return 'IMAX LASER';
    if (upper.includes('4DX')) return '4DX EXPERIENCE';
    if (upper.includes('3D')) return '3D DIGITAL';
    return 'CLASSIC CINEMA';
  }

  formatShowtimeSubtitle(s: SuatChieuDetail): string {
    const iso = s.thoiGianBatDau.slice(0, 10);
    const [y, m, d] = iso.split('-').map(Number);
    const dateObj = new Date(y, (m || 1) - 1, d || 1);
    const dowLabels = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dow = dowLabels[dateObj.getDay()] ?? '';
    const dateVN = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    const time = this.formatTimeHHMM(s.thoiGianBatDau);
    return `${dow}, ${dateVN} • ${time} • Aura Cinema Quận 1 (${s.tenPhong})`;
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

  private showToast(message: string, durationMs = 3400): void {
    this.toastMessage.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, durationMs);
  }
}
