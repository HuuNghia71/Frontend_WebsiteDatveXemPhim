export type KhuyenMaiDiscountType = 'PERCENT' | 'FIXED';

export type KhuyenMaiRuntimeStatus =
  | 'DangHoatDong'
  | 'SapDienRa'
  | 'HetHan'
  | 'HetLuot'
  | 'TamNgung';

export interface KhuyenMaiAdminSummary {
  tongChuongTrinh: number;
  dangHoatDong: number;
  sapDienRa: number;
  hetHanHoacHetLuot: number;
  tamNgung: number;
  tongLuotDaDung: number;
  tongTienDaGiam: number;
}

export interface KhuyenMaiAdminItem {
  khuyenMaiId: number;
  maKhuyenMai: string;
  tenKhuyenMai: string;
  loaiGiamGia: KhuyenMaiDiscountType;
  giaTriGiam: number;
  donHangToiThieu: number;
  giamToiDa: number | null;
  ngayBatDau: string;
  ngayKetThuc: string;
  soLuong: number | null;
  trangThai: boolean;
  chiDanhChoThanhVien: boolean;
  thuApDung: string | null;
  ngayApDungDacBiet: string | null;
  trangThaiHienThi: KhuyenMaiRuntimeStatus;
  nhanTrangThai: string;
  soLuotDaDung: number;
  tongDonLienKet: number;
  tongTienDaGiam: number;
  tongDoanhThuTuMa: number;
  coTheXoa: boolean;
}

export interface KhuyenMaiAdminOverview {
  summary: KhuyenMaiAdminSummary;
  items: KhuyenMaiAdminItem[];
}

export interface CreateUpdateKhuyenMaiPayload {
  maKhuyenMai: string;
  tenKhuyenMai: string;
  loaiGiamGia: KhuyenMaiDiscountType;
  giaTriGiam: number;
  donHangToiThieu: number;
  giamToiDa: number | null;
  ngayBatDau: string;
  ngayKetThuc: string;
  soLuong: number | null;
  trangThai: boolean;
  chiDanhChoThanhVien: boolean;
  thuApDung: string | null;
  ngayApDungDacBiet: string | null;
}
