import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { RevenuePeriod, ThongKeDoanhThuOverview } from '../models/thong-ke-admin.model';

@Injectable({
  providedIn: 'root',
})
export class ThongKeAdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/admin/thong-ke';

  getDoanhThuOverview(
    period: RevenuePeriod,
    from?: string | null,
    to?: string | null
  ): Observable<ThongKeDoanhThuOverview> {
    let params = new HttpParams().set('period', period);
    if (period === 'custom' && from && to) {
      params = params.set('from', from).set('to', to);
    }
    return this.http.get<ThongKeDoanhThuOverview>(`${this.baseUrl}/doanh-thu`, { params });
  }
}
