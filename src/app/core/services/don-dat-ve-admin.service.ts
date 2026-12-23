import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AdminDonDatVeItem,
  AdminDonDatVeListResponse,
} from '../models/don-dat-ve-admin.model';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root',
})
export class DonDatVeAdminService {
  private readonly api = inject(ApiService);

  getAll(filters?: {
    search?: string;
    trangThai?: string;
    ngay?: string;
  }): Observable<AdminDonDatVeListResponse> {
    const params: Record<string, string> = {};
    if (filters?.search && filters.search.trim()) {
      params['search'] = filters.search.trim();
    }
    if (filters?.trangThai && filters.trangThai !== 'all') {
      params['trangThai'] = filters.trangThai;
    }
    if (filters?.ngay && filters.ngay.trim()) {
      params['ngay'] = filters.ngay.trim();
    }
    return this.api.get<AdminDonDatVeListResponse>('admin/don-dat-ve', params);
  }

  getById(donHangId: number): Observable<AdminDonDatVeItem> {
    return this.api.get<AdminDonDatVeItem>(`admin/don-dat-ve/${donHangId}`);
  }

  checkIn(
    donHangId: number,
    veId?: number,
    forceOverride = false
  ): Observable<AdminDonDatVeItem> {
    const payload: { veId?: number; forceOverride: boolean } = { forceOverride };
    if (veId) {
      payload.veId = veId;
    }
    return this.api.post<AdminDonDatVeItem>(
      `admin/don-dat-ve/${donHangId}/soat-ve`,
      payload
    );
  }

  cancelOrder(donHangId: number): Observable<AdminDonDatVeItem> {
    return this.api.post<AdminDonDatVeItem>(`admin/don-dat-ve/${donHangId}/huy-ve`, {});
  }
}
