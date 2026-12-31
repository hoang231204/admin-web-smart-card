import { DEFAULT_APPLET_AID, validateJavaCardAid } from '../utils/aid-validation';
import { pushToast } from '../utils/toast';
import type {
  AdminAccount,
  AdminDashboardData,
  AdminRoleItem,
  AttendanceDashboardSummary,
  AttendanceSessionDetail,
  AttendanceStats,
  AuditEvent,
  AuthUser,
  Card,
  CardStatus,
  ClassRoom,
  ClassRoomSummary,
  ClassStudentAttendance,
  FacultyItem,
  MajorItem,
  OrderItemRecord,
  PaginatedResult,
  RoomItem,
  Student,
  StudentClassItem,
  TeacherItem,
  Transaction,
  Wallet,
} from '../types/admin';

export { DEFAULT_APPLET_AID, validateJavaCardAid };

export const BACKEND_BASE_URL = (
  import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:3000'
).replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'ssc_admin_access_token';
const USER_STORAGE_KEY = 'ssc_admin_user';

export class BackendApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = 'BackendApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getAuthToken(): string | null {
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function getAuthUser(): AuthUser | null {
  const raw = window.localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: AuthUser): void {
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function clearAuthSession(): void {
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(USER_STORAGE_KEY);
}

export function hasPermission(user: AuthUser | null, permission: string): boolean {
  if (!user) return false;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(permission);
  }
  return user.role === 'ADMIN';
}

export async function fetchAdminMeApi(signal?: AbortSignal): Promise<AuthUser> {
  const raw = await requestBackend<
    Partial<AuthUser> & { userId?: number | string }
  >('/api/v1/admin/auth/me', {
    method: 'GET',
    signal,
  });
  const saved = getAuthUser();
  const me: AuthUser = {
    id: Number(raw.id ?? raw.userId ?? saved?.id ?? 0),
    username: raw.username ?? saved?.username ?? '',
    role: raw.role ?? saved?.role ?? 'OPERATOR',
    studentId: raw.studentId ?? saved?.studentId ?? null,
    ...(Array.isArray(raw.permissions) ? { permissions: raw.permissions } : {}),
  };
  const token = getAuthToken();
  if (token) {
    setAuthSession(token, me);
  }
  return me;
}

interface BackendEnvelope<T> {
  success: boolean;
  status?: number | string;
  data?: T;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
  message?: string;
}

export interface BackendFeedbackMeta {
  status: number | string;
  message?: string;
}

let lastBackendMeta: BackendFeedbackMeta | null = null;

export function consumeLastBackendMeta(): BackendFeedbackMeta | null {
  const meta = lastBackendMeta;
  lastBackendMeta = null;
  return meta;
}

export function notifyApiSuccess(fallbackMessage = 'Thao tác thành công.'): void {
  const meta = consumeLastBackendMeta();
  const message = meta?.message?.trim() ? meta.message.trim() : fallbackMessage;
  pushToast({
    type: 'success',
    status: meta?.status ?? 200,
    message,
  });
}

export const ACTION_FAILED_MESSAGE = 'Hành động thất bại. Vui lòng thử lại!';

export function notifyApiError(err: unknown, fallbackMessage = ACTION_FAILED_MESSAGE): void {
  if (err instanceof BackendApiError) {
    pushToast({
      type: 'error',
      status: err.status,
      message: ACTION_FAILED_MESSAGE,
    });
    return;
  }
  pushToast({
    type: 'error',
    message: fallbackMessage || ACTION_FAILED_MESSAGE,
  });
}

async function requestBackend<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (auth) {
    const token = getAuthToken();
    if (!token) {
      throw new BackendApiError(401, 'UNAUTHORIZED', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 20000);
  const onExternalAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  let response: Response;
  try {
    response = await fetch(`${BACKEND_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: timeoutController.signal,
    });
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new BackendApiError(
        408,
        'REQUEST_TIMEOUT',
        'Yêu cầu tới Backend bị quá thời gian chờ. Nếu đang thanh toán, hãy bấm "Kiểm tra trạng thái" thay vì thử lại ngay.',
      );
    }
    throw new BackendApiError(
      503,
      'BACKEND_UNAVAILABLE',
      `Không kết nối được tới Backend API (${BACKEND_BASE_URL}). Hãy kiểm tra server đang chạy.`,
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }

  const rawText = await response.text();
  let payload: BackendEnvelope<T> | null = null;
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as BackendEnvelope<T>;
    } catch {
      payload = null;
    }
  }

  if (response.status === 401 && auth) {
    clearAuthSession();
    window.dispatchEvent(new Event('ssc:auth-expired'));
  }

  if (!response.ok || !payload || payload.success !== true) {
    const errCode = payload?.error?.code ?? `HTTP_${response.status}`;
    const errMsg =
      payload?.error?.message ??
      payload?.message ??
      `Backend request failed (${response.status})`;
    throw new BackendApiError(response.status, errCode, errMsg, payload?.error?.details ?? null);
  }

  const dataMessage =
    payload.data &&
      typeof payload.data === 'object' &&
      'message' in payload.data &&
      typeof (payload.data as { message?: unknown }).message === 'string'
      ? (payload.data as { message: string }).message
      : undefined;

  lastBackendMeta = {
    status: payload.status ?? response.status,
    message: payload.message ?? dataMessage,
  };

  return payload.data as T;
}

interface RawQueryPaginationResponse<T> {
  [key: string]: unknown;
  data?: T[];
  total?: number;
  from?: number;
  to?: number;
  per_page?: number;
  current_page?: number;
  last_page?: number;
  success?: boolean;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
  message?: string;
}

async function requestPaginatedBackend<T>(
  path: string,
  modelName: string,
  signal?: AbortSignal,
): Promise<PaginatedResult<T>> {
  const token = getAuthToken();
  if (!token) {
    throw new BackendApiError(
      401,
      'UNAUTHORIZED',
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    );
  }

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 20000);
  const onExternalAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  let response: Response;
  try {
    response = await fetch(`${BACKEND_BASE_URL}${path}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal: timeoutController.signal,
    });
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new BackendApiError(408, 'REQUEST_TIMEOUT', 'Yêu cầu tải dữ liệu bị quá thời gian chờ.');
    }
    throw new BackendApiError(
      503,
      'BACKEND_UNAVAILABLE',
      `Không kết nối được tới Backend API (${BACKEND_BASE_URL}). Hãy kiểm tra server đang chạy.`,
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }

  const rawText = await response.text();
  let payload: RawQueryPaginationResponse<T> | null = null;
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as RawQueryPaginationResponse<T>;
    } catch {
      payload = null;
    }
  }

  if (response.status === 401) {
    clearAuthSession();
    window.dispatchEvent(new Event('ssc:auth-expired'));
  }

  if (!response.ok || !payload || payload.success === false) {
    const errCode = payload?.error?.code ?? `HTTP_${response.status}`;
    const errMsg =
      payload?.error?.message ??
      payload?.message ??
      `Backend request failed (${response.status})`;
    throw new BackendApiError(response.status, errCode, errMsg, payload?.error?.details ?? null);
  }

  const namedList = Array.isArray(payload[modelName]) ? (payload[modelName] as T[]) : null;
  const dataList = Array.isArray(payload.data) ? payload.data : null;
  const items = namedList && namedList.length > 0 ? namedList : (dataList ?? namedList ?? []);

  const total = Number(payload.total ?? items.length);
  const perPage = Number(payload.per_page ?? Math.max(items.length, 1));
  const currentPage = Number(payload.current_page ?? 1);
  const lastPage = Number(payload.last_page ?? 1);
  const from = Number(payload.from ?? (items.length > 0 ? 1 : 0));
  const to = Number(payload.to ?? items.length);

  return {
    items,
    meta: { total, from, to, perPage, currentPage, lastPage },
  };
}

export async function listOrdersApi(
  params: {
    page?: number;
    perPage?: number;
    search?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    sort?: string;
  } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<OrderItemRecord>> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.perPage) qs.set('per_page', String(params.perPage));
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params.fromDate) qs.set('fromDate', params.fromDate);
  if (params.toDate) qs.set('toDate', params.toDate);
  if (params.sort && params.sort !== 'default') qs.set('sort', params.sort);

  const query = qs.toString();
  return requestPaginatedBackend<OrderItemRecord>(
    `/api/v1/admin/orders${query ? `?${query}` : ''}`,
    'orders',
    signal,
  );
}

export async function createOrderApi(payload: {
  studentId?: string | null;
  amount?: number;
  productId?: number | null;
  quantity?: number;
  items?: Array<{ productId: number; quantity: number }>;
  paymentMethod?: import('../types/admin').OrderPaymentMethod;
  description?: string;
}): Promise<OrderItemRecord> {
  return requestBackend<OrderItemRecord>('/api/v1/admin/orders', {
    method: 'POST',
    body: payload,
  });
}

export async function getOrderDetailApi(
  orderId: number,
  signal?: AbortSignal,
): Promise<OrderItemRecord> {
  return requestBackend<OrderItemRecord>(`/api/v1/admin/orders/${orderId}`, {
    method: 'GET',
    signal,
  });
}

export async function updateOrderPaymentMethodApi(
  orderId: number,
  paymentMethod: import('../types/admin').OrderPaymentMethod,
): Promise<OrderItemRecord> {
  return requestBackend<OrderItemRecord>(`/api/v1/admin/orders/${orderId}/payment-method`, {
    method: 'PATCH',
    body: { paymentMethod },
  });
}

export async function confirmCashOrderApi(orderId: number): Promise<OrderItemRecord> {
  return requestBackend<OrderItemRecord>(`/api/v1/admin/orders/${orderId}/confirm-cash`, {
    method: 'POST',
  });
}

// ============================================================
// PIN Reset Requests (Forgot PIN Approval + Email)
// ============================================================

export async function listPinResetRequestsApi(
  params?: { status?: string },
  signal?: AbortSignal,
): Promise<{ pendingCount: number; items: import('../types/admin').PinResetRequestItem[] }> {
  const qs = new URLSearchParams();
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return requestBackend(`/api/v1/admin/pin-reset-requests${query}`, { method: 'GET', signal });
}

export async function approvePinResetRequestApi(
  requestId: number,
  payload: { newPin?: string; adminNote?: string },
): Promise<{
  id: number;
  status: 'APPROVED';
  tempPin: string;
  emailSent: boolean;
  emailReason: string | null;
  studentEmail: string;
}> {
  return requestBackend(`/api/v1/admin/pin-reset-requests/${requestId}/approve`, {
    method: 'POST',
    body: payload,
  });
}

export async function rejectPinResetRequestApi(
  requestId: number,
  payload: { adminNote: string },
): Promise<{
  id: number;
  status: 'REJECTED';
  adminNote: string;
  emailSent: boolean;
  emailReason: string | null;
  studentEmail: string;
}> {
  return requestBackend(`/api/v1/admin/pin-reset-requests/${requestId}/reject`, {
    method: 'POST',
    body: payload,
  });
}

// ============================================================
// System Settings (Payment Methods)
// ============================================================

export async function getPaymentMethodSettingsApi(
  signal?: AbortSignal,
): Promise<import('../types/admin').PaymentMethodSettings> {
  return requestBackend('/api/v1/admin/settings/payment-methods', {
    method: 'GET',
    signal,
  });
}

export async function updatePaymentMethodSettingsApi(
  payload: import('../types/admin').PaymentMethodSettings,
): Promise<import('../types/admin').PaymentMethodSettings> {
  return requestBackend('/api/v1/admin/settings/payment-methods', {
    method: 'PUT',
    body: payload,
  });
}

// ============================================================
// Product Categories (Parent-Child) & Products
// ============================================================

export async function listProductCategoriesApi(
  params?: { status?: 'ACTIVE' | 'INACTIVE' },
  signal?: AbortSignal,
): Promise<import('../types/admin').ProductCategoryItem[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestBackend(`/api/v1/admin/product-categories${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function createProductCategoryApi(payload: {
  name: string;
  parentId?: number | null;
  status?: 'ACTIVE' | 'INACTIVE';
}): Promise<import('../types/admin').ProductCategoryItem> {
  return requestBackend('/api/v1/admin/product-categories', {
    method: 'POST',
    body: payload,
  });
}

export async function updateProductCategoryApi(
  id: number,
  payload: {
    name?: string;
    parentId?: number | null;
    status?: 'ACTIVE' | 'INACTIVE';
  },
): Promise<import('../types/admin').ProductCategoryItem> {
  return requestBackend(`/api/v1/admin/product-categories/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function deleteProductCategoryApi(id: number): Promise<{ deleted: boolean }> {
  return requestBackend(`/api/v1/admin/product-categories/${id}`, {
    method: 'DELETE',
  });
}

export async function listProductsApi(
  params?: { categoryId?: number; status?: 'ACTIVE' | 'INACTIVE'; search?: string },
  signal?: AbortSignal,
): Promise<import('../types/admin').ProductItem[]> {
  const qs = new URLSearchParams();
  if (params?.categoryId) qs.set('categoryId', String(params.categoryId));
  if (params?.status) qs.set('status', params.status);
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestBackend(`/api/v1/admin/products${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function createProductApi(payload: {
  categoryId: number;
  name: string;
  price: number;
  status?: 'ACTIVE' | 'INACTIVE';
}): Promise<import('../types/admin').ProductItem> {
  return requestBackend('/api/v1/admin/products', {
    method: 'POST',
    body: payload,
  });
}

export async function updateProductApi(
  id: number,
  payload: {
    categoryId?: number;
    name?: string;
    price?: number;
    status?: 'ACTIVE' | 'INACTIVE';
  },
): Promise<import('../types/admin').ProductItem> {
  return requestBackend(`/api/v1/admin/products/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function deleteProductApi(id: number): Promise<{ deleted: boolean }> {
  return requestBackend(`/api/v1/admin/products/${id}`, {
    method: 'DELETE',
  });
}

export async function listTransactionsPaginatedApi(
  params: {
    page?: number;
    limit?: number;
    txType?: string;
    fromDate?: string;
    toDate?: string;
  } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<BackendTransaction>> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.txType && params.txType !== 'ALL') qs.set('txType', params.txType);
  if (params.fromDate) qs.set('fromDate', params.fromDate);
  if (params.toDate) qs.set('toDate', params.toDate);

  const query = qs.toString();
  const res = await requestBackend<{
    items: BackendTransaction[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }>(`/api/v1/admin/transactions${query ? `?${query}` : ''}`, { signal });

  const items = res.items ?? [];
  const total = Number(res.pagination?.total ?? items.length);
  const perPage = Number(res.pagination?.limit ?? 20);
  const currentPage = Number(res.pagination?.page ?? 1);
  const lastPage = Math.max(1, Number(res.pagination?.totalPages ?? 1));
  const from = total === 0 ? 0 : (currentPage - 1) * perPage + 1;
  const to = total === 0 ? 0 : Math.min(from + items.length - 1, total);

  return {
    items,
    meta: { total, from, to, perPage, currentPage, lastPage },
  };
}

export async function loginAdmin(
  username: string,
  password: string,
): Promise<{ accessToken: string; user: AuthUser }> {
  const data = await requestBackend<{ accessToken: string; user: AuthUser }>(
    '/api/v1/admin/auth/login',
    {
      method: 'POST',
      auth: false,
      body: { username: username.trim(), password },
    },
  );
  if (data.user.role === 'STUDENT') {
    throw new BackendApiError(
      403,
      'FORBIDDEN',
      'Tài khoản này không có quyền truy cập trang quản trị.',
    );
  }
  setAuthSession(data.accessToken, data.user);
  return data;
}

export async function listAdminAccountsApi(): Promise<AdminAccount[]> {
  return requestBackend<AdminAccount[]>('/api/v1/admin/users', { method: 'GET' });
}

export async function createAdminAccountApi(payload: {
  username: string;
  password: string;
  role: string;
}): Promise<AdminAccount> {
  return requestBackend<AdminAccount>('/api/v1/admin/users', {
    method: 'POST',
    body: payload,
  });
}

export async function updateAdminAccountApi(
  id: number,
  payload: {
    role: string;
    password?: string;
  },
): Promise<AdminAccount> {
  return requestBackend<AdminAccount>(`/api/v1/admin/users/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function updateAdminAccountStatusApi(
  id: number,
  isActive: boolean,
): Promise<AdminAccount> {
  return requestBackend<AdminAccount>(`/api/v1/admin/users/${id}/status`, {
    method: 'PATCH',
    body: { isActive },
  });
}

export async function deleteAdminAccountApi(id: number): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/users/${id}`, {
    method: 'DELETE',
  });
}

// ============================================================
// ATTENDANCE / CLASSROOMS APIs (TEACHER & ADMIN)
// ============================================================

export interface AttendanceStudentUploadInput {
  studentCode: string;
  fullName: string;
  className?: string | null;
  cardNumber?: string | null;
}

export async function getAttendanceDashboardSummaryApi(
  date?: string,
  signal?: AbortSignal,
): Promise<AttendanceDashboardSummary> {
  const suffix = date?.trim() ? `?date=${encodeURIComponent(date.trim())}` : '';
  return requestBackend<AttendanceDashboardSummary>(`/api/v1/admin/attendance/summary${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function listClassroomsApi(
  params: { search?: string } = {},
  signal?: AbortSignal,
): Promise<ClassRoomSummary[]> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestBackend<ClassRoomSummary[]>(`/api/v1/admin/attendance/classrooms${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function createClassroomApi(payload: {
  name: string;
  teacherId?: number | null;
  roomId?: number | null;
  room?: string | null;
  checkInEarlyMinutes?: number;
  lateGraceMinutes?: number;
  checkOutEarlyMinutes?: number;
  checkOutLateMinutes?: number;
  totalSessions?: number;
  maxExcusedAbsences?: number;
  students: AttendanceStudentUploadInput[];
}): Promise<ClassRoom> {
  return requestBackend<ClassRoom>('/api/v1/admin/attendance/classrooms', {
    method: 'POST',
    body: payload,
  });
}

export async function getClassroomDetailApi(
  classroomId: number,
  signal?: AbortSignal,
): Promise<ClassRoom> {
  return requestBackend<ClassRoom>(`/api/v1/admin/attendance/classrooms/${classroomId}`, {
    method: 'GET',
    signal,
  });
}

export async function getClassroomAttendanceReportApi(
  classroomId: number,
  signal?: AbortSignal,
): Promise<import('../types/admin').ClassroomAttendanceReport> {
  return requestBackend(`/api/v1/admin/attendance/classrooms/${classroomId}/report`, {
    method: 'GET',
    signal,
  });
}

export async function importClassroomStudentsApi(
  classroomId: number,
  students: AttendanceStudentUploadInput[],
): Promise<{
  addedCount: number;
  skippedCount: number;
  classroom: ClassRoom;
}> {
  return requestBackend(`/api/v1/admin/attendance/classrooms/${classroomId}/students/import`, {
    method: 'POST',
    body: { students },
  });
}

export async function updateClassroomApi(
  classroomId: number,
  payload: {
    name: string;
    teacherId?: number | null;
    roomId?: number | null;
    room?: string | null;
    checkInEarlyMinutes?: number;
    lateGraceMinutes?: number;
    checkOutEarlyMinutes?: number;
    checkOutLateMinutes?: number;
    totalSessions?: number;
    maxExcusedAbsences?: number;
  },
): Promise<ClassRoom> {
  return requestBackend<ClassRoom>(`/api/v1/admin/attendance/classrooms/${classroomId}`, {
    method: 'PUT',
    body: payload,
  });
}

// ============================================================
// Teachers & Rooms Management APIs
// ============================================================

export async function listTeachersApi(params?: {
  search?: string;
  status?: string;
}, signal?: AbortSignal): Promise<TeacherItem[]> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestBackend<TeacherItem[]>(`/api/v1/admin/teachers${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function createTeacherApi(payload: {
  teacherCode?: string;
  fullName: string;
  username?: string;
  password?: string;
  email?: string | null;
  phone?: string | null;
  department?: string | null;
}): Promise<TeacherItem> {
  return requestBackend<TeacherItem>('/api/v1/admin/teachers', {
    method: 'POST',
    body: payload,
  });
}

export async function updateTeacherApi(
  userIdOrId: number,
  payload: {
    teacherCode?: string;
    fullName?: string;
    email?: string | null;
    phone?: string | null;
    department?: string | null;
    password?: string;
  },
): Promise<TeacherItem> {
  return requestBackend<TeacherItem>(`/api/v1/admin/teachers/${userIdOrId}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function updateTeacherStatusApi(
  userIdOrId: number,
  status: 'ACTIVE' | 'LOCKED',
): Promise<{ userId: number; status: 'ACTIVE' | 'LOCKED' }> {
  return requestBackend(`/api/v1/admin/teachers/${userIdOrId}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export async function deleteTeacherApi(userIdOrId: number): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/teachers/${userIdOrId}`, {
    method: 'DELETE',
  });
}

export async function listRoomsApi(params?: {
  search?: string;
  status?: string;
}, signal?: AbortSignal): Promise<RoomItem[]> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestBackend<RoomItem[]>(`/api/v1/admin/rooms${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function createRoomApi(payload: {
  code: string;
  name: string;
  building?: string | null;
  capacity?: number;
}): Promise<RoomItem> {
  return requestBackend<RoomItem>('/api/v1/admin/rooms', {
    method: 'POST',
    body: payload,
  });
}

export async function updateRoomApi(
  roomId: number,
  payload: {
    code?: string;
    name?: string;
    building?: string | null;
    capacity?: number;
  },
): Promise<RoomItem> {
  return requestBackend<RoomItem>(`/api/v1/admin/rooms/${roomId}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function updateRoomStatusApi(
  roomId: number,
  status: 'ACTIVE' | 'LOCKED',
): Promise<{ id: number; status: 'ACTIVE' | 'LOCKED' }> {
  return requestBackend(`/api/v1/admin/rooms/${roomId}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export async function deleteRoomApi(roomId: number): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/rooms/${roomId}`, {
    method: 'DELETE',
  });
}

// ============================================================
// Faculties -> Majors -> Student Classes APIs
// ============================================================

export async function listFacultiesApi(
  params?: { search?: string; status?: string },
  signal?: AbortSignal,
): Promise<FacultyItem[]> {
  const qs = new URLSearchParams();
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return requestBackend<FacultyItem[]>(`/api/v1/admin/faculties${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function createFacultyApi(payload: {
  code: string;
  name: string;
}): Promise<FacultyItem> {
  return requestBackend<FacultyItem>('/api/v1/admin/faculties', {
    method: 'POST',
    body: payload,
  });
}

export async function updateFacultyApi(
  id: number,
  payload: { code?: string; name?: string },
): Promise<FacultyItem> {
  return requestBackend<FacultyItem>(`/api/v1/admin/faculties/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function updateFacultyStatusApi(
  id: number,
  status: 'ACTIVE' | 'LOCKED',
): Promise<{ id: number; status: 'ACTIVE' | 'LOCKED' }> {
  return requestBackend(`/api/v1/admin/faculties/${id}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export async function deleteFacultyApi(id: number): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/faculties/${id}`, {
    method: 'DELETE',
  });
}

export async function createMajorApi(facultyId: number, name: string): Promise<MajorItem> {
  return requestBackend<MajorItem>(`/api/v1/admin/faculties/${facultyId}/majors`, {
    method: 'POST',
    body: { name },
  });
}

export async function updateMajorApi(majorId: number, name: string): Promise<MajorItem> {
  return requestBackend<MajorItem>(`/api/v1/admin/faculties/majors/${majorId}`, {
    method: 'PUT',
    body: { name },
  });
}

export async function deleteMajorApi(majorId: number): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/faculties/majors/${majorId}`, {
    method: 'DELETE',
  });
}

export async function createStudentClassApi(
  majorId: number,
  name: string,
): Promise<StudentClassItem> {
  return requestBackend<StudentClassItem>(`/api/v1/admin/faculties/majors/${majorId}/classes`, {
    method: 'POST',
    body: { name },
  });
}

export async function updateStudentClassApi(
  classId: number,
  name: string,
): Promise<StudentClassItem> {
  return requestBackend<StudentClassItem>(`/api/v1/admin/faculties/classes/${classId}`, {
    method: 'PUT',
    body: { name },
  });
}

export async function deleteStudentClassApi(classId: number): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/faculties/classes/${classId}`, {
    method: 'DELETE',
  });
}

export async function updateClassroomStatusApi(
  classroomId: number,
  status: 'ACTIVE' | 'LOCKED',
): Promise<ClassRoom> {
  return requestBackend<ClassRoom>(`/api/v1/admin/attendance/classrooms/${classroomId}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export async function deleteClassroomApi(classroomId: number): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/attendance/classrooms/${classroomId}`, {
    method: 'DELETE',
  });
}

export async function createAttendanceSessionApi(
  classroomId: number,
  payload: {
    title?: string;
    room: string;
    date: string;
    startTime: string;
    endTime: string;
    checkInEarlyMinutes?: number;
    lateGraceMinutes?: number;
    checkOutEarlyMinutes?: number;
    checkOutLateMinutes?: number;
    enforceTimeWindow?: boolean;
  },
): Promise<AttendanceSessionDetail> {
  return requestBackend<AttendanceSessionDetail>(
    `/api/v1/admin/attendance/classrooms/${classroomId}/sessions`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export async function getAttendanceSessionDetailApi(
  sessionId: number,
  signal?: AbortSignal,
): Promise<AttendanceSessionDetail> {
  return requestBackend<AttendanceSessionDetail>(`/api/v1/admin/attendance/sessions/${sessionId}`, {
    method: 'GET',
    signal,
  });
}

export async function tapSessionAttendanceApi(
  sessionId: number,
  payload: {
    phase: 'CHECK_IN' | 'CHECK_OUT';
    studentCode?: string;
    cardId?: string;
    cardNumber?: string;
    tapTime?: string;
  },
): Promise<{
  record: ClassStudentAttendance;
  cardVerifiedByChip: boolean;
  stats: AttendanceStats;
}> {
  return requestBackend(`/api/v1/admin/attendance/sessions/${sessionId}/tap`, {
    method: 'POST',
    body: payload,
  });
}

export async function setStudentSessionExcusedApi(
  sessionId: number,
  studentCode: string,
  excused: boolean,
): Promise<{
  record: ClassStudentAttendance;
  stats: AttendanceStats;
}> {
  return requestBackend(
    `/api/v1/admin/attendance/sessions/${sessionId}/students/${encodeURIComponent(studentCode)}/excuse`,
    {
      method: 'PATCH',
      body: { excused },
    },
  );
}

export async function updateAttendanceSessionApi(
  sessionId: number,
  payload: {
    title?: string;
    room?: string;
    date?: string;
    startTime?: string;
    endTime?: string;
    checkInEarlyMinutes?: number;
    lateGraceMinutes?: number;
    checkOutEarlyMinutes?: number;
    checkOutLateMinutes?: number;
    enforceTimeWindow?: boolean;
  },
): Promise<AttendanceSessionDetail> {
  return requestBackend<AttendanceSessionDetail>(`/api/v1/admin/attendance/sessions/${sessionId}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function updateAttendanceSessionStatusApi(
  sessionId: number,
  status: 'ACTIVE' | 'LOCKED',
): Promise<AttendanceSessionDetail> {
  return requestBackend<AttendanceSessionDetail>(
    `/api/v1/admin/attendance/sessions/${sessionId}/status`,
    {
      method: 'PATCH',
      body: { status },
    },
  );
}

export async function deleteAttendanceSessionApi(
  sessionId: number,
): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(`/api/v1/admin/attendance/sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

export async function listRolesApi(): Promise<AdminRoleItem[]> {
  return requestBackend<AdminRoleItem[]>('/api/v1/admin/roles', { method: 'GET' });
}

export async function getRoleCreateMetaApi(): Promise<{ availablePermissions: string[] }> {
  return requestBackend<{ availablePermissions: string[] }>('/api/v1/admin/roles/create', {
    method: 'GET',
  });
}

export async function createRoleApi(payload: {
  title: string;
  description?: string;
  permissions?: string[];
}): Promise<AdminRoleItem> {
  return requestBackend<AdminRoleItem>('/api/v1/admin/roles/create', {
    method: 'POST',
    body: payload,
  });
}

export async function updateRoleApi(
  id: number,
  payload: { title?: string; description?: string },
): Promise<AdminRoleItem> {
  return requestBackend<AdminRoleItem>(`/api/v1/admin/roles/edit/${id}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function deleteRoleApi(id: number): Promise<{ id: number; deleted: boolean }> {
  return requestBackend<{ id: number; deleted: boolean }>(`/api/v1/admin/roles/delete/${id}`, {
    method: 'DELETE',
  });
}

export async function getRolePermissionsApi(): Promise<AdminRoleItem[]> {
  return requestBackend<AdminRoleItem[]>('/api/v1/admin/roles/permissions', {
    method: 'GET',
  });
}

export async function updateRolePermissionsApi(
  permissions: Array<{ id: number; permissions: string[] }>,
): Promise<void> {
  await requestBackend<void>('/api/v1/admin/roles/permissions', {
    method: 'PATCH',
    body: { permissions },
  });
}

export async function updateStudentStatusApi(
  studentId: string,
  status: 'ACTIVE' | 'SUSPENDED',
): Promise<BackendStudent> {
  return requestBackend<BackendStudent>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}/status`,
    {
      method: 'PATCH',
      body: { status },
    },
  );
}

export async function resetStudentPasswordApi(
  studentId: string,
  newPassword: string,
): Promise<{ studentId: string; username: string }> {
  return requestBackend<{ studentId: string; username: string }>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}/password`,
    {
      method: 'PATCH',
      body: { newPassword },
    },
  );
}

export async function deleteStudentApi(studentId: string): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(
    `/api/v1/admin/students/${encodeURIComponent(studentId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function deleteCardApi(cardId: string): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(
    `/api/v1/admin/cards/${encodeURIComponent(cardId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function updateWalletStatusApi(
  walletId: string,
  status: 'ACTIVE' | 'SUSPENDED',
): Promise<BackendWallet> {
  return requestBackend<BackendWallet>(
    `/api/v1/admin/wallets/${encodeURIComponent(walletId)}/status`,
    {
      method: 'PATCH',
      body: { status },
    },
  );
}

export async function deleteWalletApi(walletId: string): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(
    `/api/v1/admin/wallets/${encodeURIComponent(walletId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function deleteTransactionApi(txId: string): Promise<{ deleted: boolean }> {
  return requestBackend<{ deleted: boolean }>(
    `/api/v1/admin/transactions/${encodeURIComponent(txId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function deleteAuditLogApi(logId: string): Promise<{ deleted: boolean }> {
  const numericId = logId.replace(/^apdu-/, '');
  return requestBackend<{ deleted: boolean }>(
    `/api/v1/admin/apdu-logs/${encodeURIComponent(numericId)}`,
    {
      method: 'DELETE',
    },
  );
}

export interface BackendStudent {
  studentId: string;
  userId: number;
  username?: string;
  fullName: string;
  dateOfBirth?: string;
  email: string;
  phone?: string;
  hometown?: string;
  permanentAddress?: string;
  fatherName?: string;
  fatherPhone?: string;
  motherName?: string;
  motherPhone?: string;
  faculty: string;
  major: string;
  className: string;
  academicYear: string;
  photoBase64?: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'GRADUATED';
  createdAt: string;
  updatedAt?: string;
}

export interface BackendCard {
  cardId: string;
  cardNumber?: string;
  studentId: string;
  appletAid: string;
  publicKeyHex: string | null;
  lastCounter: number;
  cardStatus: 'INIT' | 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'REVOKED';
  pinBlocked: boolean;
  pinAttemptsRemaining: number;
  mustChangePin?: boolean;
  profileSyncStatus?: string;
  simulatorSessionId: string | null;
  simulatorStatus: string | null;
  sessionExpiresAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface BackendWallet {
  id: number;
  studentId: string;
  balance: number;
  currency: 'VND';
  status: string;
  updatedAt: string;
}

export interface BackendTransaction {
  id: number;
  txCode: string;
  studentId: string;
  cardId: string | null;
  orderId: number | null;
  actorUserId: number;
  txType: 'TOP_UP' | 'PAYMENT';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  cardCounter: number | null;
  verifyStatus: string;
  failureReason: string | null;
  createdAt: string;
}

export interface BackendApduLog {
  id: number;
  sessionId: string;
  cardId: string | null;
  commandName: string;
  commandHexMasked: string;
  statusWord: string;
  executionTimeMs: number | null;
  createdAt: string;
}

export async function createStudentApi(payload: {
  studentCode?: string;
  facultyCode?: string;
  fullName: string;
  dateOfBirth?: string;
  email: string;
  phone?: string;
  hometown?: string;
  permanentAddress?: string;
  fatherName?: string;
  fatherPhone?: string;
  motherName?: string;
  motherPhone?: string;
  faculty: string;
  major: string;
  className: string;
  academicYear: string;
  photoBase64?: string | null;
}): Promise<BackendStudent> {
  return requestBackend<BackendStudent>('/api/v1/admin/students', {
    method: 'POST',
    body: {
      ...(payload.studentCode?.trim() ? { studentId: payload.studentCode.trim() } : {}),
      ...payload,
    },
  });
}

export async function updateStudentApi(
  studentId: string,
  payload: {
    fullName: string;
    email: string;
    phone?: string;
    hometown?: string;
    permanentAddress?: string;
    fatherName?: string;
    fatherPhone?: string;
    motherName?: string;
    motherPhone?: string;
    faculty: string;
    major: string;
    className: string;
    academicYear: string;
    photoBase64?: string | null;
  },
): Promise<BackendStudent> {
  return requestBackend<BackendStudent>(`/api/v1/admin/students/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function issueCardApi(payload: {
  studentId: string;
  initialPin?: string;
  appletAid?: string;
}): Promise<BackendCard & { profileSynced?: boolean; photoBytes?: number }> {
  return requestBackend<BackendCard & { profileSynced?: boolean; photoBytes?: number }>(
    '/api/v1/admin/cards/issue',
    {
      method: 'POST',
      body: payload,
    },
  );
}

export async function retryProvisionCardApi(
  cardId: string,
  payload?: { initialPin?: string },
): Promise<BackendCard & { profileSynced?: boolean; photoBytes?: number }> {
  return requestBackend<BackendCard & { profileSynced?: boolean; photoBytes?: number }>(
    `/api/v1/admin/cards/${encodeURIComponent(cardId)}/retry-provision`,
    {
      method: 'POST',
      body: payload ?? {},
    },
  );
}

export async function updateCardStatusApi(
  cardId: string,
  actionOrStatus: 'SUSPEND' | 'REACTIVATE' | 'REVOKE' | 'BLOCKED',
): Promise<BackendCard> {
  const body =
    actionOrStatus === 'BLOCKED'
      ? { status: 'BLOCKED' }
      : { action: actionOrStatus };
  return requestBackend<BackendCard>(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/status`, {
    method: 'PATCH',
    body,
  });
}

export async function scanCardApi(cardId: string): Promise<{
  cardId: string;
  studentId: string;
  sessionId: string;
  cardInfo: {
    protocolVersion: number;
    state: number;
    cardId: string;
    studentId: string;
    credentialVersion: number;
  };
  cardStatus: {
    state: number;
    pinBlocked: boolean;
    attemptsRemaining: number;
    pinValidated: boolean;
    keyInitialized: boolean;
    profileInitialized: boolean;
  };
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/scan`, {
    method: 'POST',
  });
}

export async function verifyCardPinApi(
  cardId: string,
  pin: string,
): Promise<{
  cardId: string;
  verified: boolean;
  attemptsRemaining: number;
  pinBlocked: boolean;
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/verify-pin`, {
    method: 'POST',
    body: { pin },
  });
}

export async function getCardPinStatusApi(cardId: string): Promise<{
  cardId: string;
  pinInitialized: boolean;
  pinValidated: boolean;
  attemptsRemaining: number;
  pinBlocked: boolean;
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/pin-status`, {
    method: 'GET',
  });
}

export async function resetCardApi(
  cardId: string,
  mode: 'RESET_CARD' | 'RECREATE' = 'RESET_CARD',
): Promise<{
  cardId: string;
  sessionId: string;
  resetMode: string;
  simulatorStatus: string;
  resetAt: string;
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/reset`, {
    method: 'POST',
    body: { mode },
  });
}

export async function resetCardPinApi(
  cardId: string,
  reason = 'FORGOT_PIN',
): Promise<{
  cardId: string;
  cardNumber: string;
  cardStatus: string;
  pinBlocked: boolean;
  pinAttemptsRemaining: number;
  mustChangePin: boolean;
  defaultPin: string;
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/reset-pin`, {
    method: 'POST',
    body: { reason },
  });
}

export async function terminateCardSessionApi(cardId: string): Promise<{
  cardId: string;
  sessionId: string;
  simulatorStatus: string;
  terminatedAt: string;
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/session`, {
    method: 'DELETE',
  });
}

export async function topUpWalletApi(
  studentId: string,
  amount: number,
  idempotencyKey?: string,
): Promise<{
  transactionId: number;
  txCode: string;
  idempotencyKey: string;
  studentId: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  idempotentReplay?: boolean;
}> {
  const key =
    idempotencyKey?.trim() ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `topup-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  return requestBackend('/api/v1/admin/wallets/top-up', {
    method: 'POST',
    body: { studentId, amount, idempotencyKey: key },
  });
}

export async function createVnpayDepositApi(
  studentId: string,
  amount: number,
): Promise<{
  txnRef: string;
  studentId: string;
  amount: number;
  status: string;
  paymentUrl: string;
  expiresAt: string;
}> {
  return requestBackend('/api/v1/payments/vnpay/create-deposit', {
    method: 'POST',
    body: { studentId, amount },
  });
}

export async function getVnpayDepositStatusApi(txnRef: string): Promise<{
  txnRef: string;
  studentId: string;
  amount: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'EXPIRED';
  vnpResponseCode?: string | null;
  vnpBankCode?: string | null;
}> {
  return requestBackend(`/api/v1/payments/vnpay/status/${encodeURIComponent(txnRef)}`, {
    method: 'GET',
  });
}

export async function initiateAdminPaymentApi(params: {
  orderId: number;
  cardId: string;
}): Promise<{
  paymentId: string;
  orderId: number;
  orderCode: string;
  cardId: string;
  amount: number;
  currency: string;
  challengeHex: string;
  expiresAtUnix: number;
  status: string;
}> {
  return requestBackend('/api/v1/admin/payments/initiate', {
    method: 'POST',
    body: params,
  });
}

export async function confirmAdminPaymentApi(params: {
  paymentId: string;
  pin: string;
  idempotencyKey?: string;
}): Promise<{
  transactionId: number;
  txCode: string;
  paymentId: string;
  orderId: number;
  orderCode: string;
  studentId: string;
  cardId: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  cardCounter: number;
  verifyStatus: string;
  orderStatus: string;
}> {
  const key =
    params.idempotencyKey?.trim() ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `pay-${Date.now()}`);
  return requestBackend('/api/v1/admin/payments/confirm', {
    method: 'POST',
    body: {
      paymentId: params.paymentId,
      pin: params.pin.trim(),
      idempotencyKey: key,
    },
  });
}

export async function getAdminPaymentStatusApi(paymentId: string): Promise<{
  paymentId: string;
  orderId: number;
  orderCode: string;
  cardId: string;
  studentId: string;
  amount: number;
  status: string;
  orderStatus: string;
  transaction: {
    txCode: string;
    balanceAfter: number;
    cardCounter: number | null;
    verifyStatus: string;
  } | null;
}> {
  return requestBackend(`/api/v1/admin/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
  });
}

export async function readCardOnChipApi(cardId: string): Promise<{
  cardId: string;
  cardNumber: string;
  cardState: string;
  studentId: string;
  mustChangePin: boolean;
  profileSyncStatus: string;
  profile: {
    studentCode: string;
    fullName: string;
    email: string;
    faculty: string;
    major: string;
    className: string;
    academicYear: string;
    dateOfBirth?: string;
  };
  photoBase64: string | null;
  photoBytes: number;
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/on-card`, {
    method: 'GET',
  });
}

export async function syncCardProfileApi(
  cardId: string,
  pin: string,
  profilePatch: Record<string, string | undefined>,
): Promise<{ cardId: string; studentId: string; profileSyncStatus: string }> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/profile`, {
    method: 'PUT',
    body: { pin: pin.trim(), ...profilePatch },
  });
}

export async function syncCardPhotoApi(
  cardId: string,
  pin: string,
  photoBase64: string | null,
): Promise<{ cardId: string; photoCleared: boolean; photoBytes: number }> {
  if (!photoBase64) {
    return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/photo`, {
      method: 'DELETE',
      body: { pin: pin.trim() },
    });
  }
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/photo`, {
    method: 'PUT',
    body: { pin: pin.trim(), photoBase64 },
  });
}

export async function reissueCardApi(
  oldCardId: string,
  reason: string,
): Promise<{
  oldCardId: string;
  oldCardNumber: string;
  oldCardStatus: string;
  newCard: BackendCard;
}> {
  return requestBackend(`/api/v1/admin/cards/${encodeURIComponent(oldCardId)}/reissue`, {
    method: 'POST',
    body: { reason },
  });
}

function mapCardStatus(status: BackendCard['cardStatus']): CardStatus {
  if (status === 'INIT') return 'PENDING';
  return status;
}

export async function loadAdminDashboardData(
  signal?: AbortSignal,
  currentUser?: AuthUser | null,
): Promise<AdminDashboardData> {
  const user = currentUser ?? getAuthUser();
  const ignoreForbidden = <T>(fallback: T) => (err: unknown): T => {
    if (err instanceof BackendApiError && err.status === 403) {
      return fallback;
    }
    throw err;
  };

  const [studentsRes, cardsRes, walletsRes, txRes, auditLogsRes] = await Promise.all([
    hasPermission(user, 'student_view')
      ? requestBackend<BackendStudent[]>('/api/v1/admin/students', { signal }).catch(
        ignoreForbidden<BackendStudent[]>([]),
      )
      : Promise.resolve([] as BackendStudent[]),
    hasPermission(user, 'card_view')
      ? requestBackend<BackendCard[]>('/api/v1/admin/cards', { signal }).catch(
        ignoreForbidden<BackendCard[]>([]),
      )
      : Promise.resolve([] as BackendCard[]),
    hasPermission(user, 'wallet_view')
      ? requestBackend<BackendWallet[]>('/api/v1/admin/wallets', { signal }).catch(
        ignoreForbidden<BackendWallet[]>([]),
      )
      : Promise.resolve([] as BackendWallet[]),
    hasPermission(user, 'transaction_view')
      ? requestBackend<{ items: BackendTransaction[] }>('/api/v1/admin/transactions?limit=100', {
        signal,
      }).catch(ignoreForbidden<{ items: BackendTransaction[] }>({ items: [] }))
      : Promise.resolve({ items: [] as BackendTransaction[] }),
    hasPermission(user, 'apdu_log_view')
      ? requestBackend<{
        items: Array<{
          id: number;
          actorUserId: number | null;
          actorUsername: string | null;
          actorRole: string | null;
          action: string;
          severity: 'INFO' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
          result: 'SUCCESS' | 'FAILED';
          studentId: string | null;
          cardId: string | null;
          description: string;
          createdAt: string;
        }>;
      }>('/api/v1/admin/audit-logs?limit=200', { signal }).catch(() => ({ items: [] }))
      : Promise.resolve({ items: [] }),
  ]);

  const students: Student[] = studentsRes.map((s) => ({
    id: s.studentId,
    userId: String(s.userId),
    studentCode: s.studentId,
    fullName: s.fullName,
    dateOfBirth: s.dateOfBirth ?? '',
    email: s.email || `${s.studentId.toLowerCase()}@university.edu.vn`,
    phone: s.phone ?? '',
    hometown: s.hometown ?? '',
    permanentAddress: s.permanentAddress ?? '',
    fatherName: s.fatherName ?? '',
    fatherPhone: s.fatherPhone ?? '',
    motherName: s.motherName ?? '',
    motherPhone: s.motherPhone ?? '',
    faculty: s.faculty || 'Chưa cập nhật',
    major: s.major || 'Chưa cập nhật',
    className: s.className || 'Chưa cập nhật',
    academicYear: s.academicYear || '—',
    photoBase64: s.photoBase64 ?? null,
    status: s.status ?? 'ACTIVE',
    createdAt: s.createdAt ?? new Date().toISOString(),
  }));

  const latestActiveCardByStudent = new Set<string>();
  const cards: Card[] = cardsRes.map((c) => {
    const status = mapCardStatus(c.cardStatus);
    const isCurrent = status !== 'REVOKED' && !latestActiveCardByStudent.has(c.studentId);
    if (isCurrent) {
      latestActiveCardByStudent.add(c.studentId);
    }
    return {
      id: c.cardId,
      studentId: c.studentId,
      cardNumber: c.cardNumber || `SSC-${c.cardId.slice(0, 8).toUpperCase()}`,
      cardSerial: c.cardId,
      cardType: 'JAVACARD',
      status,
      issuedAt: c.createdAt ?? new Date().toISOString(),
      activatedAt: status === 'ACTIVE' ? (c.updatedAt ?? c.createdAt) : null,
      isCurrent,
      appletAid: c.appletAid,
      pinBlocked: c.pinBlocked,
      pinAttemptsRemaining: c.pinAttemptsRemaining,
      mustChangePin: c.mustChangePin,
      profileSyncStatus: c.profileSyncStatus,
      lastCounter: c.lastCounter,
      simulatorStatus: c.simulatorStatus,
    };
  });

  const wallets: Wallet[] = walletsRes.map((w) => ({
    id: String(w.id),
    studentId: w.studentId,
    currency: 'VND',
    status: w.status ?? 'ACTIVE',
    balance: String(w.balance ?? 0),
  }));

  const walletIdByStudent = new Map(wallets.map((w) => [w.studentId, w.id]));

  const transactions: Transaction[] = (txRes.items ?? []).map((tx) => ({
    id: tx.txCode || String(tx.id),
    studentId: tx.studentId,
    cardId: tx.cardId,
    walletId: walletIdByStudent.get(tx.studentId) ?? '',
    type: tx.txType,
    amount: String(tx.amount),
    currency: 'VND',
    direction: tx.txType === 'TOP_UP' ? 'CREDIT' : 'DEBIT',
    status: tx.verifyStatus === 'FAILED' || tx.failureReason ? 'FAILED' : 'COMPLETED',
    description:
      tx.txType === 'TOP_UP'
        ? 'Nạp tiền vào ví'
        : tx.orderId
          ? 'Thanh toán đơn'
          : 'Thanh toán thẻ',
    createdAt: tx.createdAt ?? new Date().toISOString(),
  }));

  const auditEvents: AuditEvent[] = (auditLogsRes.items ?? [])
    .map((item) => ({
      id: `audit-${item.id}`,
      actorUserId: item.actorUsername ?? (item.actorUserId ? String(item.actorUserId) : 'system'),
      actorRole: item.actorRole ?? null,
      studentId: item.studentId ?? '',
      cardId: item.cardId ?? '',
      action: item.action,
      severity: item.severity ?? 'INFO',
      result: item.result ?? 'SUCCESS',
      createdAt: item.createdAt,
      description: item.description,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    syncedAt: new Date().toISOString(),
    users: user
      ? [
        {
          id: String(user.id),
          email: `${user.username}@smartcard.local`,
          fullName: user.username,
          status: 'ACTIVE',
          role: user.role,
          permissions:
            user.role === 'ADMIN'
              ? ['STUDENTS_RW', 'CARDS_ISSUE', 'WALLETS_TOPUP', 'APDU_LOGS']
              : ['ORDERS_CREATE', 'CARDS_SCAN', 'PAYMENTS'],
        },
      ]
      : [],
    students,
    wallets,
    cards,
    transactions,
    auditEvents,
  };
}
