export interface KhachHangAdminOverview {
  kpi: KhachHangAdminKpi;
  items: KhachHangAdminItem[];
}

export interface KhachHangAdminKpi {
  tongKhachHang: number;
  dangHoatDong: number;
  daKhoa: number;
  khachMoi30Ngay: number;
  tongChiTieuThanhVien: number;
  khachVipCount: number;
  soHangKimCuong: number;
  soHangVang: number;
  soHangBac: number;
  soHangThanhVien: number;
}

export interface KhachHangAdminItem {
  khachHangId: number;
  taiKhoanId: number;
  maThanhVien: string;
  tenDangNhap: string;
  email: string;
  hoTen: string;
  soDienThoai: string | null;
  ngaySinh: string | null;
  gioiTinh: string | null;
  diaChi: string | null;
  trangThai: boolean;
  ngayTao: string;
  laKhachVangLai: boolean;

  diemTichLuy: number;
  hangThanhVien: string;
  hangCode: 'diamond' | 'gold' | 'silver' | 'member' | 'guest' | string;
  tongChiTieu: number;
  soDonThanhCong: number;
  soDonDaHuy: number;
  tongSoVe: number;
  soVeSapChieu: number;
  soDanhGia: number;
  lanDatGanNhat: string | null;
}

export interface KhachHangAdminDetail extends KhachHangAdminItem {
  donHangs: KhachHangAdminOrder[];
  danhGias: KhachHangAdminReview[];
}

export interface KhachHangAdminOrder {
  donHangId: number;
  maDonHang: string;
  ngayDat: string;
  trangThai: string;
  tenPhim: string;
  tenPhong: string;
  thoiGianBatDau: string | null;
  danhSachGhe: string[];
  phuongThucThanhToan: string;
  tongTienVe: number;
  tongTienSanPham: number;
  tienGiam: number;
  tongThanhToan: number;
}

export interface KhachHangAdminReview {
  danhGiaId: number;
  phimId: number;
  tenPhim: string;
  poster: string | null;
  soSao: number;
  noiDung: string;
  ngayDanhGia: string;
  trangThai: boolean;
  phanHoiAdmin: string | null;
}

export interface UpdateKhachHangAdminRequest {
  hoTen: string;
  soDienThoai: string | null;
  ngaySinh: string | null;
  gioiTinh: string | null;
  diaChi: string | null;
}
