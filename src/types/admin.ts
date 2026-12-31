export type StudentStatus = 'ACTIVE' | 'SUSPENDED' | 'GRADUATED';
export type CardStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'REVOKED';
export type TransactionType = 'TOP_UP' | 'PAYMENT';

export type AdminSection =
  | 'overview'
  | 'students'
  | 'cards'
  | 'pin-requests'
  | 'teachers'
  | 'rooms'
  | 'faculties'
  | 'attendance'
  | 'categories'
  | 'products'
  | 'pos'
  | 'wallets'
  | 'orders'
  | 'transactions'
  | 'security'
  | 'accounts'
  | 'roles'
  | 'settings';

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
  fatherPhone: string;
  motherName: string;
  motherPhone: string;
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

export type AttendanceCheckInStatus = 'ON_TIME' | 'LATE' | 'ABSENT' | 'EXCUSED';
export type AttendanceCheckOutStatus = 'CHECKED_OUT' | 'LEFT_EARLY' | 'NOT_CHECKED_OUT' | 'EXCUSED';

export interface AttendanceStats {
  total: number;
  onTime: number;
  late: number;
  excused?: number;
  absent: number;
  checkedOut: number;
  leftEarly: number;
  completed: number;
  incomplete?: number;
  present: number;
  attendanceRate: number;
}

export interface ClassroomStudentItem {
  id: number;
  classroomId: number;
  studentCode: string;
  fullName: string;
  photoBase64?: string | null;
  className?: string | null;
  cardNumber?: string | null;
  cardId?: string | null;
}

export interface ClassStudentAttendance {
  id?: number;
  classroomId?: number;
  sessionId?: number | null;
  studentCode: string;
  fullName: string;
  photoBase64?: string | null;
  className?: string | null;
  cardNumber?: string | null;
  cardId?: string | null;
  checkInTime: string | null;
  checkInStatus: AttendanceCheckInStatus;
  lateMinutes?: number;
  checkInCounter?: number | null;
  checkOutTime: string | null;
  checkOutStatus: AttendanceCheckOutStatus;
  checkOutCounter?: number | null;
  completed: boolean;
}

export interface AttendanceSessionSummary {
  id: number;
  classroomId: number;
  title: string;
  status: 'ACTIVE' | 'LOCKED';
  room: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  checkInEarlyMinutes?: number;
  lateGraceMinutes: number;
  checkOutEarlyMinutes?: number;
  checkOutLateMinutes?: number;
  enforceTimeWindow?: boolean;
  stats: AttendanceStats;
  createdAt: string;
}

export interface AttendanceSessionDetail extends AttendanceSessionSummary {
  classroomName: string;
  classroomStatus?: 'ACTIVE' | 'LOCKED';
  teacherId: number;
  teacherUsername: string;
  students: ClassStudentAttendance[];
}

export interface TeacherItem {
  id: number;
  userId: number;
  teacherCode: string;
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  department: string | null;
  status: 'ACTIVE' | 'LOCKED';
  classroomCount: number;
  createdAt: string;
  updatedAt?: string;
}

export interface RoomItem {
  id: number;
  code: string;
  name: string;
  building: string | null;
  capacity: number;
  status: 'ACTIVE' | 'LOCKED';
  classroomCount: number;
  createdAt: string;
  updatedAt?: string;
}

export interface StudentClassItem {
  id: number;
  majorId: number;
  name: string;
  status: 'ACTIVE' | 'LOCKED';
  createdAt: string;
}

export interface MajorItem {
  id: number;
  facultyId: number;
  name: string;
  status: 'ACTIVE' | 'LOCKED';
  classes: StudentClassItem[];
  createdAt: string;
}

export interface FacultyItem {
  id: number;
  code: string;
  name: string;
  status: 'ACTIVE' | 'LOCKED';
  majors: MajorItem[];
  majorCount: number;
  classCount: number;
  createdAt: string;
  updatedAt?: string;
}

export interface ClassRoomSummary {
  id: number;
  name: string;
  status: 'ACTIVE' | 'LOCKED';
  roomId?: number | null;
  room?: string | null;
  checkInEarlyMinutes?: number;
  lateGraceMinutes?: number;
  checkOutEarlyMinutes?: number;
  checkOutLateMinutes?: number;
  totalSessions?: number;
  maxExcusedAbsences?: number;
  teacherId: number;
  teacherUsername: string;
  studentCount: number;
  sessionCount: number;
  createdAt: string;
}

export interface ClassroomAttendanceReportRow {
  stt: number;
  studentCode: string;
  fullName: string;
  className: string;
  totalSessions: number;
  completed: number;
  incomplete: number;
  excused: number;
  absent: number;
}

export interface ClassroomAttendanceReport {
  classroomId: number;
  classroomName: string;
  totalSessions: number;
  plannedSessions: number;
  maxExcusedAbsences: number;
  rows: ClassroomAttendanceReportRow[];
}

export interface ClassRoom extends ClassRoomSummary {
  students: ClassroomStudentItem[];
  sessions: AttendanceSessionSummary[];
}

export interface AttendanceDashboardSessionItem {
  id: number;
  classroomId: number;
  classroomName: string;
  title: string;
  status: 'ACTIVE' | 'LOCKED';
  room: string;
  date: string;
  startTime: string;
  endTime: string;
  stats: AttendanceStats;
}

export interface AttendanceDashboardSummary {
  date: string;
  totalClassrooms: number;
  activeClassrooms: number;
  totalStudentsInClasses: number;
  totalSessions: number;
  todaySessionsCount: number;
  todayStats: AttendanceStats;
  todaySessions: AttendanceDashboardSessionItem[];
  recentSessions: AttendanceDashboardSessionItem[];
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

export type OrderPaymentMethod = 'SMART_CARD_WALLET' | 'VIETQR_SEPAY' | 'CASH';

export interface PaymentMethodSettings {
  smartCardWallet: boolean;
  vietqrSepay: boolean;
  cash: boolean;
}

export interface PinResetRequestItem {
  id: number;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentClass: string;
  cardId: string;
  cardNumber: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote: string | null;
  processedBy: number | null;
  processedAt: string | null;
  createdAt: string;
}

export interface ProductCategoryItem {
  id: number;
  name: string;
  parentId: number | null;
  parentName?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  productCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductItem {
  id: number;
  categoryId: number;
  categoryName?: string;
  parentCategoryName?: string | null;
  name: string;
  price: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderItemRecord {
  id: number;
  orderCode: string;
  staffId: number;
  studentId: string | null;
  studentName?: string | null;
  totalAmount: number;
  description: string | null;
  status: 'PENDING' | 'PAID' | 'CANCELLED';
  paymentMethod?: OrderPaymentMethod;
  productId?: number | null;
  quantity?: number;
  vietqrRef?: string | null;
  vietqrTransferContent?: string | null;
  vietqrUrl?: string | null;
  vietqrBankId?: string | null;
  vietqrAccountNo?: string | null;
  vietqrAccountName?: string | null;
  paidAt?: string | null;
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
