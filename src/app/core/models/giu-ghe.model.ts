export interface CreateGiuGheRequest {
  suatChieuId: number;
  gheIds: number[];
  existingDonHangId?: number | null;
}

export interface GiuGheResponse {
  donHangId: number;
  maDonHang: string;
  suatChieuId: number;
  gheIds: number[];
  tenGhes: string[];
  tongTienVe: number;
  thoiGianGiu: string;
  thoiGianHetHan: string;
  soGiayConLai: number;
  trangThai: string;
}

export interface GiuGheStatus {
  donHangId: number;
  maDonHang: string;
  suatChieuId: number;
  trangThai: string;
  conHieuLuc: boolean;
  thoiGianHetHan: string | null;
  soGiayConLai: number;
  gheIds: number[];
  tenGhes: string[];
  tongTienVe: number;
}

export interface ReleaseGiuGheResponse {
  donHangId: number;
  soGheDaNha: number;
  message: string;
}
