import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import QRCode from 'qrcode';
import { InitPaymentResponse } from '../../../../core/models/thanh-toan.model';

export interface GatewayConfirmEvent {
  isSuccess: boolean;
  failureReason?: string;
}

const ATM_BANKS = [
  { code: 'VCB', name: 'Vietcombank', prefix: '970436' },
  { code: 'TCB', name: 'Techcombank', prefix: '970407' },
  { code: 'MB', name: 'MB Bank', prefix: '970422' },
  { code: 'BIDV', name: 'BIDV', prefix: '970418' },
  { code: 'ACB', name: 'ACB', prefix: '970416' },
  { code: 'TPB', name: 'TPBank', prefix: '970423' },
];

@Component({
  selector: 'app-payment-gateway-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './payment-gateway-panel.html',
  styleUrl: './payment-gateway-panel.scss',
})
export class PaymentGatewayPanel implements OnChanges {
  @Input({ required: true }) methodCode: 'momo' | 'zalopay' | 'atm' | 'card' = 'momo';
  @Input({ required: true }) paymentInit!: InitPaymentResponse;
  @Input() movieTitle = '';
  @Input() seatsLabel = '';
  @Input() isSubmitting = false;
  @Input() errorBanner = '';
  @Input() isExpired = false;

  @Output() backToCheckout = new EventEmitter<void>();
  @Output() confirmResult = new EventEmitter<GatewayConfirmEvent>();

  readonly banks = ATM_BANKS;
  readonly qrDataUrl = signal<string>('');

  // Card + OTP state
  readonly cardSubStep = signal<'form' | 'otp'>('form');
  readonly selectedBank = signal<string>('VCB');
  readonly cardNumber = signal<string>('');
  readonly cardHolder = signal<string>('');
  readonly cardExpiry = signal<string>('');
  readonly cardCvv = signal<string>('');
  readonly otpCode = signal<string>('');
  readonly cardError = signal<string>('');

  readonly isQrMode = computed(() => this.methodCode === 'momo' || this.methodCode === 'zalopay');

  readonly detectedCardBrand = computed<'VISA' | 'MASTERCARD' | 'JCB' | 'NAPAS'>(() => {
    if (this.methodCode === 'atm') return 'NAPAS';
    const digits = this.cardNumber().replace(/\D/g, '');
    if (digits.startsWith('5') || digits.startsWith('2')) return 'MASTERCARD';
    if (digits.startsWith('35')) return 'JCB';
    return 'VISA';
  });

  readonly formattedCardPreview = computed(() => {
    const raw = this.cardNumber().replace(/\D/g, '').slice(0, 16);
    if (!raw) {
      return this.methodCode === 'atm' ? '9704 •••• •••• ••••' : '4532 •••• •••• ••••';
    }
    const padded = raw.padEnd(16, '•');
    return padded.replace(/(.{4})/g, '$1 ').trim();
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['paymentInit'] || changes['methodCode']) {
      this.cardSubStep.set('form');
      this.otpCode.set('');
      this.cardError.set('');
      if (this.isQrMode() && this.paymentInit) {
        void this.generatePaymentQr();
      }
    }
  }

  private async generatePaymentQr(): Promise<void> {
    const p = this.paymentInit;
    if (!p) return;
    const provider = this.methodCode === 'momo' ? 'MOMO' : 'ZALOPAY';
    const payload =
      p.qrCodeUrl ||
      `${provider}|AURACINEMA|ORDER:${p.maDonHang}|TX:${p.maGiaoDich}|AMT:${Math.round(p.tongThanhToan)}`;
    try {
      const url = await QRCode.toDataURL(payload, {
        width: 220,
        margin: 2,
        color: {
          dark: this.methodCode === 'momo' ? '#7a0049' : '#003e99',
          light: '#ffffff',
        },
      });
      this.qrDataUrl.set(url);
    } catch {
      this.qrDataUrl.set('');
    }
  }

  selectBank(code: string): void {
    this.selectedBank.set(code);
    this.cardError.set('');
  }

  onCardNumberInput(value: string): void {
    const digits = (value || '').replace(/\D/g, '').slice(0, 16);
    const grouped = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
    this.cardNumber.set(grouped);
    this.cardError.set('');
  }

  onCardExpiryInput(value: string): void {
    const digits = (value || '').replace(/\D/g, '').slice(0, 4);
    const formatted = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
    this.cardExpiry.set(formatted);
    this.cardError.set('');
  }

  fillSampleCard(): void {
    this.cardError.set('');
    if (this.methodCode === 'atm') {
      const bank = this.banks.find((b) => b.code === this.selectedBank()) ?? this.banks[0];
      this.cardNumber.set(`${bank.prefix} 0000 0000 1234`.replace(/(\d{4})(?=\d)/g, '$1 ').trim().slice(0, 19));
      this.cardHolder.set('NGUYEN VAN A');
      this.cardExpiry.set('08/22');
    } else {
      this.cardNumber.set('4532 8810 4429 9012');
      this.cardHolder.set('NGUYEN VAN A');
      this.cardExpiry.set('12/28');
      this.cardCvv.set('789');
    }
  }

  proceedToOtp(): void {
    const digits = this.cardNumber().replace(/\D/g, '');
    const holder = this.cardHolder().trim();
    const expiry = this.cardExpiry().trim();

    if (digits.length < 16) {
      this.cardError.set('Vui lòng nhập đủ 16 chữ số trên thẻ (hoặc bấm "Điền nhanh thẻ mẫu").');
      return;
    }
    if (holder.length < 3) {
      this.cardError.set('Vui lòng nhập tên chủ thẻ in trên mặt thẻ.');
      return;
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
      this.cardError.set(
        this.methodCode === 'atm'
          ? 'Ngày phát hành không hợp lệ (định dạng MM/YY).'
          : 'Ngày hết hạn không hợp lệ (định dạng MM/YY).'
      );
      return;
    }
    if (this.methodCode === 'card' && !/^\d{3,4}$/.test(this.cardCvv().trim())) {
      this.cardError.set('Vui lòng nhập mã bảo mật CVV (3–4 chữ số).');
      return;
    }

    this.cardError.set('');
    this.otpCode.set('123456');
    this.cardSubStep.set('otp');
  }

  submitOtp(): void {
    if (this.isSubmitting || this.isExpired) return;
    const otp = this.otpCode().replace(/\D/g, '');
    if (otp.length !== 6) {
      this.cardError.set('Vui lòng nhập đủ 6 chữ số OTP (mã mẫu: 123456).');
      return;
    }
    if (otp !== '123456') {
      this.cardError.set('Mã OTP không chính xác. Vui lòng nhập mã test 123456.');
      return;
    }
    this.cardError.set('');
    this.confirmResult.emit({ isSuccess: true });
  }

  triggerSuccess(): void {
    if (this.isSubmitting || this.isExpired) return;
    this.confirmResult.emit({ isSuccess: true });
  }

  triggerFailure(): void {
    if (this.isSubmitting || this.isExpired) return;
    const label = this.methodCode === 'momo' ? 'MoMo' : this.methodCode === 'zalopay' ? 'ZaloPay' : 'Ngân hàng';
    this.confirmResult.emit({
      isSuccess: false,
      failureReason: `${label}: Giao dịch bị từ chối hoặc chưa đủ số dư (mô phỏng). Ghế vẫn được giữ để bạn thử lại.`,
    });
  }

  formatCurrency(value: number | null | undefined): string {
    const num = Math.round(Number(value) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
}
