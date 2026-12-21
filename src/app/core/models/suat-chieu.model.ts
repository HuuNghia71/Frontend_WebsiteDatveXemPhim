export type SuatChieuTrangThai = 'Dang mo ban' | 'Da dong' | 'Da huy' | 'Hoan tat';

export interface SuatChieuDetail {
  suatChieuId: number;
  phimId: number;
  tenPhim: string;
  poster: string | null;
  thoiLuong: number;
  gioiHanDoTuoi: number | null;
  phongChieuId: number;
  tenPhong: string;
  thoiGianBatDau: string;
  thoiGianKetThuc: string;
  giaVeCoBan: number;
  giaVeThuong: number;
  giaVeVip: number;
  giaVeDoi: number;
  soGheDaDat: number;
  tongSoGhe: number;
  trangThai: SuatChieuTrangThai | string;
}

export interface CreateUpdateSuatChieuRequest {
  phimId: number;
  phongChieuId: number;
  thoiGianBatDau: string; // Local ISO format: YYYY-MM-DDTHH:mm:00
  giaVeCoBan: number;
  giaVeVip: number;
  giaVeDoi: number;
  trangThai: string;
}

export interface CheckSuatChieuConflictRequest {
  excludeSuatChieuId?: number | null;
  phimId: number;
  phongChieuId: number;
  thoiGianBatDau: string; // Local ISO format: YYYY-MM-DDTHH:mm:00
}

export interface CheckSuatChieuConflictResponse {
  hasConflict: boolean;
  message: string;
  thoiGianKetThuc: string;
  thoiGianKetThucDonPhong: string;
  conflictTenPhim: string | null;
  conflictBatDau: string | null;
  conflictKetThuc: string | null;
}

export interface SuatChieuFilterParams {
  search?: string;
  ngay?: string;
  phongChieuId?: number | null;
  phimId?: number | null;
  trangThai?: string | null;
}

export type SeatBookingStatus = 'trong' | 'tam-giu' | 'da-dat';

export interface SuatChieuSeatItem {
  gheId: number;
  tenGhe: string;
  hangGhe: string;
  cotGhe: number;
  loaiGheId: number;
  tenLoaiGhe: string;
  trangThai: boolean;
  trangThaiDat: SeatBookingStatus;
  giaVe: number;
}

export interface SuatChieuSeatMap {
  suatChieu: SuatChieuDetail;
  soHang: number;
  soCot: number;
  ghes: SuatChieuSeatItem[];
}
