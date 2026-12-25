export interface DanhGiaAdminOverview {
  kpi: DanhGiaAdminKpi;
  phanBoSao: DanhGiaStarBucket[];
  topPhims: DanhGiaMovieSummary[];
  items: DanhGiaAdminItem[];
}

export interface DanhGiaAdminKpi {
  tongDanhGia: number;
  diemTrungBinh: number;
  dangHienThi: number;
  daAn: number;
  danhGiaTichCuc: number;
  danhGiaTieuCuc: number;
  daPhanHoi: number;
  chuaPhanHoi: number;
}

export interface DanhGiaStarBucket {
  soSao: number;
  soLuong: number;
  tyLe: number;
}

export interface DanhGiaMovieSummary {
  phimId: number;
  tenPhim: string;
  poster: string | null;
  trangThaiPhim: string;
  soLuotDanhGia: number;
  soLuotHienThi: number;
  diemTrungBinh: number;
  soDanhGiaTieuCuc: number;
}

export interface DanhGiaAdminItem {
  danhGiaId: number;
  phimId: number;
  tenPhim: string;
  posterPhim: string | null;
  trangThaiPhim: string;

  khachHangId: number;
  maThanhVien: string;
  tenKhachHang: string;
  emailKhachHang: string;
  trangThaiTaiKhoan: boolean;

  soSao: number;
  noiDung: string;
  ngayDanhGia: string;
  trangThai: boolean;
  phanHoiAdmin: string | null;
  ngayPhanHoi: string | null;
  daXacThucMuaVe: boolean;
}
