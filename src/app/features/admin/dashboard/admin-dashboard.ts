import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  RevenuePeriod,
  ThongKeDoanhThuOverview,
  ThongKePhongSeatMap,
  ThongKeSeatCell,
  ThongKeTimePoint,
} from '../../../core/models/thong-ke-admin.model';
import { ThongKeAdminService } from '../../../core/services/thong-ke-admin.service';

interface ChartBarVM {
  point: ThongKeTimePoint;
  index: number;
  x: number;
  barWidth: number;
  ticketY: number;
  ticketHeight: number;
  productY: number;
  productHeight: number;
  showLabel: boolean;
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
})
export class AdminDashboard implements OnInit {
  private readonly service = inject(ThongKeAdminService);

  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly overview = signal<ThongKeDoanhThuOverview | null>(null);

  readonly selectedPeriod = signal<RevenuePeriod>('30d');
  readonly customFrom = signal('');
  readonly customTo = signal('');

  readonly heroIndex = signal(0);
  readonly selectedRoomIndex = signal(0);
  readonly hoveredBarIndex = signal<number | null>(null);

  readonly periodOptions: { key: RevenuePeriod; label: string }[] = [
    { key: 'today', label: 'Hôm nay' },
    { key: '7d', label: '7 ngày' },
    { key: '30d', label: '30 ngày' },
    { key: 'month', label: 'Tháng này' },
    { key: 'year', label: 'Năm nay' },
    { key: 'all', label: 'Toàn thời gian' },
  ];

  // SVG Chart constants
  readonly chartWidth = 760;
  readonly chartHeight = 250;
  readonly padLeft = 64;
  readonly padRight = 16;
  readonly padTop = 18;
  readonly padBottom = 34;

  readonly kpi = computed(() => this.overview()?.kpi ?? null);
  readonly topPhims = computed(() => this.overview()?.topPhims ?? []);
  readonly rooms = computed(() => this.overview()?.baoCaoPhongChieu ?? []);
  readonly paymentMethods = computed(() => this.overview()?.phuongThucThanhToan ?? []);
  readonly recentOrders = computed(() => this.overview()?.donHangGanDay ?? []);

  readonly currentHero = computed(() => {
    const list = this.topPhims();
    if (list.length === 0) return null;
    const idx = Math.min(this.heroIndex(), list.length - 1);
    return list[idx];
  });

  readonly currentRoom = computed<ThongKePhongSeatMap | null>(() => {
    const list = this.rooms();
    if (list.length === 0) return null;
    const idx = Math.min(this.selectedRoomIndex(), list.length - 1);
    return list[idx];
  });

  readonly chartMaxVal = computed(() => {
    const pts = this.overview()?.bieuDoDoanhThu ?? [];
    const maxRaw = pts.reduce((m, p) => Math.max(m, p.doanhThuVe + p.doanhThuSanPham, p.thucThu), 0);
    if (maxRaw <= 0) return 100000;
    const magnitude = Math.pow(10, Math.floor(Math.log10(maxRaw)));
    return Math.ceil((maxRaw * 1.15) / magnitude) * magnitude;
  });

  readonly yAxisTicks = computed(() => {
    const max = this.chartMaxVal();
    const plotH = this.chartHeight - this.padTop - this.padBottom;
    return [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      value: Math.round(max * ratio),
      label: this.formatShortMoney(max * ratio),
      y: this.padTop + plotH * (1 - ratio),
    }));
  });

  readonly chartBars = computed<ChartBarVM[]>(() => {
    const pts = this.overview()?.bieuDoDoanhThu ?? [];
    if (pts.length === 0) return [];

    const max = this.chartMaxVal();
    const plotW = this.chartWidth - this.padLeft - this.padRight;
    const plotH = this.chartHeight - this.padTop - this.padBottom;
    const slotW = plotW / pts.length;
    const barW = Math.max(6, Math.min(34, slotW * 0.62));
    const labelStep = pts.length <= 10 ? 1 : pts.length <= 20 ? 2 : Math.ceil(pts.length / 8);

    return pts.map((p, index) => {
      const x = this.padLeft + index * slotW + (slotW - barW) / 2;
      const ticketH = Math.max(0, (p.doanhThuVe / max) * plotH);
      const productH = Math.max(0, (p.doanhThuSanPham / max) * plotH);
      const baseBottom = this.padTop + plotH;

      const ticketY = baseBottom - ticketH;
      const productY = ticketY - productH;

      return {
        point: p,
        index,
        x,
        barWidth: barW,
        ticketY,
        ticketHeight: ticketH,
        productY,
        productHeight: productH,
        showLabel: index === 0 || index === pts.length - 1 || index % labelStep === 0,
      };
    });
  });

  readonly activeChartPoint = computed<ThongKeTimePoint | null>(() => {
    const pts = this.overview()?.bieuDoDoanhThu ?? [];
    if (pts.length === 0) return null;
    const idx = this.hoveredBarIndex();
    if (idx !== null && idx >= 0 && idx < pts.length) {
      return pts[idx];
    }
    // Mặc định hiển thị điểm có doanh thu cao nhất trong kỳ
    return pts.reduce((best, cur) => (cur.thucThu > best.thucThu ? cur : best), pts[0]);
  });

  // Donut chart geometry (r = 46 => circumference ≈ 289.03)
  readonly donutCircumference = 2 * Math.PI * 46;

  readonly ticketDonutDashoffset = computed(() => {
    const pct = this.kpi()?.tyTrongVe ?? 0;
    return this.donutCircumference * (1 - Math.min(100, Math.max(0, pct)) / 100);
  });

  ngOnInit(): void {
    const today = new Date();
    const past = new Date();
    past.setDate(today.getDate() - 29);
    this.customFrom.set(this.toInputDate(past));
    this.customTo.set(this.toInputDate(today));
    this.loadData();
  }

  selectPeriod(period: RevenuePeriod): void {
    this.selectedPeriod.set(period);
    this.loadData();
  }

  applyCustomRange(): void {
    if (!this.customFrom() || !this.customTo()) {
      this.errorMessage.set('Vui lòng chọn đầy đủ Từ ngày và Đến ngày.');
      return;
    }
    this.selectedPeriod.set('custom');
    this.loadData();
  }

  loadData(): void {
    this.isLoading.set(true);
    this.errorMessage.set('');
    this.hoveredBarIndex.set(null);

    const period = this.selectedPeriod();
    this.service
      .getDoanhThuOverview(
        period,
        period === 'custom' ? this.customFrom() : null,
        period === 'custom' ? this.customTo() : null
      )
      .subscribe({
        next: (data) => {
          this.overview.set(data);
          this.heroIndex.set(0);
          this.selectedRoomIndex.set(0);
          this.isLoading.set(false);
        },
        error: (err) => {
          this.errorMessage.set(err?.error?.message || 'Không thể tải dữ liệu thống kê doanh thu.');
          this.isLoading.set(false);
        },
      });
  }

  prevHero(): void {
    const len = this.topPhims().length;
    if (len <= 1) return;
    this.heroIndex.update((i) => (i - 1 + len) % len);
  }

  nextHero(): void {
    const len = this.topPhims().length;
    if (len <= 1) return;
    this.heroIndex.update((i) => (i + 1) % len);
  }

  selectRoom(index: number): void {
    this.selectedRoomIndex.set(index);
  }

  nextRoom(): void {
    const len = this.rooms().length;
    if (len <= 1) return;
    this.selectedRoomIndex.update((i) => (i + 1) % len);
  }

  exportCsv(): void {
    const data = this.overview();
    if (!data) return;

    const lines: string[] = [];
    lines.push(`BÁO CÁO THỐNG KÊ DOANH THU AURA CINEMA`);
    lines.push(`Kỳ báo cáo,${this.csvEscape(data.nhanKy)}`);
    lines.push(`Tổng thực thu,${data.kpi.tongThucThu}`);
    lines.push(`Doanh thu vé,${data.kpi.doanhThuVe}`);
    lines.push(`Doanh thu bắp nước & quà tặng,${data.kpi.doanhThuSanPham}`);
    lines.push(`Tổng giảm giá khuyến mãi,${data.kpi.tongGiamGia}`);
    lines.push(`Tổng đơn thành công,${data.kpi.tongDonThanhCong}`);
    lines.push(`Tổng vé đã bán,${data.kpi.tongVeDaBan}`);
    lines.push('');

    lines.push('1. DOANH THU THEO THỜI GIAN');
    lines.push('Thời gian,Doanh thu vé,Doanh thu sản phẩm,Giảm giá,Thực thu,Số đơn,Số vé');
    for (const p of data.bieuDoDoanhThu) {
      lines.push(
        [
          this.csvEscape(p.fullLabel),
          p.doanhThuVe,
          p.doanhThuSanPham,
          p.tienGiam,
          p.thucThu,
          p.soDon,
          p.soVe,
        ].join(',')
      );
    }

    lines.push('');
    lines.push('2. TOP PHIM THEO DOANH THU');
    lines.push('Tên phim,Số vé,Số suất chiếu,Tỷ lệ lấp đầy (%),Doanh thu vé,Doanh thu sản phẩm,Tổng thực thu');
    for (const m of data.topPhims) {
      lines.push(
        [
          this.csvEscape(m.tenPhim),
          m.soVeDaBan,
          m.soSuatChieu,
          m.tyLeLapDay,
          m.doanhThuVe,
          m.doanhThuSanPham,
          m.tongDoanhThu,
        ].join(',')
      );
    }

    lines.push('');
    lines.push('3. PHƯƠNG THỨC THANH TOÁN');
    lines.push('Phương thức,Số giao dịch,Tổng tiền,Tỷ trọng (%)');
    for (const pm of data.phuongThucThanhToan) {
      lines.push([this.csvEscape(pm.tenPhuongThuc), pm.soGiaoDich, pm.tongTien, pm.tyLe].join(','));
    }

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BaoCao_DoanhThu_${data.period}_${this.toInputDate(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  getRoomGridColumns(cols: number): string {
    const safeCols = Math.max(1, cols || 8);
    return `repeat(${safeCols}, minmax(10px, 16px))`;
  }

  getSeatTitle(seat: ThongKeSeatCell): string {
    const label =
      seat.trangThai === 'sold'
        ? 'Đã bán'
        : seat.trangThai === 'holding'
          ? 'Đang giữ'
          : seat.trangThai === 'disabled'
            ? 'Bảo trì'
            : 'Trống';
    return `Ghế ${seat.tenGhe} (${seat.loaiGhe}) — ${label}`;
  }

  formatCurrency(amount: number): string {
    return `${Math.round(amount || 0).toLocaleString('en-US')}đ`;
  }

  formatShortMoney(amount: number): string {
    const v = Math.round(amount || 0);
    if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
    return `${v}`;
  }

  formatTrend(val: number | null | undefined): string {
    if (val === null || val === undefined) return 'Toàn kỳ';
    const sign = val > 0 ? '+' : '';
    return `${sign}${val.toFixed(1)}%`;
  }

  formatDateTime(val: string | null): string {
    if (!val) return 'Chưa có lịch';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return val;
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  resolveImageUrl(path: string | null | undefined): string {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    return path.startsWith('/') ? path : `/${path}`;
  }

  getPaymentColorClass(code: string): string {
    switch (code) {
      case 'momo':
        return 'pm-bar--momo';
      case 'zalopay':
        return 'pm-bar--zalo';
      case 'domestic_card':
        return 'pm-bar--atm';
      case 'international_card':
        return 'pm-bar--intl';
      default:
        return 'pm-bar--other';
    }
  }

  private toInputDate(d: Date): string {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  private csvEscape(value: string): string {
    const s = String(value ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }
}
