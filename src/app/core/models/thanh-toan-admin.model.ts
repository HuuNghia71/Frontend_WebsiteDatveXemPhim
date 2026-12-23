export interface AdminPaymentChannelBreakdown {
  phuongThuc: string;
  soGiaoDichThanhCong: number;
  tongThuThanhCong: number;
  soGiaoDichHoanTien: number;
  tongHoanTien: number;
  tyTrongPhanTram: number;
}

export interface AdminThanhToanSummary {
  tongGiaoDich: number;
  soGiaoDichHomNay: number;
  doanhThuHomNay: number;
  soGiaoDichThanhCong: number;
  soGiaoDichHoanTien: number;
  soGiaoDichChoXuLy: number;
  soGiaoDichThatBai: number;
  soGiaoDichLech: number;
  tongThuThucTe: number;
  tongTienVeThucThu: number;
  tongTienBapNuocThucThu: number;
  tongTienGiamGia: number;
  tongHoanTien: number;
}

export interface AdminThanhToanItem {
  thanhToanId: number;
  maGiaoDich: string;
  phuongThuc: string;
  soTienGiaoDich: number;
  trangThaiGiaoDich: string; // 'Thanh cong' | 'Hoan tien' | 'Cho thanh toan' | 'That bai'
  ngayThanhToan?: string | null;

  donHangId: number;
  maDonHang: string;
  ngayDat: string;
  trangThaiDonHang: string;
  hoTenKhach: string;
  soDienThoai: string;
  email: string;

  tenPhim: string;
  tenPhong: string;
  thoiGianBatDau?: string | null;
  danhSachGhe: string;
  soLuongVe: number;
  concessionsSummary: string;

  tongTienVe: number;
  tongTienVeTheoVe: number;
  tongTienSanPham: number;
  tongTienSanPhamTheoChiTiet: number;
  tienGiam: number;
  tongDonHangTinhToan: number;
  tongThanhToanDonHang: number;
  chenhLech: number;

  trangThaiDoiSoat: 'KHOP' | 'LECH_TIEN' | 'LECH_TRANG_THAI' | string;
  ghiChuDoiSoat: string;
}

export interface AdminThanhToanResponse {
  summary: AdminThanhToanSummary;
  channelBreakdowns: AdminPaymentChannelBreakdown[];
  items: AdminThanhToanItem[];
}
