import { Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ThemeService } from '../../../../../core/services/theme.service';

interface SampleNotification {
  id: number;
  title: string;
  time: string;
  icon: string;
}

@Component({
  selector: 'app-admin-topbar',
  imports: [FormsModule],
  templateUrl: './admin-topbar.html',
  styleUrl: './admin-topbar.scss',
})
export class AdminTopbar {
  @Output() toggleMobileSidebar = new EventEmitter<void>();

  protected readonly themeService = inject(ThemeService);

  protected searchQuery = '';
  protected readonly showNotifications = signal(false);

  protected readonly sampleNotifications: SampleNotification[] = [
    {
      id: 1,
      title: '12 đơn đặt vé mới đang chờ xác nhận thanh toán',
      time: '5 phút trước',
      icon: 'confirmation_number',
    },
    {
      id: 2,
      title: 'Suất chiếu 19:30 - Phòng 01 IMAX đã bán 85% ghế',
      time: '18 phút trước',
      icon: 'event_seat',
    },
    {
      id: 3,
      title: 'Phim "Mai (T18)" đạt 4.820 vé trong tháng 12',
      time: '1 giờ trước',
      icon: 'trending_up',
    },
  ];

  protected toggleNotifications(): void {
    this.showNotifications.update((open) => !open);
  }
}
