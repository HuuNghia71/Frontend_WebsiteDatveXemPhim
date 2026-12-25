import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  KhachHangAdminDetail,
  KhachHangAdminItem,
  KhachHangAdminOverview,
  UpdateKhachHangAdminRequest,
} from '../models/khach-hang-admin.model';

@Injectable({
  providedIn: 'root',
})
export class KhachHangAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/admin/khach-hang';

  getOverview(): Observable<KhachHangAdminOverview> {
    return this.http.get<KhachHangAdminOverview>(this.baseUrl);
  }

  getDetail(id: number): Observable<KhachHangAdminDetail> {
    return this.http.get<KhachHangAdminDetail>(`${this.baseUrl}/${id}`);
  }

  update(id: number, payload: UpdateKhachHangAdminRequest): Observable<KhachHangAdminItem> {
    return this.http.put<KhachHangAdminItem>(`${this.baseUrl}/${id}`, payload);
  }

  toggleStatus(id: number, trangThai: boolean): Observable<KhachHangAdminItem> {
    return this.http.patch<KhachHangAdminItem>(`${this.baseUrl}/${id}/trang-thai`, {
      trangThai,
    });
  }

  resetPassword(id: number, matKhauMoi: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/${id}/reset-password`, {
      matKhauMoi,
    });
  }
}
