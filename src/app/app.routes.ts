import { Routes } from '@angular/router';
import { adminAuthGuard, guestAdminGuard } from './core/guards/admin-auth.guard';
import { AdminDashboard } from './features/admin/dashboard/admin-dashboard';
import { AdminLayout } from './features/admin/layout/admin-layout';
import { AdminLogin } from './features/admin/login/admin-login';
import { AdminPlaceholder } from './shared/components/admin-placeholder/admin-placeholder';

export const routes: Routes = [
  {
    path: 'admin/login',
    component: AdminLogin,
    canActivate: [guestAdminGuard],
  },
  {
    path: 'admin',
    component: AdminLayout,
    canActivate: [adminAuthGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },

      // Nhóm 1: Thống kê & Báo cáo
      { path: 'dashboard', component: AdminDashboard },
      {
        path: 'thong-ke-phim',
        component: AdminPlaceholder,
        data: { title: 'Thống kê phim', group: 'Thống kê & Báo cáo', icon: 'trending_up' },
      },

      // Nhóm 2: Phim & Phòng chiếu
      {
        path: 'phim',
        component: AdminPlaceholder,
        data: { title: 'Quản lý phim', group: 'Phim & Phòng chiếu', icon: 'theaters' },
      },
      {
        path: 'the-loai',
        component: AdminPlaceholder,
        data: { title: 'Quản lý thể loại', group: 'Phim & Phòng chiếu', icon: 'category' },
      },
      {
        path: 'suat-chieu',
        component: AdminPlaceholder,
        data: { title: 'Quản lý suất chiếu', group: 'Phim & Phòng chiếu', icon: 'schedule' },
      },
      {
        path: 'phong-chieu',
        component: AdminPlaceholder,
        data: { title: 'Quản lý phòng chiếu', group: 'Phim & Phòng chiếu', icon: 'meeting_room' },
      },
      {
        path: 'ghe',
        component: AdminPlaceholder,
        data: { title: 'Quản lý ghế', group: 'Phim & Phòng chiếu', icon: 'event_seat' },
      },
      {
        path: 'gia-ve',
        component: AdminPlaceholder,
        data: { title: 'Quản lý giá vé', group: 'Phim & Phòng chiếu', icon: 'sell' },
      },

      // Nhóm 3: Bán vé & Dịch vụ
      {
        path: 'don-dat-ve',
        component: AdminPlaceholder,
        data: { title: 'Đơn đặt vé', group: 'Bán vé & Dịch vụ', icon: 'confirmation_number' },
      },
      {
        path: 'thanh-toan',
        component: AdminPlaceholder,
        data: { title: 'Thanh toán', group: 'Bán vé & Dịch vụ', icon: 'credit_card' },
      },
      {
        path: 'do-an',
        component: AdminPlaceholder,
        data: { title: 'Đồ ăn, thức uống', group: 'Bán vé & Dịch vụ', icon: 'fastfood' },
      },
      {
        path: 'combo',
        component: AdminPlaceholder,
        data: { title: 'Quản lý combo', group: 'Bán vé & Dịch vụ', icon: 'local_mall' },
      },
      {
        path: 'khuyen-mai',
        component: AdminPlaceholder,
        data: { title: 'Khuyến mãi', group: 'Bán vé & Dịch vụ', icon: 'redeem' },
      },

      // Nhóm 4: Khách hàng & Hệ thống
      {
        path: 'khach-hang',
        component: AdminPlaceholder,
        data: { title: 'Khách hàng', group: 'Khách hàng & Hệ thống', icon: 'group' },
      },
      {
        path: 'danh-gia',
        component: AdminPlaceholder,
        data: { title: 'Đánh giá phim', group: 'Khách hàng & Hệ thống', icon: 'reviews' },
      },
      {
        path: 'tai-khoan',
        component: AdminPlaceholder,
        data: { title: 'Tài khoản quản lý', group: 'Khách hàng & Hệ thống', icon: 'admin_panel_settings' },
      },
    ],
  },
  {
    path: '',
    redirectTo: 'admin/login',
    pathMatch: 'full',
  },
  {
    path: '**',
    redirectTo: 'admin/login',
  },
];
