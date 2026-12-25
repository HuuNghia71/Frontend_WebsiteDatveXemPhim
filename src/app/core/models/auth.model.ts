export interface AdminLoginRequest {
  tenDangNhap: string;
  matKhau: string;
}

export interface AdminProfile {
  taiKhoanId: number;
  tenDangNhap: string;
  email: string;
  vaiTro: string;
}

export interface AdminLoginResponse extends AdminProfile {
  accessToken: string;
  expiresAt: string;
}

export interface AuthLoginRequest {
  identifier: string;
  matKhau: string;
  ghiNho?: boolean;
}

export interface CustomerRegisterRequest {
  hoTen: string;
  email: string;
  soDienThoai?: string | null;
  matKhau: string;
}

export interface ClientUserProfile {
  taiKhoanId: number;
  khachHangId?: number | null;
  tenDangNhap: string;
  hoTen: string;
  soDienThoai?: string | null;
  email: string;
  vaiTro: string;
}

export interface AuthLoginResponse extends ClientUserProfile {
  accessToken: string;
  expiresAt: string;
  isNewAccount?: boolean;
}

export interface GoogleAuthConfig {
  enabled: boolean;
  clientId: string;
}

export interface GoogleAuthRequest {
  accessToken?: string;
  idToken?: string;
}
