import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CreateGiuGheRequest,
  GiuGheResponse,
  GiuGheStatus,
  ReleaseGiuGheResponse,
} from '../models/giu-ghe.model';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root',
})
export class GiuGheService {
  private readonly api = inject(ApiService);

  holdSeats(payload: CreateGiuGheRequest): Observable<GiuGheResponse> {
    return this.api.post<GiuGheResponse>('giu-ghe', payload);
  }

  getHoldStatus(donHangId: number): Observable<GiuGheStatus> {
    return this.api.get<GiuGheStatus>(`giu-ghe/${donHangId}`);
  }

  releaseHold(donHangId: number): Observable<ReleaseGiuGheResponse> {
    return this.api.delete<ReleaseGiuGheResponse>(`giu-ghe/${donHangId}`);
  }

  cleanupExpired(suatChieuId?: number): Observable<{ soGheDaDonDep: number; message: string }> {
    const query = suatChieuId && suatChieuId > 0 ? `?suatChieuId=${suatChieuId}` : '';
    return this.api.post<{ soGheDaDonDep: number; message: string }>(
      `giu-ghe/don-dep-het-han${query}`,
      {}
    );
  }
}
