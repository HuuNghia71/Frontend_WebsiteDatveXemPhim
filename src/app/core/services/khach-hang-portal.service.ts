import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ChangePasswordRequest,
  KhachHangOrderItem,
  KhachHangOverview,
  KhachHangProfile,
  KhachHangReviewItem,
  UpdateKhachHangProfileRequest,
  UpsertDanhGiaRequest,
} from '../models/khach-hang-portal.model';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root',
})
export class KhachHangPortalService {
  private readonly api = inject(ApiService);

  getOverview(): Observable<KhachHangOverview> {
    return this.api.get<KhachHangOverview>('khach-hang/overview');
  }

  updateProfile(payload: UpdateKhachHangProfileRequest): Observable<KhachHangProfile> {
    return this.api.put<KhachHangProfile>('khach-hang/ho-so', payload);
  }

  changePassword(payload: ChangePasswordRequest): Observable<{ message: string }> {
    return this.api.post<{ message: string }>('khach-hang/doi-mat-khau', payload);
  }

  cancelOwnOrder(donHangId: number): Observable<KhachHangOrderItem> {
    return this.api.post<KhachHangOrderItem>(`khach-hang/don-hang/${donHangId}/huy-ve`, {});
  }

  upsertReview(payload: UpsertDanhGiaRequest): Observable<KhachHangReviewItem> {
    return this.api.post<KhachHangReviewItem>('khach-hang/danh-gia', payload);
  }

  deleteReview(danhGiaId: number): Observable<{ message: string }> {
    return this.api.delete<{ message: string }>(`khach-hang/danh-gia/${danhGiaId}`);
  }
}
