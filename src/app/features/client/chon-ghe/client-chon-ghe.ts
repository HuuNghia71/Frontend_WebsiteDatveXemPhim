import { CommonModule } from '@angular/common';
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
import { PhimService } from '../../../core/services/phim.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { SuatChieuService } from '../../../core/services/suat-chieu.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';
import { SeatViewPreviewModal } from './seat-view-preview-modal/seat-view-preview-modal';

interface AuditoriumRowVM {
  rowLabel: string;
  cells: (SuatChieuSeatItem | null)[];
  isCoupleRow: boolean;
}

const INITIAL_HOLD_SECONDS = 10 * 60; // 10:00 hold countdown
const MAX_SELECTABLE_SEATS = 8;

@Component({
  selector: 'app-client-chon-ghe',
  standalone: true,
  imports: [CommonModule, RouterLink, ClientTopbar, SeatViewPreviewModal],
  templateUrl: './client-chon-ghe.html',
  styleUrl: './client-chon-ghe.scss',
})
export class ClientChonGhe implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly phimService = inject(PhimService);
  private readonly suatChieuService = inject(SuatChieuService);
  private readonly phongChieuService = inject(PhongChieuService);

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Core data
  readonly seatMapData = signal<SuatChieuSeatMap | null>(null);
  readonly movieBackdropUrl = signal<string | null>(null);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly stageReady = signal(false);

  // Selection state
  readonly selectedSeatIds = signal<number[]>([]);
  readonly summaryPulseKey = signal(0);

  // Live hold countdown (10:00)
  readonly holdSecondsLeft = signal(INITIAL_HOLD_SECONDS);
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  // Seat-View 3D Preview Modal ("Xem trước")
  readonly showPreviewModal = signal(false);
  readonly isPreviewClosing = signal(false);
  private previewCloseTimer: ReturnType<typeof setTimeout> | null = null;

  // Payment confirmation preview modal
  readonly showConfirmModal = signal(false);
  readonly isConfirmClosing = signal(false);
  private confirmCloseTimer: ReturnType<typeof setTimeout> | null = null;

  // Floating toast
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly showtime = computed<SuatChieuDetail | null>(() => this.seatMapData()?.suatChieu ?? null);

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

  readonly formattedCountdown = computed<string>(() => {
    const total = Math.max(0, this.holdSecondsLeft());
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  });

  readonly isCountdownUrgent = computed(() => this.holdSecondsLeft() <= 90);

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showPreviewModal()) {
      this.closePreviewModal();
      return;
    }
    if (this.showConfirmModal()) {
      this.closeConfirmModal();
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
          this.movieBackdropUrl.set(data.suatChieu.poster);
          this.phimService
            .getById(data.suatChieu.phimId)
            .pipe(catchError(() => of(null)))
            .subscribe((phim) => {
              if (phim?.anhNen?.trim()) {
                this.movieBackdropUrl.set(phim.anhNen.trim());
              }
            });
          this.startCountdown();

          requestAnimationFrame(() => {
            this.stageReady.set(true);
          });
        },
        error: () => {
          this.isLoading.set(false);
          this.errorMessage.set('Không thể tải sơ đồ ghế từ máy chủ Backend.');
        },
      });
  }

  ngOnDestroy(): void {
    this.stopCountdown();
    if (this.previewCloseTimer) clearTimeout(this.previewCloseTimer);
    if (this.confirmCloseTimer) clearTimeout(this.confirmCloseTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  // ==================== SEAT-VIEW PREVIEW MODAL ("XEM TRƯỚC") ====================

  openPreviewModal(): void {
    if (!this.seatMapData()) return;
    if (this.previewCloseTimer) {
      clearTimeout(this.previewCloseTimer);
      this.previewCloseTimer = null;
    }
    this.isPreviewClosing.set(false);
    this.showPreviewModal.set(true);
  }

  closePreviewModal(): void {
    if (!this.showPreviewModal() || this.isPreviewClosing()) return;
    this.isPreviewClosing.set(true);
    if (this.previewCloseTimer) clearTimeout(this.previewCloseTimer);
    this.previewCloseTimer = setTimeout(() => {
      this.showPreviewModal.set(false);
      this.isPreviewClosing.set(false);
      this.previewCloseTimer = null;
    }, 220);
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
    this.isConfirmClosing.set(false);
    this.showConfirmModal.set(true);
  }

  closeConfirmModal(): void {
    if (!this.showConfirmModal() || this.isConfirmClosing()) return;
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
    const total = this.formatCurrency(this.totalTicketAmount());
    this.closeConfirmModal();
    if (s) {
      this.showToast(
        `Đã xác nhận giữ ${this.selectedSeats().length} ghế (${this.selectedSeats().map((x) => x.tenGhe).join(', ')}) • ${total}đ. Sẵn sàng chuyển sang bước Thanh toán!`
      );
    }
  }

  // ==================== TIMER & HELPERS ====================

  private startCountdown(): void {
    this.stopCountdown();
    this.holdSecondsLeft.set(INITIAL_HOLD_SECONDS);
    this.countdownTimer = setInterval(() => {
      const next = this.holdSecondsLeft() - 1;
      if (next <= 0) {
        this.holdSecondsLeft.set(0);
        this.stopCountdown();
        this.selectedSeatIds.set([]);
        this.showToast('Hết thời gian giữ ghế. Vui lòng chọn lại ghế ngồi của bạn.');
      } else {
        this.holdSecondsLeft.set(next);
      }
    }, 1000);
  }

  private stopCountdown(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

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

  private showToast(message: string): void {
    this.toastMessage.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set('');
    }, 3400);
  }
}
