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
