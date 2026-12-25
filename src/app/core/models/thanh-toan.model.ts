export interface CheckoutConcessionItemPayload {
  kind: 'combo' | 'product';
  id: number;
  soLuong: number;
}

export interface InitPaymentRequest {
  donHangId: number;
  hoTenNguoiNhan: string;
  soDienThoaiNguoiNhan: string;
  emailNguoiNhan: string;
  phuongThuc: 'momo' | 'zalopay' | 'atm' | 'card';
  useMoMoSandbox: boolean;
  maKhuyenMai?: string | null;
  concessions: CheckoutConcessionItemPayload[];
}

export interface InitPaymentResponse {
  donHangId: number;
  maDonHang: string;
  maGiaoDich: string;
  phuongThuc: string;
  tongTienVe: number;
  tongTienSanPham: number;
  tienGiam?: number;
  maKhuyenMai?: string | null;
  tongThanhToan: number;
  soGiayConLai: number;
  mode: 'momo_redirect' | 'embedded_gateway';
  payUrl?: string | null;
  qrCodeUrl?: string | null;
  warningMessage?: string | null;
}

export interface ConfirmMockPaymentRequest {
  donHangId: number;
  maGiaoDich: string;
  phuongThuc: string;
  isSuccess: boolean;
  failureReason?: string | null;
}

export interface MoMoCallbackRequest {
  partnerCode: string;
  orderId: string;
  requestId: string;
  amount: number;
  orderInfo: string;
  orderType: string;
  transId: number;
  resultCode: number;
  message: string;
  payType: string;
  responseTime: number;
  extraData: string;
  signature: string;
}

export interface TicketOutput {
  veId: number;
  maVe: string;
  maQr: string;
  tenGhe: string;
  tenLoaiGhe: string;
  giaVe: number;
}

export interface OrderConcessionOutput {
  tenMon: string;
  loai: string;
  soLuong: number;
  donGia: number;
  thanhTien: number;
}

export interface BookingReceipt {
  donHangId: number;
  maDonHang: string;
  trangThai: string;
  ngayDat: string;
  ngayThanhToan?: string | null;
  hoTenNguoiNhan: string;
  soDienThoaiNguoiNhan: string;
  emailNguoiNhan: string;
  phuongThuc: string;
  maGiaoDich: string;
  trangThaiThanhToan: string;
  suatChieuId: number;
  phimId: number;
  tenPhim: string;
  poster?: string | null;
  tenPhong: string;
  thoiGianBatDau: string;
  tongTienVe: number;
  tongTienSanPham: number;
  tienGiam: number;
  tongThanhToan: number;
  ves: TicketOutput[];
  concessions: OrderConcessionOutput[];
}

export interface MoMoVerifyResult {
  isSuccess: boolean;
  message: string;
  donHangId?: number | null;
  suatChieuId?: number | null;
  phimId?: number | null;
  maDonHang?: string | null;
  receipt?: BookingReceipt | null;
}
