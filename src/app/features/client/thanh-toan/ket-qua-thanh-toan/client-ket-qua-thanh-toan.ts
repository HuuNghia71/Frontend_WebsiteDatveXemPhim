import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import QRCode from 'qrcode';
import { BookingReceipt, MoMoCallbackRequest } from '../../../../core/models/thanh-toan.model';
import { BookingFlowCacheService } from '../../../../core/services/booking-flow-cache.service';
import { ThanhToanService } from '../../../../core/services/thanh-toan.service';
import { ClientTopbar } from '../../layout/client-topbar/client-topbar';

@Component({
  selector: 'app-client-ket-qua-thanh-toan',
  standalone: true,
  imports: [CommonModule, RouterLink, ClientTopbar],
  templateUrl: './client-ket-qua-thanh-toan.html',
  styleUrl: './client-ket-qua-thanh-toan.scss',
})
export class ClientKetQuaThanhToan implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly thanhToanService = inject(ThanhToanService);
  private readonly bookingCache = inject(BookingFlowCacheService);

  readonly isLoading = signal(true);
  readonly isSuccess = signal(false);
  readonly statusMessage = signal('');
  readonly receipt = signal<BookingReceipt | null>(null);
  readonly checkInQrUrl = signal<string>('');
  readonly copiedToast = signal('');

  readonly retryDonHangId = signal<number | null>(null);
  readonly retrySuatChieuId = signal<number | null>(null);
  readonly retryPhimId = signal<number | null>(null);

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    const q = this.route.snapshot.queryParamMap;
    const signature = q.get('signature');
    const orderId = q.get('orderId');
    const maDonHang = q.get('maDonHang');

    // Case 1: Redirected back from MoMo Sandbox v2
    if (signature && orderId) {
      const payload: MoMoCallbackRequest = {
        partnerCode: q.get('partnerCode') ?? '',
        orderId: orderId,
        requestId: q.get('requestId') ?? '',
        amount: Number(q.get('amount') ?? 0),
        orderInfo: q.get('orderInfo') ?? '',
        orderType: q.get('orderType') ?? '',
        transId: Number(q.get('transId') ?? 0),
        resultCode: Number(q.get('resultCode') ?? -1),
        message: q.get('message') ?? '',
        payType: q.get('payType') ?? '',
        responseTime: Number(q.get('responseTime') ?? 0),
        extraData: q.get('extraData') ?? '',
        signature: signature,
      };

      this.thanhToanService.verifyMoMoCallback(payload).subscribe({
        next: (res) => {
          this.isLoading.set(false);
          this.isSuccess.set(res.isSuccess);
          this.statusMessage.set(res.message);
          this.retryDonHangId.set(res.donHangId ?? null);
          this.retrySuatChieuId.set(res.suatChieuId ?? null);
          this.retryPhimId.set(res.phimId ?? null);

          if (res.isSuccess && res.receipt) {
            this.bookingCache.invalidateSeatMap(res.receipt.suatChieuId);
            this.receipt.set(res.receipt);
            void this.generateCheckInQr(res.receipt);
          }
        },
        error: () => {
          this.isLoading.set(false);
          this.isSuccess.set(false);
          this.statusMessage.set('Không thể xác thực kết quả thanh toán với máy chủ Backend.');
        },
      });
      return;
    }

    // Case 2: Direct E-Ticket lookup by ?maDonHang=...
    if (maDonHang) {
      this.thanhToanService.getReceiptByCode(maDonHang).subscribe({
        next: (rec) => {
          this.isLoading.set(false);
          this.isSuccess.set(true);
          this.statusMessage.set('Vé điện tử Aura Cinema hợp lệ.');
          this.receipt.set(rec);
          void this.generateCheckInQr(rec);
        },
        error: () => {
          this.isLoading.set(false);
          this.isSuccess.set(false);
          this.statusMessage.set('Không tìm thấy đơn đặt vé với mã này.');
        },
      });
      return;
    }

    this.isLoading.set(false);
    this.isSuccess.set(false);
    this.statusMessage.set('Không có thông tin giao dịch để xác thực.');
  }

  private async generateCheckInQr(rec: BookingReceipt): Promise<void> {
    const content = rec.ves[0]?.maQr || `AURA|${rec.maDonHang}`;
    try {
      const url = await QRCode.toDataURL(content, {
        width: 210,
        margin: 2,
        color: { dark: '#0b0f10', light: '#ffffff' },
      });
      this.checkInQrUrl.set(url);
    } catch {
      this.checkInQrUrl.set('');
    }
  }

  retryPayment(): void {
    const donHangId = this.retryDonHangId();
    const suatChieuId = this.retrySuatChieuId();
    const phimId = this.retryPhimId();

    if (donHangId && suatChieuId && phimId) {
      void this.router.navigate(
        ['/dat-ve', phimId, 'chon-ghe', suatChieuId, 'bap-nuoc'],
        { queryParams: { donHangId } }
      );
      return;
    }
    void this.router.navigate(['/phim']);
  }

  copyOrderCode(): void {
    const code = this.receipt()?.maDonHang;
    if (!code) return;
    void navigator.clipboard?.writeText(code);
    this.copiedToast.set(`Đã sao chép mã đơn ${code}`);
    setTimeout(() => this.copiedToast.set(''), 2600);
  }

  printTicket(): void {
    window.print();
  }

  formatCurrency(value: number | null | undefined): string {
    const num = Math.round(Number(value) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  formatDateTimeVN(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    return `${hh}:${mm} • ${dd}/${mo}/${d.getFullYear()}`;
  }
}
