import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export type PromoLockType = 'UPCOMING' | 'LOGIN_REQUIRED' | 'SPECIAL_DATE' | 'WEEKDAY' | null;

export interface KhuyenMaiPublicItem {
  khuyenMaiId: number;
  maKhuyenMai: string;
  tenKhuyenMai: string;
  loaiGiamGia: 'PERCENT' | 'FIXED';
  giaTriGiam: number;
  donHangToiThieu: number;
  giamToiDa: number | null;
  ngayBatDau: string;
  ngayKetThuc: string;
  soLuong: number | null;
  chiDanhChoThanhVien: boolean;
  thuApDung: string | null;
  nhanThuApDung: string | null;
  ngayApDungDacBiet: string | null;
  trangThaiHienThi: 'DangHoatDong' | 'SapDienRa';
  nhanTrangThai: string;
  moTaDieuKien: string;
  coTheSaoChep: boolean;
  loaiKhoa: PromoLockType;
  lyDoKhoa: string | null;
}

export interface ValidatedPromoResult {
  khuyenMaiId: number;
  maKhuyenMai: string;
  tenKhuyenMai: string;
  loaiGiamGia: 'PERCENT' | 'FIXED';
  giaTriGiam: number;
  donHangToiThieu: number;
  giamToiDa: number | null;
  tienGiam: number;
  tongSauGiam: number;
}

@Injectable({
  providedIn: 'root',
})
export class KhuyenMaiPublicService {
  private readonly http = inject(HttpClient);

  getPublicPromotions(): Observable<KhuyenMaiPublicItem[]> {
    return this.http.get<KhuyenMaiPublicItem[]>('/api/khuyen-mai/public');
  }

  validatePromo(maKhuyenMai: string, tongTruocGiam: number): Observable<ValidatedPromoResult> {
    return this.http.post<ValidatedPromoResult>('/api/khuyen-mai/kiem-tra', {
      maKhuyenMai,
      tongTruocGiam,
    });
  }
}
