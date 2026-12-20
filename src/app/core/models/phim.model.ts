export interface PhimTheLoaiItem {
  theLoaiId: number;
  tenTheLoai: string;
}

export interface Phim {
  phimId: number;
  tenPhim: string;
  moTa: string | null;
  daoDien: string | null;
  dienVien: string | null;
  thoiLuong: number;
  ngayKhoiChieu: string | null; // YYYY-MM-DD
  ngayKetThuc: string | null;   // YYYY-MM-DD
  gioiHanDoTuoi: number | null;
  poster: string | null;
  anhNen: string | null;
  trailer: string | null;
  ngonNgu: string | null;
  trangThai: 'Dang chieu' | 'Sap chieu' | 'Ngung chieu' | string;
  theLoais: PhimTheLoaiItem[];
  diemTrungBinh: number;
  soLuotDanhGia: number;
  tongSuatChieu: number;
  soVeDaDat?: number;
}

export interface PagedPhimResult {
  items: Phim[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  totalAllCount: number;
}

export interface CreateUpdatePhimRequest {
  tenPhim: string;
  moTa: string | null;
  daoDien: string | null;
  dienVien: string | null;
  thoiLuong: number;
  ngayKhoiChieu: string | null;
  ngayKetThuc: string | null;
  gioiHanDoTuoi: number | null;
  poster: string | null;
  anhNen: string | null;
  trailer: string | null;
  ngonNgu: string | null;
  trangThai: string;
  theLoaiIds: number[];
}

export interface SuatChieuItem {
  suatChieuId: number;
  thoiGianBatDau: string;
  thoiGianKetThuc: string;
  giaVeCoBan: number;
  soGheDaDat: number;
  tongSoGhe: number;
  trangThai: string;
}

export interface PhongChieuSuatChieuGroup {
  phongChieuId: number;
  tenPhong: string;
  sucChua: number;
  suatChieus: SuatChieuItem[];
}

export interface PhimSuatChieuTheoNgay {
  phimId: number;
  tenPhim: string;
  ngayChieu: string; // YYYY-MM-DD
  ngayKhoiChieu: string | null;
  ngayKetThuc: string | null;
  tongSuatTrongNgay: number;
  tongPhongTrongNgay: number;
  tongVeDaDat: number;
  phongChieus: PhongChieuSuatChieuGroup[];
}

export interface PhimDanhGia {
  danhGiaId: number;
  tenKhachHang: string;
  soSao: number;
  noiDung: string | null;
  ngayDanhGia: string;
}
