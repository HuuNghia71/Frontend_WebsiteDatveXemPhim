import { Injectable } from '@angular/core';

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleOAuth2Api {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => GoogleTokenClient;
}

interface GoogleGlobal {
  accounts?: {
    oauth2?: GoogleOAuth2Api;
  };
}

declare global {
  interface Window {
    google?: GoogleGlobal;
  }
}

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

@Injectable({
  providedIn: 'root',
})
export class GoogleAuthService {
  private scriptPromise: Promise<void> | null = null;

  /**
   * Tải Google Identity Services SDK chính thức (chỉ tải 1 lần duy nhất).
   */
  loadScript(): Promise<void> {
    if (window.google?.accounts?.oauth2) {
      return Promise.resolve();
    }

    if (this.scriptPromise) {
      return this.scriptPromise;
    }

    this.scriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT_SRC}"]`);
      if (existing) {
        if (window.google?.accounts?.oauth2) {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => reject(new Error('Không thể tải thư viện Google Identity Services.')),
          { once: true }
        );
        return;
      }

      const script = document.createElement('script');
      script.src = GSI_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        this.scriptPromise = null;
        reject(new Error('Không thể kết nối tới Google Identity Services. Vui lòng kiểm tra mạng.'));
      };
      document.head.appendChild(script);
    });

    return this.scriptPromise;
  }

  /**
   * Mở hộp thoại chọn tài khoản Google chính thức (OAuth2 Token Client)
   * và trả về access_token để Backend xác thực với Google API.
   */
  async requestAccessToken(clientId: string): Promise<string> {
    await this.loadScript();

    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      throw new Error('Thư viện Google Identity Services chưa sẵn sàng. Vui lòng thử lại.');
    }

    return new Promise<string>((resolve, reject) => {
      let settled = false;

      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        callback: (resp: GoogleTokenResponse) => {
          if (settled) return;
          settled = true;

          if (resp.error) {
            if (resp.error === 'access_denied') {
              reject(new Error('Bạn đã hủy cấp quyền đăng nhập bằng Google.'));
              return;
            }
            reject(new Error(resp.error_description || 'Xác thực Google không thành công.'));
            return;
          }

          if (!resp.access_token) {
            reject(new Error('Không nhận được mã xác thực từ Google.'));
            return;
          }

          resolve(resp.access_token);
        },
        error_callback: (err) => {
          if (settled) return;
          settled = true;

          if (err?.type === 'popup_closed') {
            reject(new Error('POPUP_CLOSED'));
            return;
          }
          if (err?.type === 'popup_failed_to_open') {
            reject(
              new Error(
                'Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép pop-up và thử lại.'
              )
            );
            return;
          }
          reject(new Error(err?.message || 'Không thể mở cửa sổ đăng nhập Google.'));
        },
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    });
  }
}
