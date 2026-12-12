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

export const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
};

export const formatDateTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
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
