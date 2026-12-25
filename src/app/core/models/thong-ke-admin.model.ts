export type RevenuePeriod = 'today' | '7d' | '30d' | 'month' | 'year' | 'all' | 'custom';

export interface ThongKeDoanhThuOverview {
  period: string;
  tuNgay: string;
  denNgay: string;
  groupBy: 'day' | 'month' | string;
  nhanKy: string;

  kpi: ThongKeKpi;
  bieuDoDoanhThu: ThongKeTimePoint[];
  phuongThucThanhToan: ThongKePhuongThuc[];
  topPhims: ThongKePhimDoanhThu[];
  baoCaoPhongChieu: ThongKePhongSeatMap[];
  donHangGanDay: ThongKeDonGanDay[];
}

export interface ThongKeKpi {
  tongThucThu: number;
  kyTruocThucThu: number;
  tangTruongThucThu: number | null;

  doanhThuVe: number;
  doanhThuSanPham: number;
  tongGiamGia: number;
  tyTrongVe: number;
  tyTrongSanPham: number;

  tongDonThanhCong: number;
  kyTruocDonThanhCong: number;
  tangTruongDon: number | null;

  tongVeDaBan: number;
  kyTruocVeDaBan: number;
  tangTruongVe: number | null;

  giaTriTrungBinhDon: number;
  tyLeKemBapNuoc: number;
  soDonCoBapNuoc: number;

  soDonHuyHoan: number;
  giaTriHuyHoan: number;

  tyLeLapDayTrungBinh: number;
  tongSuatChieuTrongKy: number;
}

export interface ThongKeTimePoint {
  key: string;
  label: string;
  fullLabel: string;
  doanhThuVe: number;
  doanhThuSanPham: number;
  tienGiam: number;
  thucThu: number;
  soDon: number;
  soVe: number;
}

export interface ThongKePhuongThuc {
  maPhuongThuc: string;
  tenPhuongThuc: string;
  soGiaoDich: number;
  tongTien: number;
  tyLe: number;
}

export interface ThongKePhimDoanhThu {
  phimId: number;
  tenPhim: string;
  poster: string | null;
  anhNen: string | null;
  thoiLuong: number;
  trangThai: string;
  soVeDaBan: number;
  soDon: number;
  soSuatChieu: number;
  doanhThuVe: number;
  doanhThuSanPham: number;
  tongDoanhThu: number;
  tyTrongDoanhThu: number;
  tyLeLapDay: number;
}

export interface ThongKePhongSeatMap {
  phongChieuId: number;
  tenPhong: string;
  soHang: number;
  soCot: number;

  suatChieuId: number | null;
  tenPhim: string;
  poster: string | null;
  thoiLuong: number;
  thoiGianBatDau: string | null;
  thoiGianKetThuc: string | null;
  laSuatSapChieu: boolean;

  tongSoGhe: number;
  soGheDaBan: number;
  soGheDangGiu: number;
  soGheTrong: number;
  tyLeLapDay: number;
  doanhThuSuat: number;

  gheList: ThongKeSeatCell[];
}

export interface ThongKeSeatCell {
  tenGhe: string;
  hangGhe: string;
  cotGhe: number;
  loaiGhe: string;
  trangThai: 'sold' | 'holding' | 'empty' | 'disabled' | string;
}

export interface ThongKeDonGanDay {
  donHangId: number;
  maDonHang: string;
  tenKhachHang: string;
  tenPhim: string;
  soVe: number;
  phuongThuc: string;
  tongThanhToan: number;
  thoiGianThanhToan: string;
}
