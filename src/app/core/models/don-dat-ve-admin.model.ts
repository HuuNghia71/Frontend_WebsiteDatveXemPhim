export interface AdminDonDatVeSummary {
  tongDonHomNay: number;
  maDonMoiNhat: string;
  tongDon: number;
  daThanhToan: number;
  tyLeDaThanhToan: number;
  choThanhToan: number;
  daHuy: number;
  daSoatVe: number;
}

export interface AdminDonDatVeTicket {
  veId: number;
  maVe: string;
  maQr: string;
  tenGhe: string;
  tenLoaiGhe: string;
  giaVe: number;
  trangThai: string; // 'Con hieu luc' | 'Da su dung' | 'Da huy' | 'Dang giu'
}

export interface AdminDonDatVeConcession {
  tenMon: string;
  loai: string;
  soLuong: number;
  donGia: number;
  thanhTien: number;
}

export interface AdminDonDatVeItem {
  donHangId: number;
  maDonHang: string;
  ngayDat: string;
  trangThaiDon: string; // 'Da thanh toan' | 'Cho thanh toan' | 'Da huy'
  hoTenKhach: string;
  soDienThoai: string;
  email: string;
  laKhachVangLai: boolean;
  suatChieuId: number;
  tenPhim: string;
  poster?: string | null;
  tenPhong: string;
  thoiGianBatDau?: string | null;
  tongTienVe: number;
  tongTienSanPham: number;
  tienGiam: number;
  tongThanhToan: number;
  phuongThucThanhToan: string;
  maGiaoDich: string;
  trangThaiThanhToan: string;
  ngayThanhToan?: string | null;
  trangThaiVeTongHop: string;
  soVeConHieuLuc: number;
  soVeDaSuDung: number;
  ves: AdminDonDatVeTicket[];
  concessions: AdminDonDatVeConcession[];
}

export interface AdminDonDatVeListResponse {
  summary: AdminDonDatVeSummary;
  items: AdminDonDatVeItem[];
}
