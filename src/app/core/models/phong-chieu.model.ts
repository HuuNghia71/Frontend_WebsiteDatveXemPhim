export type SeatBrushType = 'standard' | 'vip' | 'couple' | 'empty';

export interface LoaiGhe {
  loaiGheId: number;
  tenLoaiGhe: string;
  phuThu: number;
}

export interface PhongChieu {
  phongChieuId: number;
  tenPhong: string;
  soHang: number;
  soCot: number;
  trangThai: boolean;
  tongSoGhe: number;
  soGheThuong: number;
  soGheVip: number;
  soGheDoi: number;
  soSuatChieu: number;
}

export interface Ghe {
  gheId: number;
  phongChieuId: number;
  loaiGheId: number;
  tenLoaiGhe: string;
  phuThu: number;
  tenGhe: string;
  hangGhe: string;
  cotGhe: number;
  trangThai: boolean;
}

export interface PhongChieuSeatMap {
  phongChieu: PhongChieu;
  ghes: Ghe[];
}

export interface CreateUpdatePhongChieuRequest {
  tenPhong: string;
  soHang: number;
  soCot: number;
  trangThai: boolean;
}

export interface UpdateSeatCellRequest {
  hangGhe: string;
  cotGhe: number;
  loaiGheId: number;
  trangThai: boolean;
}

export interface UpdateSeatMapRequest {
  soHang: number;
  soCot: number;
  ghes: UpdateSeatCellRequest[];
}
