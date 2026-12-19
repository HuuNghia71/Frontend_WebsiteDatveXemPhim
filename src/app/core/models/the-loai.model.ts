export interface TheLoai {
  theLoaiId: number;
  tenTheLoai: string;
  slug: string;
  moTa: string | null;
  trangThai: boolean;
  soLuongPhim: number;
  posters: string[];
}

export interface TheLoaiSummary {
  tongSoTheLoai: number;
  dangHienThi: number;
  theLoaiNhieuPhimNhatTen: string | null;
  theLoaiNhieuPhimNhatSoPhim: number;
}

export interface CreateUpdateTheLoaiRequest {
  tenTheLoai: string;
  slug: string;
  moTa: string;
  trangThai: boolean;
}
