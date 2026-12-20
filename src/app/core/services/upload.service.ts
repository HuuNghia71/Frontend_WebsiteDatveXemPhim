import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';

export interface UploadResponse {
  url: string;
  fileName: string;
}

@Injectable({
  providedIn: 'root',
})
export class UploadService {
  private readonly api = inject(ApiService);

  uploadPoster(file: File): Observable<UploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    return this.api.post<UploadResponse>('upload/poster', formData);
  }

  uploadBackdrop(file: File): Observable<UploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    return this.api.post<UploadResponse>('upload/backdrop', formData);
  }

  uploadProductImage(file: File): Observable<UploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    return this.api.post<UploadResponse>('upload/product', formData);
  }
}
