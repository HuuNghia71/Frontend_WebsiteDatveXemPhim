import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { DanhGiaAdminItem, DanhGiaAdminOverview } from '../models/danh-gia-admin.model';

@Injectable({
  providedIn: 'root',
})
export class DanhGiaAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/admin/danh-gia';

  getOverview(): Observable<DanhGiaAdminOverview> {
    return this.http.get<DanhGiaAdminOverview>(this.baseUrl);
  }

  toggleStatus(id: number, trangThai: boolean): Observable<DanhGiaAdminItem> {
    return this.http.patch<DanhGiaAdminItem>(`${this.baseUrl}/${id}/trang-thai`, {
      trangThai,
    });
  }

  reply(id: number, phanHoiAdmin: string | null): Observable<DanhGiaAdminItem> {
    return this.http.put<DanhGiaAdminItem>(`${this.baseUrl}/${id}/phan-hoi`, {
      phanHoiAdmin,
    });
  }

  delete(id: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/${id}`);
  }
}
