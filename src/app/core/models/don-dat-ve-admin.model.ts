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
  gioiHanDoTuoi: string;
  tenPhong: string;
  thoiGianBatDau?: string | null;
  thoiGianKetThuc?: string | null;
  trangThaiSuatChieu: string;
  tongTienVe: number;
  tongTienSanPham: number;
  tienGiam: number;
  tongThanhToan: number;
  phuongThucThanhToan: string;
  maGiaoDich: string;
  trangThaiThanhToan: string;
  ngayThanhToan?: string | null;
  trangThaiVeTongHop: string;
  tongSoVe: number;
  soVeConHieuLuc: number;
  soVeDaSuDung: number;
  trangThaiSoatVe:
    | 'READY'
    | 'WARN_TOO_EARLY'
    | 'WARN_LATE'
    | 'BLOCKED_WRONG_DATE'
    | 'BLOCKED_EXPIRED'
    | 'BLOCKED_CANCELLED_SHOWTIME'
    | 'NOT_APPLICABLE'
    | string;
  canhBaoSoatVe?: string | null;
  coTheHuyDon: boolean;
  lyDoKhongTheHuy?: string | null;
  ves: AdminDonDatVeTicket[];
  concessions: AdminDonDatVeConcession[];
}

export interface AdminDonDatVeListResponse {
  summary: AdminDonDatVeSummary;
  items: AdminDonDatVeItem[];
}
