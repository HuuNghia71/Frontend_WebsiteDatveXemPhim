import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CreateUpdateKhuyenMaiPayload,
  KhuyenMaiAdminItem,
  KhuyenMaiAdminOverview,
} from '../models/khuyen-mai-admin.model';

@Injectable({
  providedIn: 'root',
})
export class KhuyenMaiAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/admin/khuyen-mai';

  getOverview(): Observable<KhuyenMaiAdminOverview> {
    return this.http.get<KhuyenMaiAdminOverview>(this.baseUrl);
  }

  create(payload: CreateUpdateKhuyenMaiPayload): Observable<KhuyenMaiAdminItem> {
    return this.http.post<KhuyenMaiAdminItem>(this.baseUrl, payload);
  }

  update(id: number, payload: CreateUpdateKhuyenMaiPayload): Observable<KhuyenMaiAdminItem> {
    return this.http.put<KhuyenMaiAdminItem>(`${this.baseUrl}/${id}`, payload);
  }

  toggleStatus(id: number, trangThai: boolean): Observable<KhuyenMaiAdminItem> {
    return this.http.patch<KhuyenMaiAdminItem>(`${this.baseUrl}/${id}/trang-thai`, {
      trangThai,
    });
  }

  delete(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/${id}`);
  }
}
