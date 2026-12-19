export interface AdminNavItem {
  label: string;
  route: string;
  icon: string;
  badge?: number;
}

export interface AdminNavGroup {
  title: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    title: 'Thống kê & Báo cáo',
    items: [
      { label: 'Thống kê doanh thu', route: '/admin/dashboard', icon: 'dashboard' },
      { label: 'Thống kê phim', route: '/admin/thong-ke-phim', icon: 'trending_up' },
    ],
  },
  {
    title: 'Phim & Phòng chiếu',
    items: [
      { label: 'Quản lý phim', route: '/admin/phim', icon: 'theaters' },
      { label: 'Quản lý thể loại', route: '/admin/the-loai', icon: 'category' },
      { label: 'Quản lý suất chiếu', route: '/admin/suat-chieu', icon: 'schedule' },
      { label: 'Quản lý phòng chiếu', route: '/admin/phong-chieu', icon: 'meeting_room' },
      { label: 'Quản lý ghế', route: '/admin/ghe', icon: 'event_seat' },
      { label: 'Quản lý giá vé', route: '/admin/gia-ve', icon: 'sell' },
    ],
  },
  {
    title: 'Bán vé & Dịch vụ',
    items: [
      { label: 'Đơn đặt vé', route: '/admin/don-dat-ve', icon: 'confirmation_number', badge: 12 },
      { label: 'Thanh toán', route: '/admin/thanh-toan', icon: 'credit_card' },
      { label: 'Đồ ăn, thức uống', route: '/admin/do-an', icon: 'fastfood' },
      { label: 'Quản lý combo', route: '/admin/combo', icon: 'local_mall' },
      { label: 'Khuyến mãi', route: '/admin/khuyen-mai', icon: 'redeem' },
    ],
  },
  {
    title: 'Khách hàng & Hệ thống',
    items: [
      { label: 'Khách hàng', route: '/admin/khach-hang', icon: 'group' },
      { label: 'Đánh giá phim', route: '/admin/danh-gia', icon: 'reviews' },
      { label: 'Tài khoản quản lý', route: '/admin/tai-khoan', icon: 'admin_panel_settings' },
    ],
  },
];
