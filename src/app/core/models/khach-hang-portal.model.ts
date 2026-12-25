export interface KhachHangProfile {
  taiKhoanId: number;
  khachHangId: number;
  maThanhVien: string;
  tenDangNhap: string;
  email: string;
  hoTen: string;
  soDienThoai: string | null;
  ngaySinh: string | null; // YYYY-MM-DD
  gioiTinh: string | null;
  diaChi: string | null;
  trangThai: boolean;
  ngayTao: string;

  diemTichLuy: number;
  hangThanhVien: string;
  hangTiepTheo: string | null;
  diemMucTieu: number;
  diemConThieu: number;
  tienTrinhPhanTram: number;
  soPhimDaXem: number;
  tongChiTieu: number;
  soUuDaiMo: number;
}

export interface KhachHangTicketItem {
  veId: number;
  maVe: string;
  maQr: string;
  tenGhe: string;
  tenLoaiGhe: string;
  giaVe: number;
  trangThai: string;
}

export interface KhachHangOrderItem {
  donHangId: number;
  maDonHang: string;
  ngayDat: string;
  trangThaiDon: string;
  statusGroup: 'upcoming' | 'watched' | 'cancelled' | string;
  statusLabel: string;

  phimId: number;
  tenPhim: string;
  poster: string | null;
  tenPhong: string;
  thoiGianBatDau: string | null;
  thoiGianKetThuc: string | null;

  phuongThucThanhToan: string;
  maGiaoDich: string;
  tongTienVe: number;
  tongTienSanPham: number;
  tienGiam: number;
  tongThanhToan: number;
  concessionsText: string;

  canCancel: boolean;
  cancelBlockReason: string | null;
  canRate: boolean;
  daDanhGia: boolean;

  ves: KhachHangTicketItem[];
}

export interface KhachHangReviewItem {
  danhGiaId: number;
  phimId: number;
  tenPhim: string;
  poster: string | null;
  soSao: number;
  noiDung: string;
  ngayDanhGia: string;
}

export interface KhachHangPromoItem {
  khuyenMaiId: number;
  maKhuyenMai: string;
  tenKhuyenMai: string;
  loaiGiamGia: string;
  giaTriGiam: number;
  donHangToiThieu: number;
  giamToiDa: number | null;
  ngayBatDau: string;
  ngayKetThuc: string;
  soLuong: number | null;
  moTaDieuKien: string;
  chiDanhChoThanhVien: boolean;
  thuApDung: string | null;
  nhanThuApDung: string | null;
  ngayApDungDacBiet: string | null;
  coTheSaoChep: boolean;
  loaiKhoa: 'UPCOMING' | 'SPECIAL_DATE' | 'WEEKDAY' | string | null;
  lyDoKhoa: string | null;
}

export interface KhachHangOverview {
  profile: KhachHangProfile;
  orders: KhachHangOrderItem[];
  reviews: KhachHangReviewItem[];
  promos: KhachHangPromoItem[];
}

export interface UpdateKhachHangProfileRequest {
  hoTen: string;
  soDienThoai: string | null;
  ngaySinh: string | null;
  gioiTinh: string | null;
  diaChi: string | null;
}

export interface ChangePasswordRequest {
  matKhauCu: string;
  matKhauMoi: string;
  xacNhanMatKhauMoi: string;
}

export interface UpsertDanhGiaRequest {
  phimId: number;
  soSao: number;
  noiDung: string;
}
