export type StudentStatus = 'ACTIVE' | 'SUSPENDED' | 'GRADUATED';
export type CardStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'REVOKED';
export type TransactionType = 'TOP_UP' | 'PAYMENT';

export type AdminSection =
  | 'overview'
  | 'students'
  | 'cards'
  | 'attendance'
  | 'wallets'
  | 'orders'
  | 'transactions'
  | 'security'
  | 'accounts'
  | 'roles';

export interface AuthUser {
  id: number;
  username: string;
  role: 'ADMIN' | 'OPERATOR' | 'TEACHER' | 'STUDENT' | string;
  studentId: string | null;
  permissions?: string[];
}

export interface AdminAccount {
  id: number;
  username: string;
  role: 'ADMIN' | 'OPERATOR' | 'TEACHER' | string;
  isActive: boolean;
  createdAt: string;
}

export interface AdminRoleItem {
  id: number;
  title: string;
  description: string;
  permissions: string[];
  countPermissions: number;
  deleted: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  status: string;
  role: string;
  permissions: string[];
}

export interface Student {
  id: string;
  userId: string;
  studentCode: string;
  fullName: string;
  dateOfBirth: string;
  email: string;
  phone: string;
  hometown: string;
  permanentAddress: string;
  fatherName: string;
  motherName: string;
  faculty: string;
  major: string;
  className: string;
  academicYear: string;
  photoBase64: string | null;
  status: StudentStatus;
  createdAt: string;
}

export interface Wallet {
  id: string;
  studentId: string;
  currency: 'VND';
  status: string;
  balance: string;
}

export interface Card {
  id: string;
  studentId: string | null;
  cardNumber: string;
  cardSerial: string;
  cardType: string;
  status: CardStatus;
  issuedAt: string;
  activatedAt: string | null;
  isCurrent: boolean;
  appletAid?: string;
  pinBlocked?: boolean;
  pinAttemptsRemaining?: number;
  mustChangePin?: boolean;
  profileSyncStatus?: string;
  lastCounter?: number;
  simulatorStatus?: string | null;
}

export interface Transaction {
  id: string;
  studentId: string;
  cardId: string | null;
  walletId: string;
  type: TransactionType;
  amount: string;
  currency: 'VND';
  direction: 'CREDIT' | 'DEBIT';
  status: 'COMPLETED' | 'FAILED';
  description: string;
  createdAt: string;
}

export type AttendanceCheckInStatus = 'ON_TIME' | 'LATE' | 'ABSENT';
export type AttendanceCheckOutStatus = 'CHECKED_OUT' | 'LEFT_EARLY' | 'NOT_CHECKED_OUT';

export interface ClassStudentAttendance {
  studentCode: string;
  fullName: string;
  className?: string;
  cardNumber?: string;
  checkInTime: string | null;
  checkInStatus: AttendanceCheckInStatus;
  lateMinutes?: number;
  checkOutTime: string | null;
  checkOutStatus: AttendanceCheckOutStatus;
}

export interface ClassRoom {
  id: string;
  name: string;
  room: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  lateGraceMinutes: number;
  teacherId: number;
  teacherUsername: string;
  createdAt: string;
  students: ClassStudentAttendance[];
}

export interface AuditEvent {
  id: string;
  actorUserId: string;
  actorRole?: string | null;
  studentId: string;
  cardId: string;
  action: string;
  severity?: 'INFO' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  result?: 'SUCCESS' | 'FAILED';
  createdAt: string;
  description: string;
}

export interface OrderItemRecord {
  id: number;
  orderCode: string;
  staffId: number;
  studentId: string | null;
  totalAmount: number;
  description: string | null;
  status: 'PENDING' | 'PAID' | 'CANCELLED';
  createdAt: string;
  updatedAt?: string;
}

export interface ServerPageMeta {
  total: number;
  from: number;
  to: number;
  perPage: number;
  currentPage: number;
  lastPage: number;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: ServerPageMeta;
}

export interface AdminDashboardData {
  syncedAt: string;
  users: AdminUser[];
  students: Student[];
  wallets: Wallet[];
  cards: Card[];
  transactions: Transaction[];
  auditEvents: AuditEvent[];
}
