import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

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
  trangThaiHienThi: 'DangHoatDong' | 'SapDienRa';
  nhanTrangThai: string;
  moTaDieuKien: string;
}

@Injectable({
  providedIn: 'root',
})
export class KhuyenMaiPublicService {
  private readonly http = inject(HttpClient);

  getPublicPromotions(): Observable<KhuyenMaiPublicItem[]> {
    return this.http.get<KhuyenMaiPublicItem[]>('/api/khuyen-mai/public');
  }
}
