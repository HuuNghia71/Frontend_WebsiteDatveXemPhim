import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  BookingReceipt,
  ConfirmMockPaymentRequest,
  InitPaymentRequest,
  InitPaymentResponse,
  MoMoCallbackRequest,
  MoMoVerifyResult,
} from '../models/thanh-toan.model';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root',
})
export class ThanhToanService {
  private readonly api = inject(ApiService);

  initPayment(payload: InitPaymentRequest): Observable<InitPaymentResponse> {
    return this.api.post<InitPaymentResponse>('thanh-toan/khoi-tao', payload);
  }

  confirmMockPayment(payload: ConfirmMockPaymentRequest): Observable<BookingReceipt> {
    return this.api.post<BookingReceipt>('thanh-toan/xac-nhan', payload);
  }

  verifyMoMoCallback(payload: MoMoCallbackRequest): Observable<MoMoVerifyResult> {
    return this.api.post<MoMoVerifyResult>('thanh-toan/momo-xac-nhan', payload);
  }

  getReceiptByCode(maDonHang: string): Observable<BookingReceipt> {
    return this.api.get<BookingReceipt>(`thanh-toan/don-hang/${encodeURIComponent(maDonHang)}`);
  }
}
