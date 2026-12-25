import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import QRCode from 'qrcode';
import { catchError, forkJoin, map, of, switchMap, timeout } from 'rxjs';
import { Phim } from '../../../core/models/phim.model';
import { Combo, SanPham } from '../../../core/models/san-pham.model';
import {
  SuatChieuDetail,
  SuatChieuSeatItem,
  SuatChieuSeatMap,
} from '../../../core/models/suat-chieu.model';
import { BookingReceipt, InitPaymentResponse } from '../../../core/models/thanh-toan.model';
import { BookingFlowCacheService } from '../../../core/services/booking-flow-cache.service';
import { GiuGheService } from '../../../core/services/giu-ghe.service';
import {
  KhuyenMaiPublicItem,
  KhuyenMaiPublicService,
  ValidatedPromoResult,
} from '../../../core/services/khuyen-mai-public.service';
import { PhimService } from '../../../core/services/phim.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { SanPhamService } from '../../../core/services/san-pham.service';
import { SuatChieuService } from '../../../core/services/suat-chieu.service';
import { ThanhToanService } from '../../../core/services/thanh-toan.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';
import {
  GatewayConfirmEvent,
  PaymentGatewayPanel,
} from '../thanh-toan/payment-gateway-panel/payment-gateway-panel';

type SnackCategoryFilter = 'all' | 'Combo' | 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai';
type PaymentMethodCode = 'momo' | 'zalopay' | 'atm' | 'card';

interface PaymentMethodOption {
  code: PaymentMethodCode;
  name: string;
  desc: string;
  badgeText?: string;
  icon?: string;
  accent: 'momo' | 'zalopay' | 'atm' | 'card';
}

interface StoredClientUser {
  hoTen?: string;
  soDienThoai?: string;
  email?: string;
}

const PAYMENT_METHODS: PaymentMethodOption[] = [
  {
    code: 'momo',
    name: 'Ví MoMo',
    desc: 'Quét mã QR hoặc mở ứng dụng MoMo',
    badgeText: 'MoMo',
    accent: 'momo',
  },
  {
    code: 'zalopay',
    name: 'ZaloPay',
    desc: 'Thanh toán nhanh qua ví ZaloPay',
    badgeText: 'ZP',
    accent: 'zalopay',
  },
  {
    code: 'atm',
    name: 'Thẻ nội địa',
    desc: 'Thẻ ATM Napas / Internet Banking',
    icon: 'account_balance',
    accent: 'atm',
  },
  {
    code: 'card',
    name: 'Thẻ quốc tế',
    desc: 'Visa, Mastercard, JCB quốc tế',
    icon: 'credit_card',
    accent: 'card',
  },
];

interface CheckoutConcessionItem {
  key: string;
  kind: 'combo' | 'product';
  id: number;
  name: string;
  desc: string;
  category: 'Combo' | 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai';
  categoryLabel: string;
  price: number;
  originalPrice: number | null;
  img: string | null;
  stock: number | null;
  qty: number;
}

interface TicketGroupLine {
  label: string;
  count: number;
  seatNames: string;
  subtotal: number;
}

const DEFAULT_HOLD_SECONDS = 5 * 60;

const FALLBACK_CONCESSIONS: CheckoutConcessionItem[] = [
  {
    key: 'fallback-combo-solo',
    kind: 'combo',
    id: -1,
    name: 'COMBO SOLO AURA',
    desc: '1 Bắp rang bơ lớn + 1 Nước ngọt lớn',
    category: 'Combo',
    categoryLabel: 'Combo ưu đãi',
    price: 99000,
    originalPrice: 114000,
    img: 'https://lh3.googleusercontent.com/aida/ALJJyrDz1akV0LuoDHTCcOEk9kTdvSkK613kvMEqMjykSoDqCy3xX4SfR_UIqw3H2WXLNlrT-fstHq4r2krJAeSl6C5KqcN-ZYB4KvDPdVWRZZOphcKfzQkJxy4YhmBOHQ17pLii3cepUauIcnNGvPuAhu9Jf6QWewk66f2AGkW6_k5YwpGBYLFax0YSfWQUUGYg4eCtiL7VrTqU6LlNYJ8vNznn3HcnuniJXTfC5ZY16LxlSAN99ZmhDclXvA',
    stock: null,
    qty: 0,
  },
  {
    key: 'fallback-combo-couple',
    kind: 'combo',
    id: -2,
    name: 'COMBO ĐÔI SWEETBOX',
    desc: '1 Bắp lớn + 2 Nước ngọt lớn tự chọn',
    category: 'Combo',
    categoryLabel: 'Combo ưu đãi',
    price: 149000,
    originalPrice: 175000,
    img: 'https://lh3.googleusercontent.com/aida/ALJJyrDmOUCi4tKVVJlc8Fne15HAxtqmgt5PqMuRvR1IVNHgc956ItvEFm9-zL5sSE1x66oa0ghQrVDIh6cAWvxAlrSRZd9s3sr7NNT7hojk9-CECDSCjuRcwBVDl5vXkJFqnmABg3YYzq5MRcseRaUWRLkXE1LRXvfpQPxg7PVsWDxHjrqu-paAAQ763RWrsSTp4gGO_WcXin-Ty8QtjQV2KxHjyNV6WfRjeO-abenB6J_p7eCt6XoXhiOrJC5z',
    stock: null,
    qty: 0,
  },
  {
    key: 'fallback-popcorn-caramel',
    kind: 'product',
    id: -3,
    name: 'BẮP RANG CARAMEL (LỚN)',
    desc: 'Bắp giòn rụm phủ caramel thơm lừng',
    category: 'Bap',
    categoryLabel: 'Bắp rang',
    price: 69000,
    originalPrice: null,
    img: 'https://lh3.googleusercontent.com/aida/ALJJyrDQ2Q3GTPMV164HYcCnhP_An_XeAWK1rdFfZIW8q9kkbopEXvQsuiMBc8mB4ocvtjaxGA6KF_5AccqJVATio7l-WRbmRKABo2cvSwjB3TXuZcqTDd-QXx-FinTVxkeqgeIiiHdEPl6ZCfRKbR87Gyx8yldj3eDxVIWIuRfXvosV62yeuQWhMS0LfjdBtWRc9VCENXSfTZsxvnkGEbi11KMhhD4QGe4FJYLzBw-QBd5Hpp4OQ5n-QkBpEj1Jhgis',
    stock: null,
    qty: 0,
  },
  {
    key: 'fallback-popcorn-cheese',
    kind: 'product',
    id: -4,
    name: 'BẮP PHÔ MAI TAN CHẢY',
    desc: 'Phủ phô mai đậm đà, vừa rang nóng hổi',
    category: 'Bap',
    categoryLabel: 'Bắp rang',
    price: 75000,
    originalPrice: null,
    img: 'https://lh3.googleusercontent.com/aida/ALJJyrCReNfnlrVJAmtVbZQvWdZN81LTzmAMp1Dpg065wygbr5YYjFEpI2FftXbbxDzq4hkBOwo2UVGeDA_4W-IFfOTbumHdw3Tzs6Jse87xMtpBWXyJZCWQYcK_56d3UEN5gmJt7-lXBnac1TcDbBSnXWOJYz5dE3RX1TKSe_yuutgRoStOJgTmuXt49z-3ucwxZfLE-R3-rvv8cmzhyzI2HJZnhi2dcQBABFOYPIk5R8oVY2dSluka1Y_H5JFirQ',
    stock: null,
    qty: 0,
  },
  {
    key: 'fallback-cola',
    kind: 'product',
    id: -5,
    name: 'COCA-COLA TƯƠI (LỚN)',
    desc: 'Ly lớn kèm đá viên mát lạnh sảng khoái',
    category: 'Nuoc',
    categoryLabel: 'Nước uống',
    price: 45000,
    originalPrice: null,
    img: 'https://lh3.googleusercontent.com/aida/ALJJyrB_X1gtL0rf-Wrq3yOeGXWntoZn22T8tJNjQUraVNnGlYlUVLH7OUYd__OwkIyXkqXFII16SWxLoDTcTkwJ1qpdvxResxIT5anHU3IDi1bX8a6VdzeuO_NMIi4XlCkmVCqTGpfff3xj5mwcmuMqKT2JdJ7RwlGgeudC6zy5UTc2BwfZBJH27UXpPkg47elB7Hb6a1rQURIXLLm7n0yger6KFbKUmfvxDnP2ZfYALx1RXVz4',
    stock: null,
    qty: 0,
  },
  {
    key: 'fallback-peach-tea',
    kind: 'product',
    id: -6,
    name: 'TRÀ ĐÀO CAM SẢ',
    desc: 'Thanh mát, kèm miếng đào giòn tươi',
    category: 'Nuoc',
    categoryLabel: 'Nước uống',
    price: 55000,
    originalPrice: null,
    img: 'https://lh3.googleusercontent.com/aida/ALJJyrCe22Os0unOo_d29THkgtKwIBukVCjwPlejQZYvfDP0755WiQf9P34gKeItm6dh9B5Zml96nQljDrSH2iaZ0T3ZsksSkyfBZYmtHVquTO0w5JedvmNA3aI9tJvV2_o3pfKDVK-XfUgWPE4wCGLR2TD8gAmPYyguW0FoM_SY9Nap20XGcSq2fHwO_jHKmdeWQYUfa5MSicFObpGcGzl8XF8l4ScwHpA1FjwgQpcPy5Yao-NwQky7wYU',
    stock: null,
    qty: 0,
  },
];

@Component({
  selector: 'app-client-bap-nuoc-thanh-toan',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ClientTopbar, PaymentGatewayPanel],
  templateUrl: './client-bap-nuoc-thanh-toan.html',
  styleUrl: './client-bap-nuoc-thanh-toan.scss',
})
export class ClientBapNuocThanhToan implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly suatChieuService = inject(SuatChieuService);
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly phimService = inject(PhimService);
  private readonly sanPhamService = inject(SanPhamService);
  private readonly bookingCache = inject(BookingFlowCacheService);
  private readonly giuGheService = inject(GiuGheService);
  private readonly thanhToanService = inject(ThanhToanService);
  private readonly promoPublicService = inject(KhuyenMaiPublicService);

  readonly logoUrl =
    'https://lh3.googleusercontent.com/aida/ALJJyrDa1rwcvcDtShZ8-e8Hw-qgG3V8xMWlmMjQVmYcZ3CuqaGe3jqIX_690xvcpvPYd2feuOCqHvCE_OBclL9zrQWw7mv7j6PbdCnVA51x9lFZ3OfJkA_eBJmdkDz4guPS2OPznZHPu5UTUwiqswBgZPyvgYXtcazUb13uMlfGOrUDJ7Lb41PPjupKnmS5qmy-kj8p_vt0KciM8dZii7Gx1qE0a1PCeiwWZc6Xo7Toh55QOTDi24yP2uYCTYQ';
  readonly logoFailed = signal(false);

  // Core data from Backend
  readonly seatMapData = signal<SuatChieuSeatMap | null>(null);
  readonly movie = signal<Phim | null>(null);
  readonly selectedSeatIds = signal<number[]>([]);
  readonly concessions = signal<CheckoutConcessionItem[]>([]);
  readonly isLoading = signal(true);
  readonly errorMessage = signal('');
  readonly pageReady = signal(false);

  // Category filter
  readonly activeCategory = signal<SnackCategoryFilter>('all');
  readonly filterNonce = signal(0);

  // Visual micro-interaction pulses
  readonly totalPulseKey = signal(0);
  readonly bumpedKey = signal<string | null>(null);
  private bumpTimer: ReturnType<typeof setTimeout> | null = null;

  // Seat hold session (real Backend GiuGhe + DonHang)
  readonly activeDonHangId = signal<number | null>(null);
  readonly activeMaDonHang = signal('');
  readonly isReleasingHold = signal(false);
  private hasReleasedHold = false;

  // Seat hold countdown
  readonly holdSecondsLeft = signal(DEFAULT_HOLD_SECONDS);
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  // Checkout & Confirmation modal (3 stages: 'checkout' -> 'gateway' -> 'success')
  readonly paymentMethods = PAYMENT_METHODS;
  readonly showConfirmModal = signal(false);
  readonly isConfirmClosing = signal(false);
  readonly modalStep = signal<'checkout' | 'gateway' | 'success'>('checkout');
  readonly isProcessingPayment = signal(false);
  readonly bookingCode = signal('');
  readonly useMoMoSandbox = signal(true);
  readonly pendingPaymentInit = signal<InitPaymentResponse | null>(null);
  readonly gatewayErrorBanner = signal('');
  readonly completedReceipt = signal<BookingReceipt | null>(null);
  readonly checkInQrUrl = signal('');
  private isRedirectingToGateway = false;

  // Guest / Customer info & Payment method
  readonly isCustomerLoggedIn = signal(false);
  readonly customerName = signal('');
  readonly customerPhone = signal('');
  readonly customerEmail = signal('');
  readonly selectedPaymentMethod = signal<PaymentMethodCode>('momo');
  readonly formErrors = signal<{ name?: string; phone?: string; email?: string }>({});

  private confirmCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private paymentProcessTimer: ReturnType<typeof setTimeout> | null = null;

  readonly selectedPaymentOption = computed<PaymentMethodOption>(
    () =>
      this.paymentMethods.find((m) => m.code === this.selectedPaymentMethod()) ??
      this.paymentMethods[0]
  );

  // Promo code (Mã giảm giá)
  readonly promoInput = signal('');
  readonly appliedPromo = signal<ValidatedPromoResult | null>(null);
  readonly promoError = signal('');
  readonly isCheckingPromo = signal(false);
  readonly availablePromos = signal<KhuyenMaiPublicItem[]>([]);
  readonly showPromoPicker = signal(false);

  // Toast
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showConfirmModal()) {
      this.closeConfirmModal();
    }
  }

  // ==================== COMPUTED SIGNALS ====================

  readonly showtime = computed<SuatChieuDetail | null>(() => this.seatMapData()?.suatChieu ?? null);

  readonly selectedSeats = computed<SuatChieuSeatItem[]>(() => {
    const ids = new Set(this.selectedSeatIds());
    return (this.seatMapData()?.ghes ?? [])
      .filter((g) => g.trangThai && ids.has(g.gheId))
      .sort((a, b) => a.hangGhe.localeCompare(b.hangGhe) || a.cotGhe - b.cotGhe);
  });

  readonly ticketGroups = computed<TicketGroupLine[]>(() => {
    const seats = this.selectedSeats();
    const mapByType = new Map<string, SuatChieuSeatItem[]>();
    for (const s of seats) {
      const label = this.getSeatTypeLabel(s.tenLoaiGhe);
      const list = mapByType.get(label) ?? [];
      list.push(s);
      mapByType.set(label, list);
    }
    const lines: TicketGroupLine[] = [];
    for (const [label, list] of mapByType.entries()) {
      lines.push({
        label,
        count: list.length,
        seatNames: list.map((x) => x.tenGhe).join(', '),
        subtotal: list.reduce((sum, x) => sum + (Number(x.giaVe) || 0), 0),
      });
    }
    return lines;
  });

  readonly selectedSeatsInlineLabel = computed<string>(() => {
    const seats = this.selectedSeats();
    if (seats.length === 0) return 'Chưa chọn ghế';
    const names = seats.map((s) => s.tenGhe).join(', ');
    const uniqueTypes = [...new Set(seats.map((s) => this.getSeatTypeShort(s.tenLoaiGhe)))];
    return `Ghế ${names} (${uniqueTypes.join(' / ')})`;
  });

  readonly ticketSubtotal = computed<number>(() =>
    this.selectedSeats().reduce((sum, s) => sum + (Number(s.giaVe) || 0), 0)
  );

  readonly pickedConcessions = computed<CheckoutConcessionItem[]>(() =>
    this.concessions().filter((c) => c.qty > 0)
  );

  readonly concessionCount = computed<number>(() =>
    this.concessions().reduce((sum, c) => sum + c.qty, 0)
  );

  readonly concessionSubtotal = computed<number>(() =>
    this.concessions().reduce((sum, c) => sum + c.qty * c.price, 0)
  );

  readonly subtotalBeforeDiscount = computed<number>(
    () => this.ticketSubtotal() + this.concessionSubtotal()
  );

  readonly discountAmount = computed<number>(() => {
    const promo = this.appliedPromo();
    if (!promo) return 0;
    const subtotal = this.subtotalBeforeDiscount();
    if (subtotal <= 0 || subtotal < promo.donHangToiThieu) return 0;

    let disc = 0;
    if (promo.loaiGiamGia === 'PERCENT') {
      disc = Math.round((subtotal * Math.min(promo.giaTriGiam, 100)) / 100);
      if (promo.giamToiDa && promo.giamToiDa > 0 && disc > promo.giamToiDa) {
        disc = promo.giamToiDa;
      }
    } else {
      disc = promo.giaTriGiam;
    }
    return Math.min(disc, subtotal);
  });

  readonly promoMinOrderWarning = computed<string>(() => {
    const promo = this.appliedPromo();
    if (!promo) return '';
    const subtotal = this.subtotalBeforeDiscount();
    if (subtotal < promo.donHangToiThieu) {
      const missing = promo.donHangToiThieu - subtotal;
      return `Mã ${promo.maKhuyenMai} cần đơn tối thiểu ${this.formatCurrency(promo.donHangToiThieu)}đ (thêm ${this.formatCurrency(missing)}đ).`;
    }
    return '';
  });

  readonly grandTotal = computed<number>(() =>
    Math.max(0, this.subtotalBeforeDiscount() - this.discountAmount())
  );

  readonly eligibleQuickPromos = computed<KhuyenMaiPublicItem[]>(() =>
    this.availablePromos().filter((p) => p.coTheSaoChep)
  );

  readonly availableCategories = computed<{ code: SnackCategoryFilter; label: string; count: number }[]>(() => {
    const all = this.concessions();
    const tabs: { code: SnackCategoryFilter; label: string; count: number }[] = [
      { code: 'all', label: 'Tất cả', count: all.length },
    ];
    const defs: { code: 'Combo' | 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai'; label: string }[] = [
      { code: 'Combo', label: 'Combo ưu đãi' },
      { code: 'Bap', label: 'Bắp rang' },
      { code: 'Nuoc', label: 'Nước uống' },
      { code: 'Do an', label: 'Đồ ăn nhẹ' },
      { code: 'Qua uu dai', label: 'Quà ưu đãi' },
    ];
    for (const d of defs) {
      const cnt = all.filter((x) => x.category === d.code).length;
      if (cnt > 0) {
        tabs.push({ code: d.code, label: d.label, count: cnt });
      }
    }
    return tabs;
  });

  readonly filteredConcessions = computed<CheckoutConcessionItem[]>(() => {
    const cat = this.activeCategory();
    const list = this.concessions();
    if (cat === 'all') return list;
    return list.filter((x) => x.category === cat);
  });

  readonly formattedCountdown = computed<string>(() => {
    const total = Math.max(0, this.holdSecondsLeft());
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  });

  readonly isCountdownLow = computed<boolean>(() => this.holdSecondsLeft() <= 60);

  readonly backdropUrl = computed<string | null>(() => {
    const m = this.movie();
    const s = this.showtime();
    return m?.anhNen?.trim() || m?.poster?.trim() || s?.poster || null;
  });

  readonly posterUrl = computed<string | null>(() => {
    const m = this.movie();
    const s = this.showtime();
    return m?.poster?.trim() || s?.poster || null;
  });

  // ==================== LIFECYCLE ====================

  ngOnInit(): void {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.isLoading.set(true);
          this.errorMessage.set('');
          this.pageReady.set(false);

          const suatChieuId = Number(params.get('suatChieuId'));
          if (!suatChieuId || suatChieuId <= 0) {
            return of(null);
          }

          const rawSeats = this.route.snapshot.queryParamMap.get('seats') ?? '';
          const parsedIds = rawSeats
            .split(',')
            .map((v) => Number(v.trim()))
            .filter((n) => Number.isFinite(n) && n > 0);
          this.selectedSeatIds.set(parsedIds);

          const rawDonHangId = Number(this.route.snapshot.queryParamMap.get('donHangId'));
          const donHangId = Number.isFinite(rawDonHangId) && rawDonHangId > 0 ? Math.floor(rawDonHangId) : null;
          this.hasReleasedHold = false;
          this.activeDonHangId.set(null);
          this.activeMaDonHang.set('');

          const rawHold = Number(this.route.snapshot.queryParamMap.get('hold'));
          const initialHold =
            Number.isFinite(rawHold) && rawHold >= 30 && rawHold <= DEFAULT_HOLD_SECONDS
              ? Math.floor(rawHold)
              : DEFAULT_HOLD_SECONDS;

          const holdStatus$ = donHangId
            ? this.giuGheService.getHoldStatus(donHangId).pipe(
                timeout(12000),
                catchError(() => of(null))
              )
            : of(null);

          const cachedSeatMap = this.bookingCache.getSeatMap(suatChieuId);
          const seatMap$ = cachedSeatMap
            ? of(cachedSeatMap)
            : this.suatChieuService.getSeatMap(suatChieuId).pipe(
            timeout(15000),
            catchError(() =>
              this.suatChieuService.getById(suatChieuId).pipe(
                timeout(15000),
                catchError(() => of(null)),
                switchMap((detail) => {
                  if (!detail) return of(null);
                  return this.phongChieuService.getSeatMap(detail.phongChieuId).pipe(
                    timeout(15000),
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
            )
          );

          const combos$ = this.sanPhamService.getAllCombos(undefined, true).pipe(
            timeout(12000),
            catchError(() => of([] as Combo[]))
          );

          const products$ = this.sanPhamService.getAllSanPhams(undefined, undefined, true).pipe(
            timeout(12000),
            catchError(() => of([] as SanPham[]))
          );

          return forkJoin({
            seatMap: seatMap$,
            combos: combos$,
            products: products$,
            holdStatus: holdStatus$,
            donHangId: of(donHangId),
            initialHold: of(initialHold),
          }).pipe(
            switchMap((res) => {
              if (!res.seatMap) return of(null);
              const cachedMovie = this.bookingCache.getMovie(res.seatMap.suatChieu.phimId);
              if (cachedMovie) {
                return of({ ...res, movie: cachedMovie });
              }
              return this.phimService.getById(res.seatMap.suatChieu.phimId).pipe(
                timeout(10000),
                catchError(() => of(null)),
                map((movie) => ({ ...res, movie }))
              );
            })
          );
        })
      )
      .subscribe({
        next: (bundle) => {
          this.isLoading.set(false);
          if (!bundle || !bundle.seatMap) {
            this.errorMessage.set('Không tìm thấy thông tin suất chiếu hoặc ghế đã chọn.');
            return;
          }

          const loadedSeatMap = bundle.seatMap;
          this.seatMapData.set(loadedSeatMap);
          this.movie.set(bundle.movie);

          const mapped = this.buildConcessionItems(bundle.combos, bundle.products);
          this.concessions.set(mapped.length > 0 ? mapped : FALLBACK_CONCESSIONS.map((x) => ({ ...x })));

          if (bundle.donHangId) {
            const hs = bundle.holdStatus;
            if (hs && hs.conHieuLuc && hs.soGiayConLai > 0) {
              this.activeDonHangId.set(hs.donHangId);
              this.activeMaDonHang.set(hs.maDonHang);

              // Seats held by this user's own DonHang have trangThaiDat === 'tam-giu' in SQL Server;
              // keep all active seats belonging to this hold.
              const activeSeatIds = new Set(
                loadedSeatMap.ghes.filter((g) => g.trangThai).map((g) => g.gheId)
              );
              const heldSeatIds = hs.gheIds.filter((id) => activeSeatIds.has(id));
              this.selectedSeatIds.set(heldSeatIds);
              this.startCountdown(hs.soGiayConLai);
            } else {
              this.selectedSeatIds.set([]);
              this.holdSecondsLeft.set(0);
              this.hasReleasedHold = true;
              this.showToast('Phiên giữ ghế đã hết hạn (5 phút). Vui lòng quay lại chọn ghế mới.');
            }
          } else {
            // Fallback when navigated directly without a server hold session
            const validIds = new Set(
              loadedSeatMap.ghes
                .filter((g) => g.trangThai && g.trangThaiDat === 'trong')
                .map((g) => g.gheId)
            );
            const filteredPicked = this.selectedSeatIds().filter((id) => validIds.has(id));
            if (filteredPicked.length !== this.selectedSeatIds().length) {
              this.selectedSeatIds.set(filteredPicked);
            }
            this.startCountdown(bundle.initialHold);
          }

          requestAnimationFrame(() => this.pageReady.set(true));
          this.loadQuickPromos();
        },
        error: () => {
          this.isLoading.set(false);
          this.errorMessage.set('Không thể tải dữ liệu bắp nước & thanh toán. Vui lòng thử lại.');
        },
      });
  }

  ngOnDestroy(): void {
    this.stopCountdown();
    this.releaseHoldIfActive();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.confirmCloseTimer) clearTimeout(this.confirmCloseTimer);
    if (this.paymentProcessTimer) clearTimeout(this.paymentProcessTimer);
    if (this.bumpTimer) clearTimeout(this.bumpTimer);
  }

  // ==================== CONCESSIONS MAPPING & ACTIONS ====================

  private buildConcessionItems(combos: Combo[], products: SanPham[]): CheckoutConcessionItem[] {
    const items: CheckoutConcessionItem[] = [];

    for (const c of combos) {
      if (!c.trangThai) continue;
      const autoDesc =
        c.chiTietCombos && c.chiTietCombos.length > 0
          ? c.chiTietCombos.map((ct) => `${ct.soLuong} ${ct.tenSanPham}`).join(' + ')
          : 'Combo bắp nước ưu đãi tiết kiệm tại quầy Aura Cinema.';
      items.push({
        key: `combo-${c.comboId}`,
        kind: 'combo',
        id: c.comboId,
        name: c.tenCombo,
        desc: c.moTa?.trim() || autoDesc,
        category: 'Combo',
        categoryLabel: 'Combo ưu đãi',
        price: Number(c.giaCombo) || 0,
        originalPrice: c.giaGoc > c.giaCombo ? Number(c.giaGoc) : null,
        img: c.hinhAnh?.trim() || null,
        stock: null,
        qty: 0,
      });
    }

    for (const p of products) {
      if (!p.trangThai) continue;
      const normalizedCat = this.normalizeProductCategory(p.loaiSanPham);
      items.push({
        key: `product-${p.sanPhamId}`,
        kind: 'product',
        id: p.sanPhamId,
        name: p.tenSanPham,
        desc: p.moTa?.trim() || this.defaultDescForCategory(normalizedCat),
        category: normalizedCat,
        categoryLabel: this.labelForCategory(normalizedCat),
        price: Number(p.donGia) || 0,
        originalPrice: null,
        img: p.hinhAnh?.trim() || null,
        stock: typeof p.soLuongTon === 'number' && p.soLuongTon > 0 ? p.soLuongTon : null,
        qty: 0,
      });
    }

    return items;
  }

  selectCategory(cat: SnackCategoryFilter): void {
    if (this.activeCategory() === cat) return;
    this.activeCategory.set(cat);
    this.filterNonce.update((n) => n + 1);
  }

  incrementItem(item: CheckoutConcessionItem): void {
    const maxAllowed = item.stock !== null ? Math.min(20, item.stock) : 20;
    if (item.qty >= maxAllowed) {
      this.showToast(`Số lượng tối đa cho "${item.name}" là ${maxAllowed}.`);
      return;
    }

    this.concessions.update((list) =>
      list.map((c) => (c.key === item.key ? { ...c, qty: c.qty + 1 } : c))
    );
    this.triggerItemFeedback(item.key);
  }

  decrementItem(item: CheckoutConcessionItem): void {
    if (item.qty <= 0) return;
    this.concessions.update((list) =>
      list.map((c) => (c.key === item.key ? { ...c, qty: Math.max(0, c.qty - 1) } : c))
    );
    this.triggerItemFeedback(item.key);
  }

  removeItem(item: CheckoutConcessionItem): void {
    if (item.qty <= 0) return;
    this.concessions.update((list) =>
      list.map((c) => (c.key === item.key ? { ...c, qty: 0 } : c))
    );
    this.triggerItemFeedback(item.key);
  }

  clearConcessions(): void {
    if (this.concessionCount() === 0) return;
    this.concessions.update((list) => list.map((c) => (c.qty > 0 ? { ...c, qty: 0 } : c)));
    this.totalPulseKey.update((k) => k + 1);
    this.showToast('Đã bỏ chọn tất cả bắp nước & combo.');
  }

  private triggerItemFeedback(key: string): void {
    this.totalPulseKey.update((k) => k + 1);
    this.bumpedKey.set(key);
    if (this.bumpTimer) clearTimeout(this.bumpTimer);
    this.bumpTimer = setTimeout(() => this.bumpedKey.set(null), 240);
  }

  // ==================== NAVIGATION & BOOKING CONFIRMATION ====================

  private releaseHoldIfActive(onDone?: () => void): void {
    const donHangId = this.activeDonHangId();
    if (
      !donHangId ||
      this.hasReleasedHold ||
      this.isRedirectingToGateway ||
      this.modalStep() === 'success'
    ) {
      onDone?.();
      return;
    }

    this.hasReleasedHold = true;
    const suatChieuId = this.showtime()?.suatChieuId;
    this.bookingCache.invalidateSeatMap(suatChieuId);

    this.giuGheService
      .releaseHold(donHangId)
      .pipe(catchError(() => of(null)))
      .subscribe(() => {
        this.activeDonHangId.set(null);
        onDone?.();
      });
  }

  goBackToSeatSelection(): void {
    if (this.isReleasingHold()) return;
    const s = this.showtime();
    const seatsParam = this.selectedSeatIds().join(',');
    this.isReleasingHold.set(true);

    this.releaseHoldIfActive(() => {
      this.isReleasingHold.set(false);
      if (s) {
        void this.router.navigate(['/dat-ve', s.phimId, 'chon-ghe', s.suatChieuId], {
          queryParams: seatsParam ? { seats: seatsParam } : undefined,
        });
        return;
      }
      void this.router.navigate(['/phim']);
    });
  }

  goBackToShowtimes(): void {
    if (this.isReleasingHold()) return;
    const s = this.showtime();
    this.isReleasingHold.set(true);

    this.releaseHoldIfActive(() => {
      this.isReleasingHold.set(false);
      if (s) {
        void this.router.navigate(['/dat-ve', s.phimId], {
          queryParams: { suatChieuId: s.suatChieuId },
        });
        return;
      }
      void this.router.navigate(['/phim']);
    });
  }

  openConfirmModal(): void {
    if (this.selectedSeats().length === 0) {
      this.showToast('Chưa có ghế nào được chọn. Vui lòng quay lại sơ đồ chọn ghế.');
      return;
    }
    if (this.confirmCloseTimer) {
      clearTimeout(this.confirmCloseTimer);
      this.confirmCloseTimer = null;
    }
    if (this.paymentProcessTimer) {
      clearTimeout(this.paymentProcessTimer);
      this.paymentProcessTimer = null;
    }

    this.prefillStoredCustomerIfAny();
    this.formErrors.set({});
    this.gatewayErrorBanner.set('');
    this.pendingPaymentInit.set(null);
    this.isProcessingPayment.set(false);
    this.modalStep.set('checkout');
    this.isConfirmClosing.set(false);
    this.showConfirmModal.set(true);
  }

  onCustomerFieldChange(field: 'name' | 'phone' | 'email', value: string): void {
    if (field === 'name') this.customerName.set(value);
    if (field === 'phone') this.customerPhone.set(value);
    if (field === 'email') this.customerEmail.set(value);

    const currentErrors = this.formErrors();
    if (currentErrors[field]) {
      const next = { ...currentErrors };
      delete next[field];
      this.formErrors.set(next);
    }
  }

  selectPaymentMethod(code: PaymentMethodCode): void {
    this.selectedPaymentMethod.set(code);
  }

  // ==================== PROMO CODE ACTIONS ====================

  private loadQuickPromos(): void {
    this.promoPublicService
      .getPublicPromotions()
      .pipe(catchError(() => of([] as KhuyenMaiPublicItem[])))
      .subscribe((list) => this.availablePromos.set(list));
  }

  onPromoInputChange(raw: string): void {
    this.promoInput.set((raw || '').toUpperCase().replace(/\s+/g, ''));
    if (this.promoError()) this.promoError.set('');
  }

  togglePromoPicker(): void {
    this.showPromoPicker.update((open) => !open);
  }

  applyPromoCode(codeOverride?: string): void {
    if (this.isCheckingPromo()) return;
    const code = (codeOverride ?? this.promoInput()).trim().toUpperCase();
    if (!code) {
      this.promoError.set('Vui lòng nhập mã giảm giá.');
      return;
    }

    const subtotal = this.subtotalBeforeDiscount();
    if (subtotal <= 0) {
      this.promoError.set('Chưa có ghế nào được chọn để áp dụng mã.');
      return;
    }

    this.promoInput.set(code);
    this.promoError.set('');
    this.isCheckingPromo.set(true);

    this.promoPublicService.validatePromo(code, subtotal).subscribe({
      next: (res) => {
        this.isCheckingPromo.set(false);
        this.appliedPromo.set(res);
        this.showPromoPicker.set(false);
        this.totalPulseKey.update((k) => k + 1);
        this.showToast(`Áp dụng mã ${res.maKhuyenMai} thành công — giảm ${this.formatCurrency(res.tienGiam)}đ!`);
      },
      error: (err: HttpErrorResponse) => {
        this.isCheckingPromo.set(false);
        const msg =
          typeof err?.error === 'object' && err?.error?.message
            ? String(err.error.message)
            : 'Mã giảm giá không hợp lệ hoặc chưa đủ điều kiện áp dụng.';
        this.promoError.set(msg);
      },
    });
  }

  removeAppliedPromo(): void {
    const old = this.appliedPromo();
    this.appliedPromo.set(null);
    this.promoInput.set('');
    this.promoError.set('');
    this.totalPulseKey.update((k) => k + 1);
    if (old) {
      this.showToast(`Đã gỡ mã giảm giá ${old.maKhuyenMai}.`);
    }
  }

  formatQuickPromoTag(p: KhuyenMaiPublicItem): string {
    return p.loaiGiamGia === 'PERCENT'
      ? `-${Math.round(p.giaTriGiam)}%`
      : `-${this.formatCurrency(p.giaTriGiam)}đ`;
  }

  submitCheckoutPayment(): void {
    if (this.isProcessingPayment()) return;

    const donHangId = this.activeDonHangId();
    if (!donHangId) {
      this.showToast('Không tìm thấy phiên giữ ghế hợp lệ. Vui lòng quay lại chọn ghế.');
      return;
    }

    const name = this.customerName().trim();
    const rawPhone = this.customerPhone().replace(/[\s.-]/g, '');
    const email = this.customerEmail().trim();

    if (!this.isCustomerLoggedIn()) {
      const errs: { name?: string; phone?: string; email?: string } = {};

      if (name.length < 2) {
        errs.name = 'Vui lòng nhập họ và tên người nhận vé.';
      }
      if (!/^(0|\+84)[35789]\d{8}$/.test(rawPhone)) {
        errs.phone = 'Số điện thoại không hợp lệ (VD: 0901234567).';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        errs.email = 'Vui lòng nhập địa chỉ email hợp lệ để nhận mã vé.';
      }

      if (Object.keys(errs).length > 0) {
        this.formErrors.set(errs);
        return;
      }
    }

    this.formErrors.set({});
    this.gatewayErrorBanner.set('');
    this.isProcessingPayment.set(true);

    const realConcessions = this.pickedConcessions()
      .filter((c) => c.id > 0)
      .map((c) => ({
        kind: c.kind,
        id: c.id,
        soLuong: c.qty,
      }));

    const appliedCode =
      this.discountAmount() > 0 ? this.appliedPromo()?.maKhuyenMai ?? null : null;

    this.thanhToanService
      .initPayment({
        donHangId,
        hoTenNguoiNhan: name || 'Khách hàng Aura Cinema',
        soDienThoaiNguoiNhan: rawPhone || '0900000000',
        emailNguoiNhan: email || 'guest@auracinema.local',
        phuongThuc: this.selectedPaymentMethod(),
        useMoMoSandbox: this.selectedPaymentMethod() === 'momo' && this.useMoMoSandbox(),
        maKhuyenMai: appliedCode,
        concessions: realConcessions,
      })
      .subscribe({
        next: (res) => {
          this.isProcessingPayment.set(false);
          this.pendingPaymentInit.set(res);

          if (res.mode === 'momo_redirect' && res.payUrl) {
            this.isRedirectingToGateway = true;
            this.showToast('Đang chuyển sang cổng thanh toán MoMo Sandbox...');
            window.location.href = res.payUrl;
            return;
          }

          if (res.warningMessage) {
            this.showToast(res.warningMessage);
          }
          this.modalStep.set('gateway');
        },
        error: (err: HttpErrorResponse) => {
          this.isProcessingPayment.set(false);
          const msg =
            typeof err?.error === 'object' && err?.error?.message
              ? String(err.error.message)
              : 'Không thể khởi tạo giao dịch thanh toán. Vui lòng thử lại.';
          this.showToast(msg);
        },
      });
  }

  onGatewayConfirm(ev: GatewayConfirmEvent): void {
    const pInit = this.pendingPaymentInit();
    if (!pInit || this.isProcessingPayment()) return;

    this.gatewayErrorBanner.set('');
    this.isProcessingPayment.set(true);

    this.thanhToanService
      .confirmMockPayment({
        donHangId: pInit.donHangId,
        maGiaoDich: pInit.maGiaoDich,
        phuongThuc: this.selectedPaymentMethod(),
        isSuccess: ev.isSuccess,
        failureReason: ev.failureReason ?? null,
      })
      .subscribe({
        next: (receipt) => {
          this.isProcessingPayment.set(false);
          this.completedReceipt.set(receipt);
          this.bookingCode.set(`#${receipt.maDonHang}`);
          this.bookingCache.invalidateSeatMap(receipt.suatChieuId);
          this.stopCountdown();
          this.modalStep.set('success');
          void this.generateCheckInQr(receipt);
        },
        error: (err: HttpErrorResponse) => {
          this.isProcessingPayment.set(false);
          const msg =
            typeof err?.error === 'object' && err?.error?.message
              ? String(err.error.message)
              : 'Giao dịch không thành công. Ghế vẫn được giữ, bạn có thể thử lại.';
          this.gatewayErrorBanner.set(msg);
        },
      });
  }

  private async generateCheckInQr(receipt: BookingReceipt): Promise<void> {
    const qrText = receipt.ves[0]?.maQr || `AURA|${receipt.maDonHang}`;
    try {
      const url = await QRCode.toDataURL(qrText, {
        width: 170,
        margin: 2,
        color: { dark: '#0b0f10', light: '#ffffff' },
      });
      this.checkInQrUrl.set(url);
    } catch {
      this.checkInQrUrl.set('');
    }
  }

  copyBookingCode(): void {
    const code = this.completedReceipt()?.maDonHang || this.bookingCode().replace(/^#/, '');
    if (!code) return;
    void navigator.clipboard?.writeText(code);
    this.showToast(`Đã sao chép mã đơn ${code}`);
  }

  printTicket(): void {
    window.print();
  }

  private prefillStoredCustomerIfAny(): void {
    try {
      const raw = localStorage.getItem('client_user');
      if (!raw) {
        this.isCustomerLoggedIn.set(false);
        return;
      }
      const user = JSON.parse(raw) as StoredClientUser;
      if (user && (user.hoTen || user.email)) {
        this.isCustomerLoggedIn.set(true);
        if (user.hoTen) this.customerName.set(user.hoTen);
        if (user.soDienThoai) this.customerPhone.set(user.soDienThoai);
        if (user.email) this.customerEmail.set(user.email);
      } else {
        this.isCustomerLoggedIn.set(false);
      }
    } catch {
      this.isCustomerLoggedIn.set(false);
    }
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

  finishBookingAndGoHome(): void {
    this.closeConfirmModal();
    setTimeout(() => {
      void this.router.navigate(['/']);
    }, 230);
  }

  // ==================== COUNTDOWN & FORMATTERS ====================

  private startCountdown(seconds: number): void {
    this.stopCountdown();
    this.holdSecondsLeft.set(seconds);
    this.countdownTimer = setInterval(() => {
      const next = this.holdSecondsLeft() - 1;
      if (next <= 0) {
        this.holdSecondsLeft.set(0);
        this.stopCountdown();
        if (this.showConfirmModal() && this.modalStep() === 'checkout') {
          this.closeConfirmModal();
        }
        this.releaseHoldIfActive();
        this.selectedSeatIds.set([]);
        this.showToast('Hết thời gian giữ ghế (5 phút). Ghế đã được nhả tự động — vui lòng chọn lại ghế.');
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

  private normalizeProductCategory(raw: string): 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai' {
    const lower = (raw || '').toLowerCase();
    if (lower.includes('bap') || lower.includes('bắp')) return 'Bap';
    if (lower.includes('nuoc') || lower.includes('nước')) return 'Nuoc';
    if (lower.includes('qua') || lower.includes('quà')) return 'Qua uu dai';
    return 'Do an';
  }

  private labelForCategory(cat: 'Combo' | 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai'): string {
    if (cat === 'Combo') return 'Combo ưu đãi';
    if (cat === 'Bap') return 'Bắp rang';
    if (cat === 'Nuoc') return 'Nước uống';
    if (cat === 'Qua uu dai') return 'Quà ưu đãi';
    return 'Đồ ăn nhẹ';
  }

  private defaultDescForCategory(cat: 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai'): string {
    if (cat === 'Bap') return 'Bắp rang nóng giòn thơm lừng, chuẩn bị tươi mới tại quầy.';
    if (cat === 'Nuoc') return 'Thức uống mát lạnh sảng khoái kèm đá viên.';
    if (cat === 'Qua uu dai') return 'Quà tặng & phụ kiện phiên bản giới hạn kèm phim tại rạp.';
    return 'Món ăn nhẹ hấp dẫn, phục vụ nóng hổi trước giờ chiếu.';
  }

  getCategoryIcon(cat: 'Combo' | 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai'): string {
    if (cat === 'Combo') return 'fastfood';
    if (cat === 'Bap') return 'bakery_dining';
    if (cat === 'Nuoc') return 'local_drink';
    if (cat === 'Qua uu dai') return 'redeem';
    return 'lunch_dining';
  }

  getSeatKind(tenLoaiGhe: string): 'standard' | 'vip' | 'couple' {
    const lower = (tenLoaiGhe || '').toLowerCase();
    if (lower.includes('vip')) return 'vip';
    if (lower.includes('doi') || lower.includes('đôi') || lower.includes('sweet')) return 'couple';
    return 'standard';
  }

  getSeatTypeLabel(tenLoaiGhe: string): string {
    const kind = this.getSeatKind(tenLoaiGhe);
    if (kind === 'vip') return 'Ghế VIP';
    if (kind === 'couple') return 'Ghế Đôi';
    return 'Ghế Thường';
  }

  getSeatTypeShort(tenLoaiGhe: string): string {
    const kind = this.getSeatKind(tenLoaiGhe);
    if (kind === 'vip') return 'VIP';
    if (kind === 'couple') return 'Đôi';
    return 'Thường';
  }

  inferRoomFormat(tenPhong: string): string {
    const upper = (tenPhong || '').toUpperCase();
    if (upper.includes('IMAX') || upper.includes('LASER')) return 'IMAX Laser';
    if (upper.includes('4DX')) return '4DX Experience';
    if (upper.includes('3D')) return '3D Digital';
    return 'Classic Cinema';
  }

  formatDateFullVN(dateTimeStr: string): string {
    if (!dateTimeStr) return '';
    const iso = dateTimeStr.slice(0, 10);
    const [y, m, d] = iso.split('-').map(Number);
    const dateObj = new Date(y, (m || 1) - 1, d || 1);
    const dowLabels = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dow = dowLabels[dateObj.getDay()] ?? '';
    return `${dow}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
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
    }, 3200);
  }
}
