import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import {
  CreateUpdatePhongChieuRequest,
  LoaiGhe,
  PhongChieu,
  PhongChieuSeatMap,
  UpdateSeatMapRequest,
} from '../models/phong-chieu.model';

@Injectable({
  providedIn: 'root',
})
export class PhongChieuService {
  private readonly api = inject(ApiService);

  getAll(search?: string, trangThai?: boolean | null): Observable<PhongChieu[]> {
    const params: Record<string, string | boolean> = {};
    if (search && search.trim()) {
      params['search'] = search.trim();
    }
    if (trangThai !== null && trangThai !== undefined) {
      params['trangThai'] = trangThai;
    }
    return this.api.get<PhongChieu[]>('phong-chieu', params);
  }

  getLoaiGhes(): Observable<LoaiGhe[]> {
    return this.api.get<LoaiGhe[]>('phong-chieu/loai-ghe');
  }

  getSeatMap(id: number): Observable<PhongChieuSeatMap> {
    return this.api.get<PhongChieuSeatMap>(`phong-chieu/${id}/so-do-ghe`);
  }

  create(payload: CreateUpdatePhongChieuRequest): Observable<PhongChieuSeatMap> {
    return this.api.post<PhongChieuSeatMap>('phong-chieu', payload);
  }

  update(id: number, payload: CreateUpdatePhongChieuRequest): Observable<PhongChieuSeatMap> {
    return this.api.put<PhongChieuSeatMap>(`phong-chieu/${id}`, payload);
  }

  updateSeatMap(id: number, payload: UpdateSeatMapRequest): Observable<PhongChieuSeatMap> {
    return this.api.put<PhongChieuSeatMap>(`phong-chieu/${id}/so-do-ghe`, payload);
  }

  delete(id: number): Observable<{ message: string }> {
    return this.api.delete<{ message: string }>(`phong-chieu/${id}`);
  }
}
