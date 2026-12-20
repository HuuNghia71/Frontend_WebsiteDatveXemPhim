import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import {
  CreateUpdatePhimRequest,
  PagedPhimResult,
  Phim,
  PhimDanhGia,
  PhimSuatChieuTheoNgay,
} from '../models/phim.model';

@Injectable({
  providedIn: 'root',
})
export class PhimService {
  private readonly api = inject(ApiService);

  getAll(
    search?: string,
    trangThai?: string | null,
    theLoaiId?: number | null,
    page = 1,
    pageSize = 9
  ): Observable<PagedPhimResult> {
    const params: Record<string, string | number> = {
      page,
      pageSize,
    };
    if (search && search.trim()) {
      params['search'] = search.trim();
    }
    if (trangThai && trangThai !== 'all') {
      params['trangThai'] = trangThai;
    }
    if (theLoaiId !== null && theLoaiId !== undefined && theLoaiId > 0) {
      params['theLoaiId'] = theLoaiId;
    }
    return this.api.get<PagedPhimResult>('phim', params);
  }

  getById(id: number): Observable<Phim> {
    return this.api.get<Phim>(`phim/${id}`);
  }

  getNoiBat(top = 3): Observable<Phim[]> {
    return this.api.get<Phim[]>('phim/noi-bat', { top });
  }

  getSuatChieusByDate(phimId: number, ngay?: string): Observable<PhimSuatChieuTheoNgay> {
    const params: Record<string, string> = {};
    if (ngay) {
      params['ngay'] = ngay;
    }
    return this.api.get<PhimSuatChieuTheoNgay>(`phim/${phimId}/suat-chieu`, params);
  }

  getDanhGias(phimId: number): Observable<PhimDanhGia[]> {
    return this.api.get<PhimDanhGia[]>(`phim/${phimId}/danh-gia`);
  }

  create(payload: CreateUpdatePhimRequest): Observable<Phim> {
    return this.api.post<Phim>('phim', payload);
  }

  update(id: number, payload: CreateUpdatePhimRequest): Observable<Phim> {
    return this.api.put<Phim>(`phim/${id}`, payload);
  }

  delete(id: number): Observable<{ message: string }> {
    return this.api.delete<{ message: string }>(`phim/${id}`);
  }
}
