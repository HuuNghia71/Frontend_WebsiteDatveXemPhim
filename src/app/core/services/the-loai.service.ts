import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import {
  CreateUpdateTheLoaiRequest,
  TheLoai,
  TheLoaiSummary,
} from '../models/the-loai.model';

@Injectable({
  providedIn: 'root',
})
export class TheLoaiService {
  private readonly api = inject(ApiService);

  getAll(search?: string, trangThai?: boolean | null): Observable<TheLoai[]> {
    const params: Record<string, string | boolean> = {};
    if (search && search.trim()) {
      params['search'] = search.trim();
    }
    if (trangThai !== null && trangThai !== undefined) {
      params['trangThai'] = trangThai;
    }
    return this.api.get<TheLoai[]>('the-loai', params);
  }

  getSummary(): Observable<TheLoaiSummary> {
    return this.api.get<TheLoaiSummary>('the-loai/summary');
  }

  getById(id: number): Observable<TheLoai> {
    return this.api.get<TheLoai>(`the-loai/${id}`);
  }

  create(payload: CreateUpdateTheLoaiRequest): Observable<TheLoai> {
    return this.api.post<TheLoai>('the-loai', payload);
  }

  update(id: number, payload: CreateUpdateTheLoaiRequest): Observable<TheLoai> {
    return this.api.put<TheLoai>(`the-loai/${id}`, payload);
  }

  updateStatus(id: number, trangThai: boolean): Observable<TheLoai> {
    return this.api.patch<TheLoai>(`the-loai/${id}/trang-thai`, { trangThai });
  }

  delete(id: number): Observable<{ message: string }> {
    return this.api.delete<{ message: string }>(`the-loai/${id}`);
  }
}
