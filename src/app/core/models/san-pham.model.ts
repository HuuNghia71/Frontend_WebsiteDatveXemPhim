export type LoaiSanPhamCode = 'Bap' | 'Nuoc' | 'Do an' | 'Qua uu dai' | 'Khac';
export type ConcessionFilterTab = 'all' | LoaiSanPhamCode | 'Combo';

export interface SanPham {
  sanPhamId: number;
  tenSanPham: string;
  loaiSanPham: LoaiSanPhamCode | string;
  moTa: string | null;
  hinhAnh: string | null;
  donGia: number;
  soLuongTon: number;
  trangThai: boolean;
  soLuongDaBan: number;
  tongDoanhThu: number;
  soDonHang: number;
  soComboSuDung: number;
}

export interface CreateUpdateSanPhamRequest {
  tenSanPham: string;
  loaiSanPham: string;
  moTa: string | null;
  hinhAnh: string | null;
  donGia: number;
  soLuongTon: number;
  trangThai: boolean;
}

export interface ComboThanhPhan {
  sanPhamId: number;
  tenSanPham: string;
  loaiSanPham: string;
  donGia: number;
  soLuong: number;
  hinhAnh: string | null;
}

export interface Combo {
  comboId: number;
  tenCombo: string;
  moTa: string | null;
  hinhAnh: string | null;
  giaCombo: number;
  giaGoc: number;
  trangThai: boolean;
  soLuongDaBan: number;
  tongDoanhThu: number;
  soDonHang: number;
  chiTietCombos: ComboThanhPhan[];
}

export interface ComboThanhPhanInput {
  sanPhamId: number;
  soLuong: number;
}

export interface CreateUpdateComboRequest {
  tenCombo: string;
  moTa: string | null;
  hinhAnh: string | null;
  giaCombo: number;
  trangThai: boolean;
  chiTietCombos: ComboThanhPhanInput[];
}

export interface ConcessionDisplayItem {
  kind: 'product' | 'combo';
  key: string;
  id: number;
  name: string;
  categoryCode: LoaiSanPhamCode | 'Combo';
  categoryLabel: string;
  description: string;
  image: string | null;
  price: number;
  originalPrice: number | null;
  stock: number | null;
  trangThai: boolean;
  soldCount: number;
  revenue: number;
  orderCount: number;
  productRef?: SanPham;
  comboRef?: Combo;
}
