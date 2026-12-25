import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { LoaiGhe, PhongChieu } from '../../../core/models/phong-chieu.model';
import { KhuyenMaiPublicService } from '../../../core/services/khuyen-mai-public.service';
import { PhimService } from '../../../core/services/phim.service';
import { PhongChieuService } from '../../../core/services/phong-chieu.service';
import { ClientTopbar } from '../layout/client-topbar/client-topbar';

interface FaqItem {
  id: number;
  question: string;
  answer: string;
}

@Component({
  selector: 'app-client-gioi-thieu',
  standalone: true,
  imports: [CommonModule, RouterLink, ClientTopbar],
  templateUrl: './client-gioi-thieu.html',
  styleUrl: './client-gioi-thieu.scss',
})
export class ClientGioiThieu implements OnInit, OnDestroy {
  private readonly phimService = inject(PhimService);
  private readonly phongChieuService = inject(PhongChieuService);
  private readonly promoService = inject(KhuyenMaiPublicService);

  readonly isLoading = signal(true);
  readonly totalMovies = signal(0);
  readonly rooms = signal<PhongChieu[]>([]);
  readonly seatTypes = signal<LoaiGhe[]>([]);
  readonly activePromosCount = signal(0);

  readonly openFaqId = signal<number | null>(1);
  readonly toastMessage = signal('');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly totalSeats = computed(() =>
    this.rooms().reduce((sum, r) => sum + (r.tongSoGhe || 0), 0)
  );

  readonly totalVipSeats = computed(() =>
    this.rooms().reduce((sum, r) => sum + (r.soGheVip || 0), 0)
  );

  readonly totalCoupleSeats = computed(() =>
    this.rooms().reduce((sum, r) => sum + (r.soGheDoi || 0), 0)
  );

  readonly faqs: FaqItem[] = [
    {
      id: 1,
      question: 'Tính năng mô phỏng 3D góc nhìn ghế hoạt động như thế nào?',
      answer:
        'Ngay tại Bước 2 (Chọn ghế), bạn có thể nhấn nút "Xem trước góc nhìn 3D" để bước vào không gian phòng chiếu 3D chuẩn tỷ lệ thực tế. Hệ thống đặt góc máy đúng vị trí ghế bạn chọn, phát trực tiếp trailer lên màn chiếu để bạn kiểm tra độ xa gần và góc nhìn trước khi thanh toán.',
    },
    {
      id: 2,
      question: 'Thời gian giữ ghế là bao lâu và có sợ bị người khác chọn trùng không?',
      answer:
        'Khi bạn xác nhận ghế và chuyển sang Bước 3 (Bắp nước & Thanh toán), hệ thống sẽ khóa giữ ghế trong 5 phút và đồng bộ sơ đồ ghế theo thời gian thực (SignalR) tới tất cả khách hàng khác. Nếu quá 5 phút chưa thanh toán, ghế sẽ tự động được nhả lại.',
    },
    {
      id: 3,
      question: 'Tôi có thể tự hủy vé sau khi đã thanh toán không?',
      answer:
        'Thành viên đã đăng nhập có thể tự hủy đơn đặt vé trong mục "Tài khoản → Vé của tôi" trước giờ chiếu tối thiểu 60 phút (áp dụng cho các vé chưa được soát/check-in vào rạp). Ghế và tồn kho bắp nước sẽ được hoàn trả tự động ngay lập tức.',
    },
    {
      id: 4,
      question: 'Quy định phân loại độ tuổi phim (P, T13, T16, T18) ra sao?',
      answer:
        'Phim gắn nhãn P dành cho mọi khán giả; T13, T16, T18 yêu cầu khán giả đủ 13, 16 hoặc 18 tuổi trở lên. Vui lòng mang theo CCCD hoặc giấy tờ tùy thân có ảnh để nhân viên đối chiếu tại quầy soát vé khi vào rạp.',
    },
    {
      id: 5,
      question: 'Tôi nhận vé, bắp nước và quà ưu đãi đặt online bằng cách nào?',
      answer:
        'Sau khi thanh toán thành công (qua MoMo, ZaloPay, Thẻ nội địa hoặc Thẻ quốc tế), bạn nhận ngay Vé điện tử kèm mã QR. Chỉ cần xuất trình mã QR tại quầy bắp nước để nhận combo/quà tặng và quét mã trực tiếp tại cửa phòng chiếu mà không cần xếp hàng in vé giấy.',
    },
  ];

  ngOnInit(): void {
    this.loadLiveStats();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  loadLiveStats(): void {
    this.isLoading.set(true);

    forkJoin({
      movies: this.phimService
        .getAll('', 'all', null, 1, 1)
        .pipe(catchError(() => of({ totalAllCount: 0 }))),
      rooms: this.phongChieuService.getAll(undefined, true).pipe(catchError(() => of([] as PhongChieu[]))),
      seatTypes: this.phongChieuService.getLoaiGhes().pipe(catchError(() => of([] as LoaiGhe[]))),
      promos: this.promoService.getPublicPromotions().pipe(catchError(() => of([]))),
    }).subscribe(({ movies, rooms, seatTypes, promos }) => {
      this.totalMovies.set(movies.totalAllCount || 0);
      this.rooms.set(rooms);
      this.seatTypes.set(seatTypes);
      this.activePromosCount.set(promos.length);
      this.isLoading.set(false);
    });
  }

  toggleFaq(id: number): void {
    this.openFaqId.set(this.openFaqId() === id ? null : id);
  }

  copyContact(value: string, label: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value).catch(() => {});
    }
    this.toastMessage.set(`Đã sao chép ${label}: ${value}`);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMessage.set(''), 3000);
  }

  seatPercent(part: number, total: number): number {
    if (!total || total <= 0) return 0;
    return Math.round((part / total) * 100);
  }

  formatCurrency(val: number | null | undefined): string {
    const num = Math.round(Number(val) || 0);
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  getSeatTierDisplay(name: string): { title: string; icon: string; desc: string; accent: 'std' | 'vip' | 'couple' } {
    const lower = (name || '').toLowerCase();
    if (lower.includes('vip')) {
      return {
        title: 'Ghế VIP Trung Tâm',
        icon: 'workspace_premium',
        desc: 'Đặt tại khu vực "điểm ngọt" âm thanh & tầm nhìn thẳng màn chiếu, đệm da êm ái cao cấp.',
        accent: 'vip',
      };
    }
    if (lower.includes('doi') || lower.includes('đôi') || lower.includes('sweet')) {
      return {
        title: 'Ghế Đôi Sweetbox',
        icon: 'favorite',
        desc: 'Không gian riêng tư rộng rãi ở hàng ghế sau cùng, thiết kế vách tựa êm ái dành cho cặp đôi.',
        accent: 'couple',
      };
    }
    return {
      title: 'Ghế Tiêu Chuẩn',
      icon: 'event_seat',
      desc: 'Thiết kế công thái học thoáng khí, khoảng để chân rộng rãi với mức giá tối ưu cho mọi suất chiếu.',
      accent: 'std',
    };
  }
}
