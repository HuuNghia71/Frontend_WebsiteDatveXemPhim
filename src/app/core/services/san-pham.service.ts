import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import {
  Combo,
  CreateUpdateComboRequest,
  CreateUpdateSanPhamRequest,
  SanPham,
} from '../models/san-pham.model';

@Injectable({
  providedIn: 'root',
})
export class SanPhamService {
  private readonly api = inject(ApiService);

  // ==================== SAN PHAM ====================

  getAllSanPhams(search?: string, loai?: string | null, trangThai?: boolean | null): Observable<SanPham[]> {
    const params: Record<string, string | boolean> = {};
    if (search && search.trim()) {
      params['search'] = search.trim();
    }
    if (loai && loai !== 'all') {
      params['loai'] = loai;
    }
    if (trangThai !== null && trangThai !== undefined) {
      params['trangThai'] = trangThai;
    }
    return this.api.get<SanPham[]>('san-pham', params);
  }

  createSanPham(payload: CreateUpdateSanPhamRequest): Observable<SanPham> {
    return this.api.post<SanPham>('san-pham', payload);
  }

  updateSanPham(id: number, payload: CreateUpdateSanPhamRequest): Observable<SanPham> {
    return this.api.put<SanPham>(`san-pham/${id}`, payload);
  }

  updateSanPhamStatus(id: number, trangThai: boolean): Observable<SanPham> {
    return this.api.patch<SanPham>(`san-pham/${id}/trang-thai`, { trangThai });
  }

  deleteSanPham(id: number): Observable<{ message: string }> {
    return this.api.delete<{ message: string }>(`san-pham/${id}`);
  }

  // ==================== COMBO ====================

  getAllCombos(search?: string, trangThai?: boolean | null): Observable<Combo[]> {
    const params: Record<string, string | boolean> = {};
    if (search && search.trim()) {
      params['search'] = search.trim();
    }
    if (trangThai !== null && trangThai !== undefined) {
      params['trangThai'] = trangThai;
    }
    return this.api.get<Combo[]>('combo', params);
  }

  createCombo(payload: CreateUpdateComboRequest): Observable<Combo> {
    return this.api.post<Combo>('combo', payload);
  }

  updateCombo(id: number, payload: CreateUpdateComboRequest): Observable<Combo> {
    return this.api.put<Combo>(`combo/${id}`, payload);
  }

  updateComboStatus(id: number, trangThai: boolean): Observable<Combo> {
    return this.api.patch<Combo>(`combo/${id}/trang-thai`, { trangThai });
  }

  deleteCombo(id: number): Observable<{ message: string }> {
    return this.api.delete<{ message: string }>(`combo/${id}`);
  }
}
