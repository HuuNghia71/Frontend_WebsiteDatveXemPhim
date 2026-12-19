import { Component, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-admin-dashboard',
  imports: [],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
})
export class AdminDashboard {
  private readonly authService = inject(AuthService);

  protected readonly admin = this.authService.currentAdmin;
  protected readonly verifyMessage = signal('');

  protected verifyToken(): void {
    this.verifyMessage.set('Đang xác thực JWT với Backend...');
    this.authService.getAdminProfile().subscribe({
      next: (profile) => {
        this.verifyMessage.set(
          `JWT hợp lệ! Tài khoản: ${profile.tenDangNhap} | Quyền: ${profile.vaiTro}`
        );
      },
      error: (err) => {
        this.verifyMessage.set(
          `Xác thực thất bại (${err.status}): ${err.error?.message || 'Token hết hạn hoặc không hợp lệ.'}`
        );
      },
    });
  }

  protected logout(): void {
    this.authService.logout();
  }
}
