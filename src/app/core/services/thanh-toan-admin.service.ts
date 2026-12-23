import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { AdminThanhToanResponse } from '../models/thanh-toan-admin.model';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root',
})
export class ThanhToanAdminService {
  private readonly api = inject(ApiService);

  getReconciliation(filters?: {
    search?: string;
    trangThai?: string;
    phuongThuc?: string;
    tuNgay?: string;
    denNgay?: string;
    chiLech?: boolean;
  }): Observable<AdminThanhToanResponse> {
    const params: Record<string, string> = {};
    if (filters?.search?.trim()) params['search'] = filters.search.trim();
    if (filters?.trangThai && filters.trangThai !== 'all') params['trangThai'] = filters.trangThai;
    if (filters?.phuongThuc && filters.phuongThuc !== 'all') params['phuongThuc'] = filters.phuongThuc;
    if (filters?.tuNgay?.trim()) params['tuNgay'] = filters.tuNgay.trim();
    if (filters?.denNgay?.trim()) params['denNgay'] = filters.denNgay.trim();
    if (filters?.chiLech) params['chiLech'] = 'true';

    return this.api.get<AdminThanhToanResponse>('admin/thanh-toan', params);
  }
}
