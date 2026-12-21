import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  signal,
} from '@angular/core';
import { SuatChieuDetail, SuatChieuSeatItem } from '../../../../core/models/suat-chieu.model';

interface ViewingMetrics {
  transform: string;
  wallShiftX: number;
  screenGlowOpacity: number;
  distanceMeters: string;
  angleDeg: number;
  angleLabel: string;
  fovDeg: number;
  qualityScore: number;
  qualityTier: 'gold' | 'good' | 'fair' | 'edge';
  qualityTitle: string;
  qualityNote: string;
  foregroundRows: number[];
}

const FALLBACK_SCREEN_IMG =
  'https://lh3.googleusercontent.com/aida/ALJJyrAhefLRKCEShDvfpO94ed87oSmxyxvqjOuGV_hdyRbnEPZLW5WdRXDlSPecBwwd-eq36R1-aus0rII9v3-TEJwODpUSElzcmJMpwH0BGUhvYbMYpa_OCzcKBezdNfXg2pScdPDBJcdqMxin3JA0rFRf2V1eWPXOcrUvlRFSq4thpKnQyRs5PXHk0H1VRUOUUTYFSbC4lGJ0IpOly3BW5iX74duixdJcgJ3I9y4Pe_N_8bfLaTeaMRn-KK8';

@Component({
  selector: 'app-seat-view-preview-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './seat-view-preview-modal.html',
  styleUrl: './seat-view-preview-modal.scss',
})
export class SeatViewPreviewModal implements OnChanges {
  @Input({ required: true }) showtime!: SuatChieuDetail;
  @Input() screenImageUrl: string | null = null;
  @Input() soHang = 8;
  @Input() soCot = 12;
  @Input() allSeats: SuatChieuSeatItem[] = [];
  @Input() selectedSeats: SuatChieuSeatItem[] = [];
  @Input() isClosing = false;

  @Output() closeModal = new EventEmitter<void>();

  readonly activeSeat = signal<SuatChieuSeatItem | null>(null);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeModal.emit();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['selectedSeats'] || changes['allSeats']) {
      this.pickDefaultSeat();
    }
  }

  private pickDefaultSeat(): void {
    const current = this.activeSeat();
    if (current && this.allSeats.some((s) => s.gheId === current.gheId)) {
      return;
    }
    if (this.selectedSeats.length > 0) {
      this.activeSeat.set(this.selectedSeats[0]);
      return;
    }
    // Default to center sweet-spot seat in the room
    const activeList = this.allSeats.filter((s) => s.trangThai);
    if (activeList.length === 0) {
      this.activeSeat.set(null);
      return;
    }
    const targetRow = Math.round((this.soHang - 1) * 0.55);
    const targetCol = (this.soCot + 1) / 2;
    const best = [...activeList].sort((a, b) => {
      const distA =
        Math.abs(this.rowToIndex(a.hangGhe) - targetRow) * 1.5 +
        Math.abs(a.cotGhe - targetCol);
      const distB =
        Math.abs(this.rowToIndex(b.hangGhe) - targetRow) * 1.5 +
        Math.abs(b.cotGhe - targetCol);
      return distA - distB;
    })[0];
    this.activeSeat.set(best ?? activeList[0]);
  }

  readonly screenSrc = computed<string>(() => {
    if (this.screenImageUrl?.trim()) return this.screenImageUrl.trim();
    if (this.showtime?.poster?.trim()) return this.showtime.poster.trim();
    return FALLBACK_SCREEN_IMG;
  });

  readonly isPosterScreenFallback = computed<boolean>(
    () => !this.screenImageUrl?.trim() && !!this.showtime?.poster?.trim()
  );

  readonly presetPositions = computed<{ label: string; seat: SuatChieuSeatItem }[]>(() => {
    const active = this.allSeats.filter((s) => s.trangThai);
    if (active.length === 0) return [];

    const findClosest = (rRatio: number, cRatio: number): SuatChieuSeatItem => {
      const targetR = rRatio * Math.max(1, this.soHang - 1);
      const targetC = 1 + cRatio * Math.max(1, this.soCot - 1);
      return [...active].sort((a, b) => {
        const da =
          Math.hypot(this.rowToIndex(a.hangGhe) - targetR, a.cotGhe - targetC);
        const db =
          Math.hypot(this.rowToIndex(b.hangGhe) - targetR, b.cotGhe - targetC);
        return da - db;
      })[0];
    };

    const raw = [
      { label: 'Hàng đầu', seat: findClosest(0.05, 0.5) },
      { label: 'Trung tâm', seat: findClosest(0.55, 0.5) },
      { label: 'Hàng cuối', seat: findClosest(0.95, 0.5) },
      { label: 'Cánh trái', seat: findClosest(0.45, 0.08) },
      { label: 'Cánh phải', seat: findClosest(0.45, 0.92) },
    ];

    const seen = new Set<number>();
    return raw.filter((item) => {
      if (!item.seat || seen.has(item.seat.gheId)) return false;
      seen.add(item.seat.gheId);
      return true;
    });
  });

  readonly metrics = computed<ViewingMetrics>(() => {
    const seat = this.activeSeat();
    const totalRows = Math.max(2, this.soHang);
    const totalCols = Math.max(2, this.soCot);

    const rowIdx = seat ? this.rowToIndex(seat.hangGhe) : Math.round((totalRows - 1) * 0.55);
    const colIdx = seat ? seat.cotGhe : (totalCols + 1) / 2;

    // Normalized position: rowRatio in [0..1] (0=front, 1=back), colOffset in [-1..1] (-1=left, +1=right)
    const rowRatio = Math.max(0, Math.min(1, rowIdx / (totalRows - 1)));
    const colOffset = Math.max(-1, Math.min(1, (colIdx - (totalCols + 1) / 2) / ((totalCols - 1) / 2)));

    // Realistic 3D optical transform of the cinema screen from viewer's seat
    const scale = Number((1.16 - rowRatio * 0.44 - Math.abs(colOffset) * 0.06).toFixed(3));
    const rotateY = Number((-colOffset * 23).toFixed(1));
    const rotateX = Number((11 - rowRatio * 17).toFixed(1));
    const translateX = Number((-colOffset * 12).toFixed(1));
    const translateY = Number((-12 + rowRatio * 16).toFixed(1));

    const transform = `perspective(920px) translate3d(${translateX}%, ${translateY}px, 0) rotateY(${rotateY}deg) rotateX(${rotateX}deg) scale(${scale})`;

    // Distance & angle estimates
    const distance = 4.6 + rowRatio * 11.4; // ~4.6m (front) to ~16.0m (back)
    const angleDeg = Math.round(Math.abs(colOffset) * 28);
    const angleLabel =
      angleDeg <= 4
        ? '0° (Chính diện)'
        : colOffset < 0
          ? `${angleDeg}° lệch trái`
          : `${angleDeg}° lệch phải`;

    // Horizontal FOV (THX ideal is ~36°-45°)
    const fovDeg = Math.round(58 - rowRatio * 26 - Math.abs(colOffset) * 6);

    // Quality score (sweet spot: rowRatio ~ 0.58, colOffset ~ 0)
    const rowPenalty = Math.abs(rowRatio - 0.58) * 58;
    const colPenalty = Math.abs(colOffset) * 42;
    const frontPenalty = rowRatio < 0.2 ? (0.2 - rowRatio) * 65 : 0;
    const qualityScore = Math.max(28, Math.min(99, Math.round(100 - rowPenalty - colPenalty - frontPenalty)));

    let qualityTier: 'gold' | 'good' | 'fair' | 'edge';
    let qualityTitle: string;
    let qualityNote: string;

    if (qualityScore >= 84) {
      qualityTier = 'gold';
      qualityTitle = 'Góc nhìn vàng — Chuẩn rạp';
      qualityNote = 'Tầm nhìn ngang mắt, bao trọn toàn màn hình không cần ngoái cổ, âm thanh vòm cân bằng nhất.';
    } else if (qualityScore >= 66) {
      qualityTier = 'good';
      qualityTitle = 'Góc nhìn tốt & thoải mái';
      qualityNote = 'Khoảng cách hợp lý, góc nhìn rõ nét suốt thời lượng phim.';
    } else if (qualityScore >= 48) {
      qualityTier = 'fair';
      qualityTitle = 'Góc nhìn khá';
      qualityNote =
        rowRatio < 0.28
          ? 'Ngồi khá gần màn hình, hiệu ứng hình ảnh lớn và choáng ngợp hơn.'
          : 'Vị trí hơi lệch bên hoặc xa màn ảnh, vẫn theo dõi trọn vẹn khung hình.';
    } else {
      qualityTier = 'edge';
      qualityTitle = 'Góc nhìn sát / nghiêng nhiều';
      qualityNote = 'Ngồi sát màn hình hoặc lệch góc mạnh; bạn có thể cân nhắc các hàng giữa để xem đỡ mỏi cổ.';
    }

    // Number of foreground seat rows visible in front of the viewer
    const fgCount = rowIdx === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(rowRatio * 4)));
    const foregroundRows = Array.from({ length: fgCount }, (_, i) => i);

    return {
      transform,
      wallShiftX: Number((-colOffset * 16).toFixed(1)),
      screenGlowOpacity: Number((0.46 - rowRatio * 0.14).toFixed(2)),
      distanceMeters: `${distance.toFixed(1)}m`,
      angleDeg,
      angleLabel,
      fovDeg,
      qualityScore,
      qualityTier,
      qualityTitle,
      qualityNote,
      foregroundRows,
    };
  });

  selectPreviewSeat(seat: SuatChieuSeatItem): void {
    this.activeSeat.set(seat);
  }

  getSeatTypeLabel(tenLoaiGhe: string): string {
    const lower = (tenLoaiGhe || '').toLowerCase();
    if (lower.includes('vip')) return 'VIP';
    if (lower.includes('doi') || lower.includes('đôi') || lower.includes('sweet')) return 'Ghế đôi';
    return 'Thường';
  }

  isUserSelected(seat: SuatChieuSeatItem): boolean {
    return this.selectedSeats.some((s) => s.gheId === seat.gheId);
  }

  private rowToIndex(hangGhe: string): number {
    if (!hangGhe) return 0;
    const code = hangGhe.trim().toUpperCase().charCodeAt(0) - 65;
    return Math.max(0, Math.min(this.soHang - 1, code));
  }
}
