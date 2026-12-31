export function safeBigInt(value: string | number | bigint | null | undefined): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? BigInt(Math.trunc(value)) : 0n;
  }
  const raw = String(value ?? '').trim();
  if (!raw) return 0n;
  const intPart = raw.split('.')[0];
  try {
    return /^-?\d+$/.test(intPart) ? BigInt(intPart) : 0n;
  } catch {
    return 0n;
  }
}

export const formatMoney = (value: string) =>
  `${new Intl.NumberFormat('vi-VN').format(safeBigInt(value))} ₫`;

const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';

export const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeZone: VIETNAM_TIMEZONE,
  }).format(date);
};

export const formatDateTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: VIETNAM_TIMEZONE,
  }).format(date);
};

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Hoạt động',
  SUSPENDED: 'Tạm dừng',
  GRADUATED: 'Đã tốt nghiệp',
  PENDING: 'Chờ cấp',
  BLOCKED: 'Đã khóa',
  REVOKED: 'Đã thu hồi',
  COMPLETED: 'Hoàn tất',
  PAID: 'Đã thanh toán',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
  TOP_UP: 'Nạp ví',
  PAYMENT: 'Thanh toán',
  SUCCESS: 'Thành công',
  FAILED: 'Thất bại',
  CRITICAL: 'Nghiêm trọng',
  HIGH: 'Cao',
  MEDIUM: 'Trung bình',
  INFO: 'Thông tin',
  ADMIN: 'Quản trị viên',
  OPERATOR: 'Vận hành',
  TEACHER: 'Giảng viên',
  LOCKED: 'Đã khóa',
  ON_TIME: 'Đúng giờ',
  LATE: 'Muộn giờ',
  ABSENT: 'Vắng mặt',
  CHECKED_OUT: 'Đã ra',
  LEFT_EARLY: 'Về sớm',
  NOT_CHECKED_OUT: 'Chưa ra',
};

export const getStatusLabel = (value: string) => STATUS_LABELS[value] ?? value;

export function getAuditSeverity(action: string): 'HIGH' | 'MEDIUM' | 'INFO' {
  if (action.includes('REVOKED') || action.includes('BLOCKED') || action.includes('SUSPENDED')) {
    return 'HIGH';
  }
  if (action.includes('REACTIVATED') || action.includes('UPDATED')) {
    return 'MEDIUM';
  }
  return 'INFO';
}

export function getAuditCategory(action: string): 'SECURITY' | 'CARD' | 'STUDENT' {
  if (
    action.includes('SUSPENDED') ||
    action.includes('REVOKED') ||
    action.includes('BLOCKED') ||
    action.includes('REACTIVATED')
  ) {
    return 'SECURITY';
  }
  if (action.startsWith('CARD_')) return 'CARD';
  return 'STUDENT';
}

export function getRecommendedAction(action: string): string {
  switch (action) {
    case 'CARD_SUSPENDED':
      return 'Xác minh danh tính chủ thẻ trước khi mở khóa lại.';
    case 'CARD_REVOKED':
      return 'Thẻ đã thu hồi vĩnh viễn; tạo và cấp thẻ mới nếu sinh viên còn nhu cầu sử dụng.';
    case 'CARD_REACTIVATED':
      return 'Theo dõi các giao dịch đầu tiên sau khi mở khóa thẻ.';
    case 'CARD_CREATED':
    case 'CARD_ASSIGNED':
      return 'Hoàn tất cài Applet và ghi thông tin nếu thẻ chưa kích hoạt.';
    default:
      return 'Không cần hành động bổ sung; sự kiện đã được lưu nhật ký kiểm toán.';
  }
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  ADMIN_LOGIN: 'Đăng nhập',
  LOGIN: 'Đăng nhập',
  PASSWORD_CHANGED: 'Đổi mật khẩu',
  ADMIN_STUDENT_CREATE: 'Thêm sinh viên',
  ADMIN_STUDENT_UPDATE: 'Cập nhật sinh viên',
  ADMIN_STUDENT_STATUS: 'Đổi trạng thái sinh viên',
  ADMIN_STUDENT_PASSWORD_RESET: 'Đổi mật khẩu sinh viên',
  ADMIN_STUDENT_DELETE: 'Xóa sinh viên',
  ADMIN_TEACHER_CREATE: 'Thêm giảng viên',
  ADMIN_TEACHER_UPDATE: 'Cập nhật giảng viên',
  ADMIN_TEACHER_STATUS: 'Khóa/mở khóa giảng viên',
  ADMIN_TEACHER_DELETE: 'Xóa giảng viên',
  ADMIN_ROOM_CREATE: 'Tạo phòng học',
  ADMIN_ROOM_UPDATE: 'Cập nhật phòng học',
  ADMIN_ROOM_STATUS: 'Khóa/mở khóa phòng học',
  ADMIN_ROOM_DELETE: 'Xóa phòng học',
  ADMIN_FACULTY_CREATE: 'Thêm khoa',
  ADMIN_FACULTY_UPDATE: 'Cập nhật khoa',
  ADMIN_FACULTY_STATUS: 'Khóa/mở khóa khoa',
  ADMIN_FACULTY_DELETE: 'Xóa khoa',
  ADMIN_MAJOR_CREATE: 'Thêm ngành học',
  ADMIN_MAJOR_UPDATE: 'Cập nhật ngành học',
  ADMIN_MAJOR_DELETE: 'Xóa ngành học',
  ADMIN_CLASS_CREATE: 'Thêm lớp hành chính',
  ADMIN_CLASS_UPDATE: 'Cập nhật lớp hành chính',
  ADMIN_CLASS_DELETE: 'Xóa lớp hành chính',
  ADMIN_CARD_ISSUE: 'Phát hành thẻ',
  ADMIN_CARD_RETRY_PROVISION: 'Thử lại phát hành thẻ',
  ADMIN_CARD_REISSUE: 'Cấp lại thẻ',
  ADMIN_CARD_STATUS: 'Đổi trạng thái thẻ',
  ADMIN_CARD_SCAN: 'Quét thẻ',
  ADMIN_CARD_RESET: 'Reset thẻ',
  ADMIN_CARD_SESSION_CLOSE: 'Hủy phiên thẻ',
  ADMIN_CARD_VERIFY_PIN: 'Xác thực PIN thẻ',
  ADMIN_CARD_CHANGE_PIN: 'Đổi PIN thẻ',
  ADMIN_CARD_RESET_PIN: 'Đặt lại PIN thẻ',
  ADMIN_PIN_RESET_APPROVE: 'Duyệt cấp lại mã PIN',
  ADMIN_PIN_RESET_REJECT: 'Từ chối yêu cầu cấp lại PIN',
  STUDENT_PIN_RESET_REQUESTED: 'SV gửi yêu cầu quên mã PIN',
  ADMIN_CARD_PROFILE_UPDATE: 'Cập nhật hồ sơ thẻ',
  ADMIN_CARD_PHOTO_UPDATE: 'Cập nhật ảnh thẻ',
  ADMIN_CARD_PHOTO_DELETE: 'Xóa ảnh thẻ',
  ADMIN_CARD_DELETE: 'Xóa thẻ',
  CARD_ISSUED: 'Phát hành thẻ',
  CARD_SUSPENDED: 'Tạm dừng thẻ',
  CARD_BLOCKED: 'Khóa thẻ',
  CARD_REACTIVATED: 'Mở khóa thẻ',
  CARD_TERMINATED: 'Thu hồi thẻ',
  CARD_REISSUED: 'Cấp lại thẻ',
  CARD_PIN_RESET: 'Đặt lại PIN thẻ',
  ADMIN_WALLET_TOP_UP: 'Nạp tiền vào ví',
  ADMIN_WALLET_STATUS: 'Khóa/mở khóa ví',
  ADMIN_WALLET_DELETE: 'Xóa ví',
  ADMIN_ORDER_CREATE: 'Tạo đơn hàng',
  ADMIN_ORDER_PAYMENT_METHOD: 'Đổi phương thức thanh toán',
  ADMIN_ORDER_CONFIRM_CASH: 'Xác nhận thu tiền mặt',
  ORDER_CASH_PAID: 'Thu tiền mặt đơn hàng',
  ORDER_VIETQR_PAID: 'Thanh toán đơn hàng VietQR',
  ADMIN_PRODUCT_CATEGORY_CREATE: 'Thêm danh mục sản phẩm',
  ADMIN_PRODUCT_CATEGORY_UPDATE: 'Cập nhật danh mục sản phẩm',
  ADMIN_PRODUCT_CATEGORY_DELETE: 'Xóa danh mục sản phẩm',
  ADMIN_PRODUCT_CREATE: 'Thêm sản phẩm',
  ADMIN_PRODUCT_UPDATE: 'Cập nhật sản phẩm',
  ADMIN_PRODUCT_DELETE: 'Xóa sản phẩm',
  ADMIN_SETTINGS_UPDATE: 'Cập nhật cấu hình hệ thống',
  ADMIN_PAYMENT_INITIATE: 'Khởi tạo thanh toán',
  ADMIN_PAYMENT_CONFIRM: 'Xác nhận thanh toán',
  ADMIN_USER_CREATE: 'Tạo tài khoản',
  ADMIN_USER_UPDATE: 'Cập nhật tài khoản',
  ADMIN_USER_STATUS: 'Khóa/mở khóa tài khoản',
  ADMIN_USER_DELETE: 'Xóa tài khoản',
  ADMIN_ROLE_CREATE: 'Tạo nhóm quyền',
  ADMIN_ROLE_UPDATE: 'Cập nhật nhóm quyền',
  ADMIN_ROLE_PERMISSIONS: 'Cập nhật phân quyền',
  ADMIN_ROLE_DELETE: 'Xóa nhóm quyền',
  ADMIN_TRANSACTION_DELETE: 'Xóa giao dịch',
  TEACHER_CLASS_CREATE: 'Tạo lớp học',
  TEACHER_CLASS_UPDATE: 'Cập nhật lớp học',
  TEACHER_CLASS_STATUS: 'Khóa/mở khóa lớp học',
  TEACHER_CLASS_IMPORT: 'Import sinh viên vào lớp',
  TEACHER_CLASS_DELETE: 'Xóa lớp học',
  TEACHER_SESSION_CREATE: 'Tạo ca học',
  TEACHER_SESSION_UPDATE: 'Cập nhật ca học',
  TEACHER_SESSION_STATUS: 'Khóa/mở khóa ca học',
  TEACHER_SESSION_DELETE: 'Xóa ca học',
  TEACHER_ATTENDANCE_TAP: 'Điểm danh quẹt thẻ',
  TEACHER_ATTENDANCE_EXCUSE: 'Cập nhật nghỉ phép',
};

export function getAuditActionLabel(action: string, description = ''): string {
  if (AUDIT_ACTION_LABELS[action]) {
    return AUDIT_ACTION_LABELS[action];
  }

  // Fallback for legacy ADMIN_POST / ADMIN_PUT / ADMIN_PATCH / ADMIN_DELETE records
  const match = description.match(/(POST|PUT|PATCH|DELETE)\s+(\/[^\s")]+)/i);
  if (match) {
    const method = match[1].toUpperCase();
    const path = match[2].replace(/^\/api\/v1\/admin|^\/admin/, '').toLowerCase();

    if (path.includes('/login')) return 'Đăng nhập';
    if (path.includes('/rooms')) {
      if (path.endsWith('/status')) return 'Khóa/mở khóa phòng học';
      if (method === 'POST') return 'Tạo phòng học';
      if (method === 'DELETE') return 'Xóa phòng học';
      return 'Cập nhật phòng học';
    }
    if (path.includes('/teachers')) {
      if (path.endsWith('/status')) return 'Khóa/mở khóa giảng viên';
      if (method === 'POST') return 'Thêm giảng viên';
      if (method === 'DELETE') return 'Xóa giảng viên';
      return 'Cập nhật giảng viên';
    }
    if (path.includes('/excuse')) return 'Cập nhật nghỉ phép';
    if (path.includes('/tap')) return 'Điểm danh quẹt thẻ';
    if (path.includes('/sessions')) {
      if (path.endsWith('/status')) return 'Khóa/mở khóa ca học';
      if (method === 'POST') return 'Tạo ca học';
      if (method === 'DELETE') return 'Xóa ca học';
      return 'Cập nhật ca học';
    }
    if (path.includes('/classrooms')) {
      if (path.includes('/import')) return 'Import sinh viên vào lớp';
      if (path.endsWith('/status')) return 'Khóa/mở khóa lớp học';
      if (method === 'POST') return 'Tạo lớp học';
      if (method === 'DELETE') return 'Xóa lớp học';
      return 'Cập nhật lớp học';
    }
    if (path.includes('/students')) {
      if (path.endsWith('/password')) return 'Đổi mật khẩu sinh viên';
      if (path.endsWith('/status')) return 'Khóa/mở khóa sinh viên';
      if (method === 'POST') return 'Thêm sinh viên';
      if (method === 'DELETE') return 'Xóa sinh viên';
      return 'Cập nhật sinh viên';
    }
    if (path.includes('/product-categories')) {
      if (method === 'POST') return 'Thêm danh mục sản phẩm';
      if (method === 'DELETE') return 'Xóa danh mục sản phẩm';
      return 'Cập nhật danh mục sản phẩm';
    }
    if (path.includes('/products')) {
      if (method === 'POST') return 'Thêm sản phẩm';
      if (method === 'DELETE') return 'Xóa sản phẩm';
      return 'Cập nhật sản phẩm';
    }
    if (path.includes('/settings')) return 'Cập nhật cấu hình hệ thống';
    if (path.includes('/cards')) {
      if (path.includes('/issue')) return 'Phát hành thẻ';
      if (path.includes('/reissue')) return 'Cấp lại thẻ';
      if (path.includes('/reset-pin')) return 'Đặt lại PIN thẻ';
      if (path.endsWith('/status')) return 'Đổi trạng thái thẻ';
      if (method === 'DELETE') return 'Xóa thẻ';
      return 'Cập nhật thẻ';
    }
    if (path.includes('/wallets')) {
      if (path.includes('/top-up')) return 'Nạp tiền vào ví';
      if (path.endsWith('/status')) return 'Khóa/mở khóa ví';
      if (method === 'DELETE') return 'Xóa ví';
      return 'Cập nhật ví';
    }
    if (path.includes('/orders')) {
      if (path.endsWith('/confirm-cash')) return 'Xác nhận thu tiền mặt';
      if (path.endsWith('/payment-method')) return 'Đổi phương thức thanh toán';
      return 'Tạo đơn hàng';
    }
    if (path.includes('/roles')) {
      if (path.includes('/permissions')) return 'Cập nhật phân quyền';
      if (method === 'POST' || path.includes('/create')) return 'Tạo nhóm quyền';
      if (method === 'DELETE' || path.includes('/delete')) return 'Xóa nhóm quyền';
      return 'Cập nhật nhóm quyền';
    }
    if (path.includes('/users')) {
      if (path.endsWith('/status')) return 'Khóa/mở khóa tài khoản';
      if (method === 'POST') return 'Tạo tài khoản';
      if (method === 'DELETE') return 'Xóa tài khoản';
      return 'Cập nhật tài khoản';
    }
  }

  return action;
}
