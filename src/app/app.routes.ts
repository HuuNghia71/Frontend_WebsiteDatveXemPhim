import { Routes } from '@angular/router';
import { adminAuthGuard } from './core/guards/admin-auth.guard';
import { clientAuthGuard } from './core/guards/client-auth.guard';
import { AdminLayout } from './features/admin/layout/admin-layout';
import { ClientChonGhe } from './features/client/chon-ghe/client-chon-ghe';
import { ClientDatVe } from './features/client/dat-ve/client-dat-ve';
import { ClientHome } from './features/client/home/client-home';
import { ClientPhim } from './features/client/phim/client-phim';
import { AdminPlaceholder } from './shared/components/admin-placeholder/admin-placeholder';

export const routes: Routes = [
  {
    path: 'admin/login',
    redirectTo: 'dang-nhap',
    pathMatch: 'full',
  },
  {
    path: 'admin',
    component: AdminLayout,
    canActivate: [adminAuthGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },

      // Nhóm 1: Thống kê & Báo cáo
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/admin/dashboard/admin-dashboard').then(
            (m) => m.AdminDashboard
          ),
      },
      {
        path: 'thong-ke-phim',
        component: AdminPlaceholder,
        data: { title: 'Thống kê phim', group: 'Thống kê & Báo cáo', icon: 'trending_up' },
      },

      // Nhóm 2: Phim & Phòng chiếu
      {
        path: 'phim',
        loadComponent: () =>
          import('./features/admin/phim/admin-phim').then((m) => m.AdminPhim),
      },
      {
        path: 'the-loai',
        loadComponent: () =>
          import('./features/admin/the-loai/admin-the-loai').then(
            (m) => m.AdminTheLoai
          ),
      },
      {
        path: 'suat-chieu',
        loadComponent: () =>
          import('./features/admin/suat-chieu/admin-suat-chieu').then(
            (m) => m.AdminSuatChieu
          ),
      },
      {
        path: 'phong-chieu',
        loadComponent: () =>
          import('./features/admin/phong-chieu/admin-phong-chieu').then(
            (m) => m.AdminPhongChieu
          ),
      },

      // Nhóm 3: Bán vé & Dịch vụ
      {
        path: 'don-dat-ve',
        loadComponent: () =>
          import('./features/admin/don-dat-ve/admin-don-dat-ve').then(
            (m) => m.AdminDonDatVe
          ),
      },
      {
        path: 'thanh-toan',
        loadComponent: () =>
          import('./features/admin/thanh-toan/admin-thanh-toan').then(
            (m) => m.AdminThanhToan
          ),
      },
      {
        path: 'do-an',
        loadComponent: () =>
          import('./features/admin/do-an/admin-do-an').then((m) => m.AdminDoAn),
        data: { defaultCategory: 'all' },
      },
      {
        path: 'combo',
        redirectTo: 'do-an',
        pathMatch: 'full',
      },
      {
        path: 'khuyen-mai',
        loadComponent: () =>
          import('./features/admin/khuyen-mai/admin-khuyen-mai').then(
            (m) => m.AdminKhuyenMai
          ),
      },

      // Nhóm 4: Khách hàng & Hệ thống
      {
        path: 'khach-hang',
        loadComponent: () =>
          import('./features/admin/khach-hang/admin-khach-hang').then(
            (m) => m.AdminKhachHang
          ),
      },
      {
        path: 'danh-gia',
        loadComponent: () =>
          import('./features/admin/danh-gia/admin-danh-gia').then(
            (m) => m.AdminDanhGia
          ),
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
    component: ClientHome,
    pathMatch: 'full',
  },
  {
    path: 'phim',
    component: ClientPhim,
  },
  {
    path: 'khuyen-mai',
    loadComponent: () =>
      import('./features/client/khuyen-mai/client-khuyen-mai').then(
        (m) => m.ClientKhuyenMai
      ),
  },
  {
    path: 'tin-tuc',
    loadComponent: () =>
      import('./features/client/tin-tuc/client-tin-tuc').then(
        (m) => m.ClientTinTuc
      ),
  },
  {
    path: 'gioi-thieu',
    loadComponent: () =>
      import('./features/client/gioi-thieu/client-gioi-thieu').then(
        (m) => m.ClientGioiThieu
      ),
  },
  {
    path: 'dat-ve',
    component: ClientDatVe,
  },
  {
    path: 'dat-ve/:phimId',
    component: ClientDatVe,
  },
  {
    path: 'dat-ve/:phimId/chon-ghe/:suatChieuId',
    component: ClientChonGhe,
  },
  {
    path: 'dat-ve/:phimId/chon-ghe/:suatChieuId/xem-truoc',
    loadComponent: () =>
      import('./features/client/xem-truoc-ghe/client-xem-truoc-ghe').then(
        (m) => m.ClientXemTruocGhe
      ),
  },
  {
    path: 'dat-ve/:phimId/chon-ghe/:suatChieuId/bap-nuoc',
    loadComponent: () =>
      import('./features/client/bap-nuoc-thanh-toan/client-bap-nuoc-thanh-toan').then(
        (m) => m.ClientBapNuocThanhToan
      ),
  },
  {
    path: 'chon-ghe/:suatChieuId',
    component: ClientChonGhe,
  },
  {
    path: 'chon-ghe/:suatChieuId/xem-truoc',
    loadComponent: () =>
      import('./features/client/xem-truoc-ghe/client-xem-truoc-ghe').then(
        (m) => m.ClientXemTruocGhe
      ),
  },
  {
    path: 'chon-ghe/:suatChieuId/bap-nuoc',
    loadComponent: () =>
      import('./features/client/bap-nuoc-thanh-toan/client-bap-nuoc-thanh-toan').then(
        (m) => m.ClientBapNuocThanhToan
      ),
  },
  {
    path: 'thanh-toan/ket-qua',
    loadComponent: () =>
      import('./features/client/thanh-toan/ket-qua-thanh-toan/client-ket-qua-thanh-toan').then(
        (m) => m.ClientKetQuaThanhToan
      ),
  },
  {
    path: 'dang-nhap',
    loadComponent: () =>
      import('./features/client/auth/client-auth').then((m) => m.ClientAuth),
  },
  {
    path: 'tai-khoan',
    canActivate: [clientAuthGuard],
    loadComponent: () =>
      import('./features/client/tai-khoan/client-tai-khoan').then((m) => m.ClientTaiKhoan),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
