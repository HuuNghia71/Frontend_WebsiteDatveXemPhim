import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import {
  CheckSuatChieuConflictRequest,
  CheckSuatChieuConflictResponse,
  CreateUpdateSuatChieuRequest,
  SuatChieuDetail,
  SuatChieuFilterParams,
  SuatChieuSeatMap,
} from '../models/suat-chieu.model';

@Injectable({
  providedIn: 'root',
})
export class SuatChieuService {
  private readonly api = inject(ApiService);

  getAll(filters?: SuatChieuFilterParams): Observable<SuatChieuDetail[]> {
    const params: Record<string, string | number> = {};
    if (filters?.search && filters.search.trim()) {
      params['search'] = filters.search.trim();
    }
    if (filters?.ngay && filters.ngay.trim()) {
      params['ngay'] = filters.ngay.trim();
    }
    if (filters?.phongChieuId && filters.phongChieuId > 0) {
      params['phongChieuId'] = filters.phongChieuId;
    }
    if (filters?.phimId && filters.phimId > 0) {
      params['phimId'] = filters.phimId;
    }
    if (filters?.trangThai && filters.trangThai !== 'all') {
      params['trangThai'] = filters.trangThai;
    }
    return this.api.get<SuatChieuDetail[]>('suat-chieu', params);
  }

  getById(id: number): Observable<SuatChieuDetail> {
    return this.api.get<SuatChieuDetail>(`suat-chieu/${id}`);
  }

  getSeatMap(id: number): Observable<SuatChieuSeatMap> {
    return this.api.get<SuatChieuSeatMap>(`suat-chieu/${id}/so-do-ghe`);
  }

  checkConflict(
    payload: CheckSuatChieuConflictRequest
  ): Observable<CheckSuatChieuConflictResponse> {
    return this.api.post<CheckSuatChieuConflictResponse>('suat-chieu/check-conflict', payload);
  }

  create(payload: CreateUpdateSuatChieuRequest): Observable<SuatChieuDetail> {
    return this.api.post<SuatChieuDetail>('suat-chieu', payload);
  }

  update(id: number, payload: CreateUpdateSuatChieuRequest): Observable<SuatChieuDetail> {
    return this.api.put<SuatChieuDetail>(`suat-chieu/${id}`, payload);
  }

  delete(id: number): Observable<{ message: string }> {
    return this.api.delete<{ message: string }>(`suat-chieu/${id}`);
  }
}
