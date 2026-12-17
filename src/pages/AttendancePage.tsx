import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import type {
  AttendanceCheckInStatus,
  AttendanceSessionDetail,
  AttendanceSessionSummary,
  AuthUser,
  ClassRoom,
  ClassRoomSummary,
  RoomItem,
  TeacherItem,
} from '../types/admin';
import {
  ACTION_FAILED_MESSAGE,
  BackendApiError,
  createAttendanceSessionApi,
  createClassroomApi,
  deleteAttendanceSessionApi,
  deleteClassroomApi,
  getAttendanceSessionDetailApi,
  getClassroomAttendanceReportApi,
  getClassroomDetailApi,
  importClassroomStudentsApi,
  listClassroomsApi,
  listRoomsApi,
  listTeachersApi,
  notifyApiError,
  notifyApiSuccess,
  setStudentSessionExcusedApi,
  updateAttendanceSessionApi,
  updateAttendanceSessionStatusApi,
  updateClassroomApi,
  updateClassroomStatusApi,
  type AttendanceStudentUploadInput,
} from '../services/api';
import { formatDate } from '../utils/format';
import { pushToast } from '../utils/toast';
import { Badge } from '../components/Badge';
import { BulkActionBar, type BulkAction } from '../components/BulkActionBar';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';
import { Pager } from '../components/Pager';
import { RowActions } from '../components/RowActions';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function toPhotoSrc(photoBase64?: string | null): string | null {
  const trimmed = photoBase64?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  return `data:image/jpeg;base64,${trimmed}`;
}

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number(n));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function normalizeColKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

async function parseStudentsFromExcelFile(file: File): Promise<AttendanceStudentUploadInput[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File Excel không có sheet dữ liệu nào.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  if (rawRows.length === 0) {
    throw new Error('File Excel trống, không tìm thấy dòng sinh viên nào.');
  }

  const parsed: AttendanceStudentUploadInput[] = [];
  const seenCodes = new Set<string>();

  for (const row of rawRows) {
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      normalized[normalizeColKey(k)] = String(v ?? '').trim();
    }

    const studentCode =
      normalized.masv ||
      normalized.masinhvien ||
      normalized.studentcode ||
      normalized.studentid ||
      normalized.mssv ||
      '';
    const fullName =
      normalized.hoten ||
      normalized.hovaten ||
      normalized.fullname ||
      normalized.ten ||
      normalized.name ||
      '';
    const className =
      normalized.lophanhchinh ||
      normalized.lop ||
      normalized.classname ||
      '';
    const cardNumber =
      normalized.sothe ||
      normalized.mathe ||
      normalized.cardnumber ||
      '';

    if (!studentCode || !fullName) continue;
    const upperCode = studentCode.toUpperCase();
    if (seenCodes.has(upperCode)) continue;
    seenCodes.add(upperCode);

    parsed.push({
      studentCode: upperCode,
      fullName,
      className: className || null,
      cardNumber: cardNumber || null,
    });
  }

  if (parsed.length === 0) {
    throw new Error(
      'Không đọc được sinh viên hợp lệ. Hãy đảm bảo file có cột "MaSV" (hoặc "Mã SV") và "HoTen" (hoặc "Họ tên").',
    );
  }

  return parsed;
}

function exportSessionReport(session: AttendanceSessionDetail) {
  const rows = session.students.map((s, idx) => ({
    STT: idx + 1,
    MaSV: s.studentCode,
    HoTen: s.fullName,
    Lop: s.className ?? '',
    SoThe: s.cardNumber ?? '',
    GioVao: s.checkInTime ?? '—',
    TrangThaiDauGio:
      s.checkInStatus === 'EXCUSED'
        ? 'Nghỉ phép'
        : s.checkInStatus === 'ON_TIME'
          ? 'Đúng giờ'
          : s.checkInStatus === 'LATE'
            ? `Muộn ${s.lateMinutes ?? 0} phút`
            : 'Vắng mặt',
    GioRa: s.checkOutTime ?? '—',
    TrangThaiCuoiGio:
      s.checkOutStatus === 'EXCUSED'
        ? 'Nghỉ phép'
        : s.checkOutStatus === 'CHECKED_OUT'
          ? 'Đã ra'
          : s.checkOutStatus === 'LEFT_EARLY'
            ? 'Về sớm'
            : 'Chưa ra',
    TrangThai:
      s.checkInStatus === 'EXCUSED'
        ? 'Nghỉ phép'
        : s.checkInStatus === 'ABSENT'
          ? 'Vắng mặt'
          : s.completed
            ? 'Hoàn thành'
            : 'Chưa hoàn thành',
  }));
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'KetQuaDiemDanh');
  const safeName = `${session.classroomName}_${session.title}`
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  XLSX.writeFile(workbook, `diem_danh_${safeName}_${session.date}.xlsx`);
}

export function AttendancePage({ currentUser }: { currentUser: AuthUser | null }) {
  const isAdmin = currentUser?.role === 'ADMIN';

  // Level 1: Classrooms list
  const [classrooms, setClassrooms] = useState<ClassRoomSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [classSearch, setClassSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [classStatusFilter, setClassStatusFilter] = useState<'ALL' | 'ACTIVE' | 'LOCKED'>('ALL');
  const [classTeacherFilter, setClassTeacherFilter] = useState('ALL');
  const [classSort, setClassSort] = useState<'default' | 'newest' | 'oldest' | 'name' | 'students'>('default');
  const [classPage, setClassPage] = useState(1);
  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(new Set());
  const [classBulkAction, setClassBulkAction] = useState<BulkAction>('');
  const [classBulkBusy, setClassBulkBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // Level 2: Selected Classroom (sessions + student roster)
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [selectedClass, setSelectedClass] = useState<ClassRoom | null>(null);
  const [classLoading, setClassLoading] = useState(false);
  const [classError, setClassError] = useState('');
  const [classTab, setClassTab] = useState<'sessions' | 'students'>('sessions');
  const [importingBusy, setImportingBusy] = useState(false);

  // Level 3: Selected Attendance Session (student check-in / check-out results)
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [selectedSession, setSelectedSession] = useState<AttendanceSessionDetail | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | AttendanceCheckInStatus | 'COMPLETED' | 'INCOMPLETE'
  >('ALL');
  const [studentPage, setStudentPage] = useState(1);
  const [excuseBusyCode, setExcuseBusyCode] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{
    src: string;
    fullName: string;
    studentCode: string;
  } | null>(null);

  // Reference data: Teachers & Rooms for dropdown selects
  const [teachersList, setTeachersList] = useState<TeacherItem[]>([]);
  const [roomsList, setRoomsList] = useState<RoomItem[]>([]);

  // Modal: Create / Edit Classroom
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassRoomSummary | null>(null);
  const [classNameInput, setClassNameInput] = useState('');
  const [classTeacherIdInput, setClassTeacherIdInput] = useState('');
  const [classRoomIdInput, setClassRoomIdInput] = useState('');
  const [classTotalSessionsInput, setClassTotalSessionsInput] = useState('10');
  const [classMaxExcusedInput, setClassMaxExcusedInput] = useState('2');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [importedStudents, setImportedStudents] = useState<AttendanceStudentUploadInput[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [savingClass, setSavingClass] = useState(false);
  const [classFormError, setClassFormError] = useState('');

  // Modal: Create / Edit Session (Ca học)
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionTargetClass, setSessionTargetClass] = useState<ClassRoomSummary | null>(null);
  const [editingSession, setEditingSession] = useState<AttendanceSessionSummary | null>(null);
  const [sessionTitleInput, setSessionTitleInput] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [dateInput, setDateInput] = useState(() => todayIso());
  const [startTimeInput, setStartTimeInput] = useState('07:00');
  const [endTimeInput, setEndTimeInput] = useState('09:00');
  const [sessionCheckInEarlyInput, setSessionCheckInEarlyInput] = useState('15');
  const [graceInput, setGraceInput] = useState('15');
  const [sessionCheckOutEarlyInput, setSessionCheckOutEarlyInput] = useState('45');
  const [sessionCheckOutLateInput, setSessionCheckOutLateInput] = useState('15');
  const [savingSession, setSavingSession] = useState(false);
  const [sessionFormError, setSessionFormError] = useState('');

  const appendExcelRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(classSearch), 250);
    return () => window.clearTimeout(timer);
  }, [classSearch]);

  // Fetch Teachers & Rooms for selects
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listTeachersApi({ status: 'ACTIVE' }, controller.signal).catch(() => [] as TeacherItem[]),
      listRoomsApi({ status: 'ACTIVE' }, controller.signal).catch(() => [] as RoomItem[]),
    ]).then(([tList, rList]) => {
      if (controller.signal.aborted) return;
      setTeachersList(tList);
      setRoomsList(rList);
    });
    return () => controller.abort();
  }, [reloadKey]);

  // Fetch Level 1: Classrooms
  useEffect(() => {
    const controller = new AbortController();
    setListLoading(true);
    setListError('');
    listClassroomsApi({ search: debouncedSearch || undefined }, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setClassrooms(list);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setListError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách lớp học.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setListLoading(false);
      });
    return () => controller.abort();
  }, [debouncedSearch, reloadKey]);

  // Fetch Level 2: Classroom detail
  useEffect(() => {
    if (selectedClassId === null) {
      setSelectedClass(null);
      return;
    }
    const controller = new AbortController();
    setClassLoading(true);
    setClassError('');
    getClassroomDetailApi(selectedClassId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setSelectedClass(detail);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setClassError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được chi tiết lớp học.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setClassLoading(false);
      });
    return () => controller.abort();
  }, [selectedClassId, reloadKey]);

  // Fetch Level 3: Session detail
  useEffect(() => {
    if (selectedSessionId === null) {
      setSelectedSession(null);
      return;
    }
    const controller = new AbortController();
    setSessionLoading(true);
    setSessionError('');
    getAttendanceSessionDetailApi(selectedSessionId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setSelectedSession(detail);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setSessionError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được chi tiết ca học.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setSessionLoading(false);
      });
    return () => controller.abort();
  }, [selectedSessionId, reloadKey]);

  function openCreateClassModal() {
    setEditingClass(null);
    setClassNameInput('');
    setClassTeacherIdInput(
      !isAdmin && currentUser
        ? String(currentUser.id)
        : teachersList[0]
          ? String(teachersList[0].userId)
          : '',
    );
    setClassRoomIdInput(roomsList[0] ? String(roomsList[0].id) : '');
    setClassTotalSessionsInput('10');
    setClassMaxExcusedInput('2');
    setImportedStudents([]);
    setImportFileName('');
    setClassFormError('');
    setClassModalOpen(true);
  }

  function openEditClassModal(cls: ClassRoomSummary) {
    setEditingClass(cls);
    setClassNameInput(cls.name);
    setClassTeacherIdInput(String(cls.teacherId));
    setClassRoomIdInput(cls.roomId ? String(cls.roomId) : '');
    setClassTotalSessionsInput(String(cls.totalSessions ?? 10));
    setClassMaxExcusedInput(String(cls.maxExcusedAbsences ?? 2));
    setImportedStudents([]);
    setImportFileName('');
    setClassFormError('');
    setClassModalOpen(true);
  }

  function openCreateSessionModal(cls: ClassRoomSummary) {
    setSessionTargetClass(cls);
    setEditingSession(null);
    setSessionTitleInput(`Ca ${cls.sessionCount + 1}`);
    setRoomInput(cls.room || roomsList[0]?.code || '');
    setDateInput(todayIso());
    setStartTimeInput('07:00');
    setEndTimeInput('09:00');
    setSessionCheckInEarlyInput('15');
    setGraceInput('15');
    setSessionCheckOutEarlyInput('45');
    setSessionCheckOutLateInput('15');
    setSessionFormError('');
    setSessionModalOpen(true);
  }

  function openEditSessionModal(sess: AttendanceSessionSummary) {
    setSessionTargetClass(null);
    setEditingSession(sess);
    setSessionTitleInput(sess.title);
    setRoomInput(sess.room);
    setDateInput(sess.date);
    setStartTimeInput(sess.startTime);
    setEndTimeInput(sess.endTime);
    setSessionCheckInEarlyInput(String(sess.checkInEarlyMinutes ?? 15));
    setGraceInput(String(sess.lateGraceMinutes ?? 15));
    setSessionCheckOutEarlyInput(String(sess.checkOutEarlyMinutes ?? 45));
    setSessionCheckOutLateInput(String(sess.checkOutLateMinutes ?? 15));
    setSessionFormError('');
    setSessionModalOpen(true);
  }

  async function handleExportClassroomSummaryExcel(cls: ClassRoomSummary) {
    if (exportingExcel) return;
    setExportingExcel(true);
    try {
      const report = await getClassroomAttendanceReportApi(cls.id);
      if (report.rows.length === 0) {
        pushToast({ type: 'error', message: 'Lớp học chưa có sinh viên nào để xuất Excel.' });
        return;
      }

      const sheetData = report.rows.map((r) => ({
        STT: r.stt,
        'Mã sinh viên': r.studentCode,
        'Họ và tên': r.fullName,
        Lớp: r.className || '',
        'Tổng số buổi': r.totalSessions,
        'Hoàn thành': r.completed,
        'Chưa hoàn thành': r.incomplete,
        'Nghỉ phép': r.excused,
        Vắng: r.absent,
      }));

      const ws = XLSX.utils.json_to_sheet(sheetData);
      ws['!cols'] = [
        { wch: 6 },
        { wch: 16 },
        { wch: 26 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 18 },
        { wch: 12 },
        { wch: 10 },
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'TongHopDiemDanh');
      const safeName = report.classroomName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || `Lop_${report.classroomId}`;
      XLSX.writeFile(wb, `TongHopDiemDanh_${safeName}.xlsx`);
      notifyApiSuccess(`Đã xuất file Excel tổng hợp cho lớp "${report.classroomName}".`);
    } catch (err) {
      notifyApiError(err, ACTION_FAILED_MESSAGE);
    } finally {
      setExportingExcel(false);
    }
  }

  async function handleCreateClassExcelChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setClassFormError('');
    try {
      const parsed = await parseStudentsFromExcelFile(file);
      setImportedStudents(parsed);
      setImportFileName(file.name);
      notifyApiSuccess(`Đã đọc ${parsed.length} sinh viên từ file ${file.name}.`);
    } catch (err) {
      setImportedStudents([]);
      setImportFileName('');
      setClassFormError(err instanceof Error ? err.message : 'Không đọc được file Excel.');
    }
  }

  async function handleClassModalSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingClass) return;
    const trimmedName = classNameInput.trim();
    if (!trimmedName) {
      setClassFormError('Vui lòng nhập Tên lớp học.');
      return;
    }

    setSavingClass(true);
    setClassFormError('');
    try {
      const parsedTeacherId = classTeacherIdInput ? Number(classTeacherIdInput) : undefined;
      const parsedRoomId = classRoomIdInput ? Number(classRoomIdInput) : null;
      const parsedTotalSessions = Math.max(1, Math.min(200, Number(classTotalSessionsInput) || 10));
      const parsedMaxExcused = Math.max(0, Math.min(200, Number(classMaxExcusedInput) || 0));

      if (editingClass) {
        const updated = await updateClassroomApi(editingClass.id, {
          name: trimmedName,
          ...(isAdmin && parsedTeacherId ? { teacherId: parsedTeacherId } : {}),
          roomId: parsedRoomId,
          totalSessions: parsedTotalSessions,
          maxExcusedAbsences: parsedMaxExcused,
        });
        if (selectedClassId === updated.id) setSelectedClass(updated);
        setClassModalOpen(false);
        setReloadKey((k) => k + 1);
        notifyApiSuccess(`Đã cập nhật lớp học "${updated.name}".`);
      } else {
        const created = await createClassroomApi({
          name: trimmedName,
          ...(isAdmin && parsedTeacherId ? { teacherId: parsedTeacherId } : {}),
          roomId: parsedRoomId,
          totalSessions: parsedTotalSessions,
          maxExcusedAbsences: parsedMaxExcused,
          students: importedStudents,
        });
        setClassModalOpen(false);
        setClassNameInput('');
        setImportedStudents([]);
        setImportFileName('');
        setSelectedClassId(created.id);
        setSelectedClass(created);
        setClassTab('sessions');
        setReloadKey((k) => k + 1);
        notifyApiSuccess(`Đã tạo lớp "${created.name}" (${created.studentCount} sinh viên).`);
      }
    } catch (err) {
      notifyApiError(err, editingClass ? 'Cập nhật lớp học thất bại.' : 'Tạo lớp học thất bại.');
      setClassFormError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Lưu lớp học thất bại.',
      );
    } finally {
      setSavingClass(false);
    }
  }

  function handleToggleClassLock(cls: ClassRoomSummary) {
    if (actionBusy) return;
    const nextStatus = cls.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    const isLock = nextStatus === 'LOCKED';
    setConfirmDialog({
      eyebrow: isLock ? 'KHÓA LỚP HỌC' : 'MỞ KHÓA LỚP HỌC',
      title: isLock ? 'Xác nhận khóa lớp học' : 'Xác nhận mở khóa lớp học',
      message: `Bạn có chắc chắn muốn ${isLock ? 'khóa' : 'mở khóa'} lớp học "${cls.name}"?`,
      confirmLabel: isLock ? 'Khóa lớp' : 'Mở khóa',
      tone: isLock ? 'danger' : 'primary',
      onConfirm: async () => {
        setActionBusy(true);
        try {
          const updated = await updateClassroomStatusApi(cls.id, nextStatus);
          if (selectedClassId === updated.id) setSelectedClass(updated);
          setReloadKey((k) => k + 1);
          setConfirmDialog(null);
          notifyApiSuccess(
            isLock ? `Đã khóa lớp học "${cls.name}".` : `Đã mở khóa lớp học "${cls.name}".`,
          );
        } catch (err) {
          notifyApiError(err);
          setConfirmDialog(null);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  function handleDeleteClassroom(cls: ClassRoomSummary) {
    if (actionBusy) return;
    setConfirmDialog({
      eyebrow: 'XÓA LỚP HỌC',
      title: 'Xác nhận xóa lớp học',
      message: `Bạn có chắc chắn muốn xóa lớp "${cls.name}"? Toàn bộ ca học (${cls.sessionCount} ca), danh sách sinh viên (${cls.studentCount} SV) và dữ liệu điểm danh sẽ bị xóa vĩnh viễn.`,
      confirmLabel: 'Xóa lớp',
      tone: 'danger',
      onConfirm: async () => {
        setActionBusy(true);
        try {
          await deleteClassroomApi(cls.id);
          if (selectedClassId === cls.id) {
            setSelectedClassId(null);
            setSelectedClass(null);
            setSelectedSessionId(null);
            setSelectedSession(null);
          }
          setReloadKey((k) => k + 1);
          setConfirmDialog(null);
          notifyApiSuccess(`Đã xóa lớp "${cls.name}" cùng toàn bộ ca học và danh sách sinh viên.`);
        } catch (err) {
          notifyApiError(err);
          setConfirmDialog(null);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  async function handleAppendExcelToClass(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedClass || importingBusy) return;
    setImportingBusy(true);
    try {
      const incoming = await parseStudentsFromExcelFile(file);
      const res = await importClassroomStudentsApi(selectedClass.id, incoming);
      setSelectedClass(res.classroom);
      setReloadKey((k) => k + 1);
      notifyApiSuccess(
        res.addedCount > 0
          ? `Đã thêm ${res.addedCount} sinh viên mới từ ${file.name} (bỏ qua ${res.skippedCount} trùng).`
          : 'Tất cả sinh viên trong file đã tồn tại trong lớp.',
      );
    } catch (err) {
      notifyApiError(err, 'Import sinh viên từ Excel thất bại.');
    } finally {
      setImportingBusy(false);
    }
  }

  async function handleSessionModalSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingSession) return;
    const trimmedRoom = roomInput.trim();
    if (!trimmedRoom) {
      setSessionFormError('Vui lòng nhập Phòng học.');
      return;
    }
    if (parseTimeToMinutes(endTimeInput) <= parseTimeToMinutes(startTimeInput)) {
      setSessionFormError('Giờ ra phải lớn hơn giờ vào.');
      return;
    }

    setSavingSession(true);
    setSessionFormError('');
    try {
      const payload = {
        title: sessionTitleInput.trim() || undefined,
        room: trimmedRoom,
        date: dateInput || todayIso(),
        startTime: startTimeInput,
        endTime: endTimeInput,
        checkInEarlyMinutes: Math.max(0, Math.min(180, Number(sessionCheckInEarlyInput) || 0)),
        lateGraceMinutes: Math.max(0, Math.min(180, Number(graceInput) || 0)),
        checkOutEarlyMinutes: Math.max(0, Math.min(180, Number(sessionCheckOutEarlyInput) || 0)),
        checkOutLateMinutes: Math.max(0, Math.min(180, Number(sessionCheckOutLateInput) || 0)),
        enforceTimeWindow: true,
      };

      if (editingSession) {
        const updated = await updateAttendanceSessionApi(editingSession.id, payload);
        if (selectedSessionId === updated.id) setSelectedSession(updated);
        setSessionModalOpen(false);
        setReloadKey((k) => k + 1);
        notifyApiSuccess(`Đã cập nhật ca học "${updated.title}".`);
      } else {
        const targetClass = sessionTargetClass ?? selectedClass;
        if (!targetClass) return;
        const created = await createAttendanceSessionApi(targetClass.id, payload);
        setSessionModalOpen(false);
        setSessionTargetClass(null);
        setSelectedClassId(targetClass.id);
        setSelectedSessionId(created.id);
        setSelectedSession(created);
        setReloadKey((k) => k + 1);
        notifyApiSuccess(`Đã tạo ca học "${created.title}" tại ${created.room}.`);
      }
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSavingSession(false);
    }
  }

  async function handleToggleSessionLock(sess: AttendanceSessionSummary) {
    if (actionBusy) return;
    const nextStatus = sess.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    const label = nextStatus === 'LOCKED' ? 'khóa' : 'mở khóa';
    if (!window.confirm(`Xác nhận ${label} ca học "${sess.title}" (${sess.date})?`)) return;

    setActionBusy(true);
    try {
      const updated = await updateAttendanceSessionStatusApi(sess.id, nextStatus);
      if (selectedSessionId === updated.id) setSelectedSession(updated);
      setReloadKey((k) => k + 1);
      notifyApiSuccess(
        nextStatus === 'LOCKED'
          ? `Đã khóa ca học "${sess.title}".`
          : `Đã mở khóa ca học "${sess.title}".`,
      );
    } catch (err) {
      notifyApiError(err, `Không thể ${label} ca học.`);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteSession(sess: AttendanceSessionSummary) {
    if (actionBusy) return;
    if (!window.confirm(`Xác nhận xóa ca học "${sess.title}" (${sess.date}) và toàn bộ kết quả điểm danh của ca này?`)) {
      return;
    }
    setActionBusy(true);
    try {
      await deleteAttendanceSessionApi(sess.id);
      if (selectedSessionId === sess.id) {
        setSelectedSessionId(null);
        setSelectedSession(null);
      }
      setReloadKey((k) => k + 1);
      notifyApiSuccess(`Đã xóa ca học "${sess.title}".`);
    } catch (err) {
      notifyApiError(err, 'Xóa ca học thất bại.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleToggleExcuse(studentCode: string, nextExcused: boolean) {
    if (!selectedSession || excuseBusyCode) return;
    setExcuseBusyCode(studentCode);
    try {
      const res = await setStudentSessionExcusedApi(selectedSession.id, studentCode, nextExcused);
      setSelectedSession((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          stats: res.stats,
          students: prev.students.map((item) =>
            item.studentCode === studentCode ? res.record : item,
          ),
        };
      });
      setReloadKey((k) => k + 1);
      notifyApiSuccess(
        nextExcused
          ? `Đã đánh dấu nghỉ phép cho sinh viên ${studentCode}.`
          : `Đã hủy trạng thái nghỉ phép cho sinh viên ${studentCode}.`,
      );
    } catch (err) {
      notifyApiError(err, 'Không thể cập nhật trạng thái nghỉ phép.');
    } finally {
      setExcuseBusyCode(null);
    }
  }

  // ==================== SHARED MODALS ====================
  const classModal = classModalOpen && (
    <div className="detail-backdrop" onClick={() => !savingClass && setClassModalOpen(false)}>
      <section
        className="detail-panel form-panel"
        role="dialog"
        aria-modal="true"
        aria-label={editingClass ? 'Sửa lớp học' : 'Tạo lớp học mới'}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="close-detail"
          type="button"
          disabled={savingClass}
          onClick={() => setClassModalOpen(false)}
          aria-label="Đóng biểu mẫu"
        >
          ×
        </button>
        <span className="eyebrow">QUẢN LÝ LỚP HỌC · GIẢNG VIÊN</span>
        <h2>{editingClass ? 'Sửa lớp học' : 'Tạo lớp học mới'}</h2>

        <form onSubmit={handleClassModalSubmit} className="student-form">
          <label>
            Tên lớp học *
            <input
              required
              value={classNameInput}
              onChange={(e) => setClassNameInput(e.target.value)}
              placeholder="vd: Lập trình nhúng"
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>
            <label style={{ minWidth: 0 }}>
              Giảng viên phụ trách
              <select
                value={classTeacherIdInput}
                disabled={!isAdmin || savingClass}
                onChange={(e) => setClassTeacherIdInput(e.target.value)}
                style={{ textOverflow: 'ellipsis' }}
              >
                {isAdmin && teachersList.length === 0 && (
                  <option value="">-- Chưa có giảng viên --</option>
                )}
                {!isAdmin && currentUser && !teachersList.some((t) => String(t.userId) === String(currentUser.id)) && (
                  <option value={String(currentUser.id)}>{currentUser.username}</option>
                )}
                {teachersList.map((t) => (
                  <option key={t.userId} value={String(t.userId)}>
                    {t.teacherCode} · {t.fullName}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ minWidth: 0 }}>
              Phòng học
              <select
                value={classRoomIdInput}
                disabled={savingClass}
                onChange={(e) => setClassRoomIdInput(e.target.value)}
                style={{ textOverflow: 'ellipsis' }}
              >
                <option value="">-- Chọn phòng học --</option>
                {roomsList.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.code}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }}>
            <label style={{ minWidth: 0 }}>
              Tổng số buổi học
              <input
                type="number"
                min={1}
                max={200}
                disabled={savingClass}
                value={classTotalSessionsInput}
                onChange={(e) => setClassTotalSessionsInput(e.target.value)}
                placeholder="vd: 10"
              />
            </label>
            <label style={{ minWidth: 0 }}>
              Số buổi được nghỉ phép
              <input
                type="number"
                min={0}
                max={200}
                disabled={savingClass}
                value={classMaxExcusedInput}
                onChange={(e) => setClassMaxExcusedInput(e.target.value)}
                placeholder="vd: 2"
              />
            </label>
          </div>

          {!editingClass && (
            <div className="excel-upload-card">
              <div className="excel-upload-head">
                <span className="excel-upload-title">Danh sách sinh viên từ file Excel</span>
              </div>
              <div className="excel-upload-actions">
                <label className={`photo-file-btn ${savingClass ? 'disabled' : ''}`}>
                  <input
                    type="file"
                    className="sr-only-input"
                    accept=".xlsx,.xls,.csv"
                    disabled={savingClass}
                    onChange={(e) => void handleCreateClassExcelChange(e)}
                  />
                  {importedStudents.length > 0 ? 'Đổi file Excel' : 'Chọn file Excel'}
                </label>
              </div>
              {importedStudents.length > 0 ? (
                <small className="excel-file-status loaded">
                  Đã nạp {importedStudents.length} sinh viên từ {importFileName}
                </small>
              ) : (
                <small className="excel-file-status">
                  File Excel cần có cột <strong>MaSV</strong> (hoặc <strong>Mã SV</strong>) và{' '}
                  <strong>HoTen</strong> (hoặc <strong>Họ tên</strong>).
                </small>
              )}
            </div>
          )}

          {classFormError && (
            <p className="form-error" role="alert">
              {classFormError}
            </p>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="refresh"
              disabled={savingClass}
              onClick={() => setClassModalOpen(false)}
            >
              Hủy
            </button>
            <button type="submit" className="primary-button" disabled={savingClass}>
              {savingClass
                ? 'Đang lưu…'
                : editingClass
                  ? 'Lưu thay đổi'
                  : 'Tạo lớp học'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );

  const sessionModal = sessionModalOpen && (
    <div className="detail-backdrop" onClick={() => !savingSession && setSessionModalOpen(false)}>
      <section
        className="detail-panel form-panel"
        role="dialog"
        aria-modal="true"
        aria-label={editingSession ? 'Sửa ca học' : 'Tạo ca học mới'}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="close-detail"
          type="button"
          disabled={savingSession}
          onClick={() => setSessionModalOpen(false)}
          aria-label="Đóng biểu mẫu"
        >
          ×
        </button>
        <span className="eyebrow">
          {sessionTargetClass?.name ?? selectedClass?.name ?? selectedSession?.classroomName ?? 'CA HỌC'}
        </span>
        <h2>{editingSession ? `Sửa ca học: ${editingSession.title}` : 'Tạo ca học mới'}</h2>
        {!editingSession && (sessionTargetClass ?? selectedClass) && (
          <p className="form-note">
            Hệ thống sẽ tự động nạp toàn bộ{' '}
            <strong>{(sessionTargetClass ?? selectedClass)!.studentCount} sinh viên</strong> của lớp vào ca học này.
          </p>
        )}

        <form onSubmit={handleSessionModalSubmit} className="student-form">
          <label>
            Buổi học
            <input
              value={sessionTitleInput}
              onChange={(e) => setSessionTitleInput(e.target.value)}
              placeholder="vd: Buổi 1"
            />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label>
              Phòng học *
              {roomsList.length > 0 ? (
                <select
                  required
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                >
                  <option value="">-- Chọn phòng học --</option>
                  {roomInput && !roomsList.some((r) => r.code === roomInput) && (
                    <option value={roomInput}>{roomInput}</option>
                  )}
                  {roomsList.map((r) => (
                    <option key={r.id} value={r.code}>
                      {r.code}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  placeholder="vd: P.302 - Nhà A2"
                />
              )}
            </label>
            <label>
              Ngày học *
              <input
                type="date"
                required
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
              />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label>
              Giờ vào *
              <input
                type="time"
                required
                value={startTimeInput}
                onChange={(e) => setStartTimeInput(e.target.value)}
              />
            </label>
            <label>
              Giờ ra *
              <input
                type="time"
                required
                value={endTimeInput}
                onChange={(e) => setEndTimeInput(e.target.value)}
              />
            </label>
          </div>

          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#334155', marginBottom: 8 }}>
              Mốc thời gian điểm danh (phút)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ margin: 0 }}>
                Đầu giờ · Trước giờ vào
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={sessionCheckInEarlyInput}
                  onChange={(e) => setSessionCheckInEarlyInput(e.target.value)}
                />
              </label>
              <label style={{ margin: 0 }}>
                Đầu giờ · Sau giờ vào
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={graceInput}
                  onChange={(e) => setGraceInput(e.target.value)}
                />
              </label>
              <label style={{ margin: 0 }}>
                Cuối giờ · Trước giờ ra
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={sessionCheckOutEarlyInput}
                  onChange={(e) => setSessionCheckOutEarlyInput(e.target.value)}
                />
              </label>
              <label style={{ margin: 0 }}>
                Cuối giờ · Sau giờ ra
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={sessionCheckOutLateInput}
                  onChange={(e) => setSessionCheckOutLateInput(e.target.value)}
                />
              </label>
            </div>
          </div>

          {sessionFormError && (
            <p className="form-error" role="alert">
              {sessionFormError}
            </p>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="refresh"
              disabled={savingSession}
              onClick={() => setSessionModalOpen(false)}
            >
              Hủy
            </button>
            <button type="submit" className="primary-button" disabled={savingSession}>
              {savingSession
                ? 'Đang lưu…'
                : editingSession
                  ? 'Lưu thay đổi'
                  : 'Tạo ca học'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );

  // ==================== LEVEL 3: CHI TIẾT CA HỌC ====================
  if (selectedSessionId !== null) {
    if (sessionLoading && !selectedSession) {
      return (
        <div className="panel load-state" role="status">
          Đang tải chi tiết ca học…
        </div>
      );
    }
    if (sessionError || !selectedSession) {
      return (
        <section className="panel" style={{ padding: 20 }}>
          <p className="form-error" role="alert">
            {sessionError || 'Không tìm thấy ca học.'}
          </p>
          <button type="button" className="refresh" onClick={() => setSelectedSessionId(null)}>
            ← Quay lại lớp học
          </button>
        </section>
      );
    }

    const stats = selectedSession.stats;
    const excusedCount = stats.excused ?? 0;
    const incompleteCount =
      stats.incomplete ??
      Math.max(0, stats.total - stats.completed - stats.absent - excusedCount);
    const isSessionLocked =
      selectedSession.status === 'LOCKED' || selectedSession.classroomStatus === 'LOCKED';

    const filteredStudents = selectedSession.students.filter((s) => {
      if (statusFilter === 'COMPLETED') {
        if (!s.completed) return false;
      } else if (statusFilter === 'INCOMPLETE') {
        if (s.completed || s.checkInStatus === 'ABSENT' || s.checkInStatus === 'EXCUSED') {
          return false;
        }
      } else if (statusFilter !== 'ALL' && s.checkInStatus !== statusFilter) {
        return false;
      }
      if (studentSearch.trim()) {
        const q = studentSearch.trim().toLowerCase();
        const hay = `${s.studentCode} ${s.fullName} ${s.cardNumber ?? ''} ${s.className ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const studentPerPage = 10;
    const studentTotalPages = Math.max(1, Math.ceil(filteredStudents.length / studentPerPage));
    const safeStudentPage = Math.min(studentPage, studentTotalPages);
    const pagedStudents = filteredStudents.slice(
      (safeStudentPage - 1) * studentPerPage,
      safeStudentPage * studentPerPage,
    );

    const studentRows = pagedStudents.map((s, idx) => {
      const stt = (safeStudentPage - 1) * studentPerPage + idx + 1;
      const isExcused = s.checkInStatus === 'EXCUSED';
      const isBusyExcuse = excuseBusyCode === s.studentCode;
      const photoSrc = toPhotoSrc(s.photoBase64);
      const statusMeta = isExcused
        ? { cls: 'att-status-excused', label: 'Nghỉ phép' }
        : s.checkInStatus === 'ABSENT'
          ? { cls: 'att-status-absent', label: 'Vắng mặt' }
          : s.completed
            ? { cls: 'att-status-completed', label: 'Hoàn thành' }
            : { cls: 'att-status-incomplete', label: 'Chưa hoàn thành' };

      return [
        <span key="stt" className="muted mono">
          {stt}
        </span>,
        photoSrc ? (
          <button
            key="photo"
            type="button"
            onClick={() =>
              setPreviewPhoto({
                src: photoSrc,
                fullName: s.fullName,
                studentCode: s.studentCode,
              })
            }
            title="Nhấn để phóng to ảnh"
            style={{
              padding: 0,
              border: '1px solid var(--sb-border)',
              borderRadius: 8,
              overflow: 'hidden',
              background: '#f8fafc',
              cursor: 'zoom-in',
              display: 'inline-flex',
              width: 38,
              height: 46,
            }}
          >
            <img
              src={photoSrc}
              alt={s.fullName}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </button>
        ) : (
          <span key="photo" className="att-dash">
            —
          </span>
        ),
        <span key="code" className="mono att-code">
          {s.studentCode}
        </span>,
        <div key="name" className="att-student-name">
          {s.fullName}
        </div>,
        s.className ? (
          <span key="class" className="att-class-chip">
            {s.className}
          </span>
        ) : (
          <span key="class" className="att-dash">
            —
          </span>
        ),
        <div key="in" className="att-check-cell">
          {s.checkInStatus === 'ABSENT' ? (
            <span className="att-dash">—</span>
          ) : isExcused ? (
            <>
              <span className="att-status-pill att-status-excused">
                <span className="att-status-dot" />
                Nghỉ phép
              </span>
              <span className="att-time">Đã xin phép</span>
            </>
          ) : (
            <>
              <Badge
                value={s.checkInStatus === 'ON_TIME' ? 'ACTIVE' : 'PENDING'}
                label={
                  s.checkInStatus === 'ON_TIME' ? 'Đúng giờ' : `Muộn ${s.lateMinutes ?? 0}p`
                }
              />
              <span className="att-time mono">{s.checkInTime ?? '—'}</span>
            </>
          )}
        </div>,
        <div key="out" className="att-check-cell">
          {!isExcused && s.checkOutStatus === 'NOT_CHECKED_OUT' ? (
            <span className="att-dash">—</span>
          ) : s.checkOutStatus === 'EXCUSED' || isExcused ? (
            <>
              <span className="att-status-pill att-status-excused">
                <span className="att-status-dot" />
                Nghỉ phép
              </span>
              <span className="att-time">Đã xin phép</span>
            </>
          ) : (
            <>
              <Badge
                value={s.checkOutStatus === 'CHECKED_OUT' ? 'ACTIVE' : 'PENDING'}
                label={s.checkOutStatus === 'CHECKED_OUT' ? 'Đã ra' : 'Về sớm'}
              />
              <span className="att-time mono">{s.checkOutTime ?? '—'}</span>
            </>
          )}
        </div>,
        <span key="comp" className={`att-status-pill ${statusMeta.cls}`}>
          <span className="att-status-dot" />
          {statusMeta.label}
        </span>,
        <button
          key="excuse-btn"
          type="button"
          className={`att-excuse-btn ${isExcused ? 'is-revoke' : 'is-grant'}`}
          disabled={isSessionLocked || excuseBusyCode !== null}
          onClick={() => void handleToggleExcuse(s.studentCode, !isExcused)}
        >
          {isBusyExcuse ? 'Đang lưu…' : isExcused ? 'Hủy nghỉ phép' : 'Nghỉ phép'}
        </button>,
      ];
    });

    return (
      <>
        <div
          style={{
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <button
            type="button"
            className="refresh"
            onClick={() => {
              setSelectedSessionId(null);
              setStudentSearch('');
              setStatusFilter('ALL');
              setStudentPage(1);
            }}
          >
            ← Quay lại lớp {selectedSession.classroomName}
          </button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="refresh"
              disabled={actionBusy}
              onClick={() => openEditSessionModal(selectedSession)}
            >
              Sửa ca học
            </button>
            <button
              type="button"
              className="refresh"
              disabled={actionBusy}
              onClick={() => void handleToggleSessionLock(selectedSession)}
            >
              {selectedSession.status === 'LOCKED' ? 'Mở khóa ca' : 'Khóa ca'}
            </button>
            <button
              type="button"
              className="act-btn act-delete"
              disabled={actionBusy}
              onClick={() => void handleDeleteSession(selectedSession)}
            >
              Xóa ca
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => exportSessionReport(selectedSession)}
            >
              Xuất Excel
            </button>
          </div>
        </div>

        <section
          className="panel"
          style={{
            padding: '20px 24px',
            marginBottom: 20,
            borderLeft: '4px solid var(--sb-primary)',
          }}
        >
          <span className="eyebrow">
            {selectedSession.classroomName} · CHI TIẾT CA HỌC
          </span>
          <h2
            style={{
              margin: '6px 0 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 20,
              fontWeight: 800,
              color: 'var(--sb-text-dark)',
            }}
          >
            {selectedSession.title}
            <Badge value={selectedSession.status} />
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
              Phòng: <strong className="mono">{selectedSession.room}</strong>
            </span>
            <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
              Ngày: <strong className="mono">{formatDate(selectedSession.date)}</strong>
            </span>
            <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
              Giờ học:{' '}
              <strong className="mono">
                {selectedSession.startTime} – {selectedSession.endTime}
              </strong>
            </span>
            <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
              Giảng viên: <strong>{selectedSession.teacherUsername}</strong>
            </span>
          </div>
          {isSessionLocked && (
            <p className="form-error" role="status" style={{ marginTop: 12, marginBottom: 0 }}>
              {selectedSession.classroomStatus === 'LOCKED'
                ? 'Lớp học đang bị khóa — tạm ngưng quẹt thẻ điểm danh.'
                : 'Ca học này đang bị khóa — tạm ngưng quẹt thẻ điểm danh.'}
            </p>
          )}
        </section>

        <div className="session-kpi-grid">
          <article className="session-kpi-card" style={{ borderTopColor: 'var(--sb-primary)' }}>
            <span className="session-kpi-label text-primary">Tổng SV</span>
            <span className="session-kpi-value">
              {stats.total}
              <span className="session-kpi-unit">SV</span>
            </span>
          </article>
          <article className="session-kpi-card" style={{ borderTopColor: 'var(--sb-success)' }}>
            <span className="session-kpi-label text-success">Đúng giờ</span>
            <span className="session-kpi-value">
              {stats.onTime}
              <span className="session-kpi-unit">SV</span>
            </span>
          </article>
          <article className="session-kpi-card" style={{ borderTopColor: 'var(--sb-warning)' }}>
            <span className="session-kpi-label text-warning">Muộn giờ</span>
            <span className="session-kpi-value">
              {stats.late}
              <span className="session-kpi-unit">SV</span>
            </span>
          </article>
          <article className="session-kpi-card" style={{ borderTopColor: '#6366f1' }}>
            <span className="session-kpi-label" style={{ color: '#6366f1' }}>
              Nghỉ phép
            </span>
            <span className="session-kpi-value">
              {excusedCount}
              <span className="session-kpi-unit">SV</span>
            </span>
          </article>
          <article className="session-kpi-card" style={{ borderTopColor: 'var(--sb-danger)' }}>
            <span className="session-kpi-label text-danger">Vắng mặt</span>
            <span className="session-kpi-value">
              {stats.absent}
              <span className="session-kpi-unit">SV</span>
            </span>
          </article>
          <article className="session-kpi-card" style={{ borderTopColor: '#059669' }}>
            <span className="session-kpi-label" style={{ color: '#059669' }}>
              Hoàn thành
            </span>
            <span className="session-kpi-value">
              {stats.completed}
              <span className="session-kpi-unit">SV</span>
            </span>
          </article>
          <article className="session-kpi-card" style={{ borderTopColor: '#64748b' }}>
            <span className="session-kpi-label" style={{ color: '#64748b' }}>
              Chưa HT
            </span>
            <span className="session-kpi-value">
              {incompleteCount}
              <span className="session-kpi-unit">SV</span>
            </span>
          </article>
        </div>

        <section className="panel table-panel">
          <div className="panel-head">
            <div>
              <h2>Kết quả điểm danh sinh viên</h2>
            </div>
            <div className="panel-head-actions">
              <span className="quiet-pill">{filteredStudents.length} sinh viên</span>
            </div>
          </div>

          <div className="table-controls">
            <label className="search-label">
              Tìm sinh viên
              <input
                value={studentSearch}
                onChange={(e) => {
                  setStudentSearch(e.target.value);
                  setStudentPage(1);
                }}
                placeholder="Mã SV, họ tên, lớp…"
              />
            </label>
            <label className="filter-label">
              Lọc trạng thái
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(
                    e.target.value as
                    | 'ALL'
                    | AttendanceCheckInStatus
                    | 'COMPLETED'
                    | 'INCOMPLETE',
                  );
                  setStudentPage(1);
                }}
              >
                <option value="ALL">Tất cả ({stats.total})</option>
                <option value="COMPLETED">Hoàn thành ({stats.completed})</option>
                <option value="INCOMPLETE">Chưa hoàn thành ({incompleteCount})</option>
                <option value="ON_TIME">Đúng giờ ({stats.onTime})</option>
                <option value="LATE">Muộn giờ ({stats.late})</option>
                <option value="EXCUSED">Nghỉ phép ({excusedCount})</option>
                <option value="ABSENT">Vắng mặt ({stats.absent})</option>
              </select>
            </label>
          </div>

          <div className="att-table-wrap">
            <DataTable
              headings={[
                'STT',
                'Ảnh',
                'Mã SV',
                'Họ và tên',
                'Lớp',
                'Điểm danh đầu giờ',
                'Điểm danh cuối giờ',
                'Trạng thái',
                'Thao tác',
              ]}
              rows={studentRows}
              empty="Ca học chưa có sinh viên nào."
            />
          </div>
          <Pager
            page={safeStudentPage}
            pages={studentTotalPages}
            total={filteredStudents.length}
            onPage={setStudentPage}
          />
        </section>

        {sessionModal}

        {previewPhoto && (
          <div
            className="detail-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Ảnh sinh viên ${previewPhoto.fullName}`}
            onClick={() => setPreviewPhoto(null)}
            style={{ zIndex: 1200 }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'relative',
                background: '#ffffff',
                borderRadius: 16,
                padding: 16,
                maxWidth: '92vw',
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
                boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
              }}
            >
              <button
                type="button"
                className="close-detail"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Đóng xem ảnh"
                style={{ top: 10, right: 10 }}
              >
                ×
              </button>
              <img
                src={previewPhoto.src}
                alt={previewPhoto.fullName}
                style={{
                  maxWidth: '80vw',
                  maxHeight: '72vh',
                  borderRadius: 10,
                  objectFit: 'contain',
                  display: 'block',
                  background: '#f8fafc',
                }}
              />
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--sb-text-dark)' }}>
                  {previewPhoto.fullName}
                </div>
                <div className="mono muted" style={{ fontSize: 13 }}>
                  {previewPhoto.studentCode}
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // ==================== LEVEL 2: CHI TIẾT LỚP HỌC (CA HỌC + DANH SÁCH SV) ====================
  if (selectedClassId !== null) {
    if (classLoading && !selectedClass) {
      return (
        <div className="panel load-state" role="status">
          Đang tải thông tin lớp học…
        </div>
      );
    }
    if (classError || !selectedClass) {
      return (
        <section className="panel" style={{ padding: 20 }}>
          <p className="form-error" role="alert">
            {classError || 'Không tìm thấy lớp học.'}
          </p>
          <button type="button" className="refresh" onClick={() => setSelectedClassId(null)}>
            ← Quay lại danh sách lớp
          </button>
        </section>
      );
    }

    const isClassLocked = selectedClass.status === 'LOCKED';

    const sessionRows = selectedClass.sessions.map((sess) => [
      <strong key="title" style={{ whiteSpace: 'nowrap' }}>
        {sess.title}
      </strong>,
      <span key="room" className="mono" style={{ whiteSpace: 'nowrap' }}>
        {sess.room}
      </span>,
      <span key="date" className="mono" style={{ whiteSpace: 'nowrap' }}>
        {formatDate(sess.date)}
      </span>,
      <span key="time" className="mono" style={{ whiteSpace: 'nowrap' }}>
        {sess.startTime} – {sess.endTime}
      </span>,
      <Badge key="st" value={sess.status} />,
      <div
        key="stats"
        style={{ display: 'flex', gap: 6, flexWrap: 'nowrap', justifyContent: 'center' }}
      >
        <Badge value="ACTIVE" label={`Đúng: ${sess.stats.onTime}`} />
        <Badge value="PENDING" label={`Muộn: ${sess.stats.late}`} />
        <Badge value="REVOKED" label={`Vắng: ${sess.stats.absent}`} />
      </div>,
      <div key="comp" className="mono" style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
        {sess.stats.completed}/{sess.stats.total}
      </div>,
      <RowActions
        key="act"
        disabled={actionBusy}
        isLocked={sess.status === 'LOCKED'}
        onDetail={() => setSelectedSessionId(sess.id)}
        onLock={() => void handleToggleSessionLock(sess)}
        onEdit={() => openEditSessionModal(sess)}
        onDelete={() => void handleDeleteSession(sess)}
      />,
    ]);

    const rosterRows = selectedClass.students.map((st, idx) => [
      idx + 1,
      <span key="code" className="mono">
        {st.studentCode}
      </span>,
      <strong key="name">{st.fullName}</strong>,
      st.className || '—',
      <span key="card" className="mono">
        {st.cardNumber || 'Chưa có thẻ'}
      </span>,
    ]);

    return (
      <>
        {classTab === 'sessions' ? (
          <>
            <section
              className="panel"
              style={{
                padding: '20px 24px',
                marginBottom: 20,
                borderLeft: '4px solid var(--sb-primary)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 16,
                }}
              >
                <div>
                  <span className="eyebrow">CA HỌC · ĐIỂM DANH</span>
                  <h2
                    style={{
                      margin: '6px 0 12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      fontSize: 20,
                      fontWeight: 800,
                      color: 'var(--sb-text-dark)',
                    }}
                  >
                    {selectedClass.name}
                    <Badge value={selectedClass.status} />
                  </h2>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
                      Giảng viên: <strong>{selectedClass.teacherUsername}</strong>
                    </span>
                    <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
                      Phòng học: <strong className="mono">{selectedClass.room || '—'}</strong>
                    </span>
                    <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
                      Sĩ số: <strong>{selectedClass.studentCount} sinh viên</strong>
                    </span>
                    <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
                      Số buổi: <strong>{selectedClass.sessionCount}/{selectedClass.totalSessions ?? 10}</strong>
                    </span>
                    <span className="quiet-pill" style={{ background: '#f8f9fc', border: '1px solid var(--sb-border)' }}>
                      Nghỉ phép tối đa: <strong>{selectedClass.maxExcusedAbsences ?? 2} buổi</strong>
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="refresh"
                    disabled={exportingExcel}
                    onClick={() => void handleExportClassroomSummaryExcel(selectedClass)}
                  >
                    {exportingExcel ? 'Đang xuất Excel…' : 'Xuất Excel tổng hợp'}
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={isClassLocked}
                    onClick={() => openCreateSessionModal(selectedClass)}
                  >
                    + Tạo ca học
                  </button>
                </div>
              </div>
              {isClassLocked && (
                <p className="form-error" role="status" style={{ marginTop: 12, marginBottom: 0 }}>
                  Lớp học đang bị khóa — không thể tạo thêm ca học hoặc quẹt thẻ điểm danh.
                </p>
              )}
            </section>

            <section className="panel table-panel">
              <div className="panel-head">
                <div>
                  <h2>Danh sách buổi học</h2>
                </div>
                <div className="panel-head-actions">
                  <span className="quiet-pill">{selectedClass.sessions.length} ca học</span>
                </div>
              </div>
              <DataTable
                headings={[
                  'Tên ca học',
                  'Phòng học',
                  'Ngày học',
                  'Giờ vào – Giờ ra',
                  'Trạng thái',
                  <div key="stats-h" style={{ textAlign: 'center' }}>
                    Thống kê
                  </div>,
                  <div key="comp-h" style={{ textAlign: 'center' }}>
                    Hoàn thành
                  </div>,
                  'Thao tác',
                ]}
                rows={sessionRows}
                empty="Lớp này chưa có ca học nào. Hãy bấm '+ Tạo ca học' để tạo buổi điểm danh mới."
              />
            </section>
          </>
        ) : (
          <>
            <div
              style={{
                marginBottom: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <input
                ref={appendExcelRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }}
                onChange={(e) => void handleAppendExcelToClass(e)}
              />
              <button
                type="button"
                className="refresh"
                disabled={exportingExcel}
                onClick={() => void handleExportClassroomSummaryExcel(selectedClass)}
              >
                {exportingExcel ? 'Đang xuất Excel…' : 'Xuất Excel tổng hợp'}
              </button>
              <button
                type="button"
                className="refresh"
                disabled={actionBusy}
                onClick={() => openEditClassModal(selectedClass)}
              >
                Sửa lớp
              </button>
              <button
                type="button"
                className="refresh"
                disabled={actionBusy}
                onClick={() => void handleToggleClassLock(selectedClass)}
              >
                {isClassLocked ? 'Mở khóa lớp' : 'Khóa lớp'}
              </button>
              <button
                type="button"
                className="danger-button"
                disabled={actionBusy}
                onClick={() => void handleDeleteClassroom(selectedClass)}
              >
                Xóa lớp
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={isClassLocked || importingBusy}
                onClick={() => appendExcelRef.current?.click()}
              >
                {importingBusy ? 'Đang import…' : '+ Import Excel thêm SV'}
              </button>
            </div>

            <section className="panel" style={{ padding: '20px 22px', marginBottom: 20 }}>
              <span className="eyebrow">CHI TIẾT LỚP HỌC</span>
              <h2 style={{ margin: '6px 0 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
                {selectedClass.name}
                <Badge value={selectedClass.status} />
              </h2>
              <dl
                className="detail-grid"
                style={{
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '12px 24px',
                }}
              >
                <div>
                  <dt style={{ marginBottom: 4 }}>Tên giảng viên</dt>
                  <dd>{selectedClass.teacherUsername}</dd>
                </div>
                <div>
                  <dt style={{ marginBottom: 4 }}>Phòng học</dt>
                  <dd className="mono">{selectedClass.room || '—'}</dd>
                </div>
                <div>
                  <dt style={{ marginBottom: 4 }}>Tổng sinh viên</dt>
                  <dd>{selectedClass.studentCount} sinh viên</dd>
                </div>
                <div>
                  <dt style={{ marginBottom: 4 }}>Số ca học</dt>
                  <dd>{selectedClass.sessionCount} / {selectedClass.totalSessions ?? 10} buổi</dd>
                </div>
                <div>
                  <dt style={{ marginBottom: 4 }}>Số buổi được nghỉ phép</dt>
                  <dd>{selectedClass.maxExcusedAbsences ?? 2} buổi</dd>
                </div>
                <div>
                  <dt style={{ marginBottom: 4 }}>Ngày tạo</dt>
                  <dd>{formatDate(selectedClass.createdAt)}</dd>
                </div>
              </dl>
              {isClassLocked && (
                <p className="form-error" role="status" style={{ marginTop: 14, marginBottom: 0 }}>
                  Lớp học đang bị khóa — không thể import thêm sinh viên hoặc tạo ca học mới.
                </p>
              )}
            </section>

            <section className="panel table-panel">
              <div className="panel-head">
                <div>
                  <h2>Danh sách sinh viên trong lớp</h2>
                </div>
                <div className="panel-head-actions">
                  <span className="quiet-pill">{selectedClass.students.length} sinh viên</span>
                </div>
              </div>
              <DataTable
                headings={['STT', 'Mã SV', 'Họ và tên', 'Lớp hành chính', 'Số thẻ']}
                rows={rosterRows}
                empty="Chưa có sinh viên nào trong lớp. Hãy bấm '+ Import Excel thêm SV' để nạp danh sách."
              />
            </section>
          </>
        )}

        {classModal}
        {sessionModal}
        {confirmDialog && (
          <ConfirmModal
            eyebrow={confirmDialog.eyebrow}
            title={confirmDialog.title}
            message={confirmDialog.message}
            confirmLabel={confirmDialog.confirmLabel}
            tone={confirmDialog.tone}
            busy={actionBusy}
            onConfirm={() => void confirmDialog.onConfirm()}
            onCancel={() => setConfirmDialog(null)}
          />
        )}
      </>
    );
  }

  // ==================== LEVEL 1: DANH SÁCH LỚP HỌC ====================
  function toggleClassRow(id: string) {
    setSelectedClassIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllClassRows(keys: string[]) {
    setSelectedClassIds((prev) => {
      const allSelected = keys.length > 0 && keys.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) keys.forEach((id) => next.delete(id));
      else keys.forEach((id) => next.add(id));
      return next;
    });
  }

  function handleClassBulkApply() {
    const ids = Array.from(selectedClassIds).map((v) => Number(v));
    if (!classBulkAction || ids.length === 0 || classBulkBusy) return;
    const isDelete = classBulkAction === 'DELETE';
    const actionLabel = isDelete ? 'xóa' : 'khóa';
    setConfirmDialog({
      eyebrow: 'THAO TÁC HÀNG LOẠT',
      title: isDelete ? 'Xác nhận xóa lớp học' : 'Xác nhận khóa lớp học',
      message: `Bạn có chắc chắn muốn ${actionLabel} ${ids.length} lớp học đã chọn?`,
      confirmLabel: isDelete ? 'Xóa đã chọn' : 'Khóa đã chọn',
      tone: 'danger',
      onConfirm: async () => {
        setClassBulkBusy(true);
        try {
          const results = await Promise.allSettled(
            ids.map((id) => (isDelete ? deleteClassroomApi(id) : updateClassroomStatusApi(id, 'LOCKED'))),
          );
          const ok = results.filter((r) => r.status === 'fulfilled').length;
          const fail = results.length - ok;
          if (fail === 0) {
            notifyApiSuccess(`Đã ${actionLabel} thành công ${ok} lớp học.`);
          } else {
            const firstErr = results.find((r) => r.status === 'rejected');
            const errObj = firstErr && firstErr.status === 'rejected' ? firstErr.reason : null;
            const errStatus = errObj instanceof BackendApiError ? errObj.status : undefined;
            pushToast({
              type: 'error',
              status: errStatus,
              message: ACTION_FAILED_MESSAGE,
            });
          }
          setSelectedClassIds(new Set());
          setClassBulkAction('');
          if (ok > 0) setReloadKey((k) => k + 1);
          setConfirmDialog(null);
        } finally {
          setClassBulkBusy(false);
        }
      },
    });
  }

  const teacherOptions = Array.from(new Set(classrooms.map((c) => c.teacherUsername))).sort((a, b) =>
    a.localeCompare(b, 'vi'),
  );

  const filteredClassrooms = classrooms
    .filter((cls) => {
      if (classStatusFilter !== 'ALL' && cls.status !== classStatusFilter) return false;
      if (isAdmin && classTeacherFilter !== 'ALL' && cls.teacherUsername !== classTeacherFilter) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (classSort === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (classSort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      if (classSort === 'name') return a.name.localeCompare(b.name, 'vi');
      if (classSort === 'students') return b.studentCount - a.studentCount;
      return 0;
    });

  const classPerPage = 10;
  const classTotalPages = Math.max(1, Math.ceil(filteredClassrooms.length / classPerPage));
  const safeClassPage = Math.min(classPage, classTotalPages);
  const pagedClassrooms = filteredClassrooms.slice(
    (safeClassPage - 1) * classPerPage,
    safeClassPage * classPerPage,
  );
  const classRowKeys = pagedClassrooms.map((cls) => String(cls.id));
  const allClassesChecked =
    classRowKeys.length > 0 && classRowKeys.every((id) => selectedClassIds.has(id));

  const teacherByUserId = new Map(teachersList.map((t) => [t.userId, t]));

  function getTeacherParts(cls: ClassRoomSummary): { code: string; name: string } {
    const matchedTeacher = teacherByUserId.get(cls.teacherId);
    if (matchedTeacher) {
      return {
        code: matchedTeacher.teacherCode || '—',
        name: matchedTeacher.fullName || cls.teacherUsername || '—',
      };
    }
    const raw = (cls.teacherUsername ?? '').trim();
    const parsed = raw.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
    if (parsed) {
      return {
        code: parsed[2].trim(),
        name: parsed[1].trim(),
      };
    }
    return {
      code: '—',
      name: raw || '—',
    };
  }

  const classRows = pagedClassrooms.map((cls) => {
    const key = String(cls.id);
    const teacher = getTeacherParts(cls);
    return [
      <input
        key="chk"
        type="checkbox"
        className="row-checkbox"
        aria-label={`Chọn ${cls.name}`}
        checked={selectedClassIds.has(key)}
        onChange={() => toggleClassRow(key)}
      />,
      <strong key="name">{cls.name}</strong>,
      <span key="gv-code" className="mono">
        {teacher.code}
      </span>,
      <span key="gv-name">{teacher.name}</span>,
      <span key="room" className="mono">
        {cls.room || '—'}
      </span>,
      <Badge key="st" value={cls.status} />,
      <span key="sv">{cls.studentCount} SV</span>,
      <span key="sess">{cls.sessionCount} ca</span>,
      formatDate(cls.createdAt),
      <div key="actions" className="row-actions">
        <button
          type="button"
          className="act-btn act-create"
          disabled={actionBusy || classBulkBusy}
          onClick={() => {
            setSelectedClassId(cls.id);
            setClassTab('sessions');
          }}
        >
          Ca học
        </button>
        <RowActions
          disabled={actionBusy || classBulkBusy}
          isLocked={cls.status === 'LOCKED'}
          onDetail={() => {
            setSelectedClassId(cls.id);
            setClassTab('students');
          }}
          onLock={() => handleToggleClassLock(cls)}
          onEdit={() => openEditClassModal(cls)}
          onDelete={() => handleDeleteClassroom(cls)}
        />
      </div>,
    ];
  });

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>
              {isAdmin
                ? 'Danh sách lớp học'
                : `Lớp học của tôi (${currentUser?.username ?? ''})`}
            </h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filteredClassrooms.length} lớp học</span>
            <button type="button" className="primary-button" onClick={openCreateClassModal}>
              + Tạo lớp học
            </button>
          </div>
        </div>

        {listError && (
          <p className="form-error" role="alert" style={{ marginBottom: 14 }}>
            {listError}
          </p>
        )}

        <div className="table-controls">
          <label className="search-label">
            Tìm kiếm
            <input
              value={classSearch}
              onChange={(e) => {
                setClassSearch(e.target.value);
                setClassPage(1);
              }}
              placeholder="Tên, mã, nội dung…"
            />
          </label>
          <label className="filter-label">
            Bộ lọc
            <select
              value={classStatusFilter}
              onChange={(e) => {
                setClassStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'LOCKED');
                setClassPage(1);
              }}
            >
              <option value="ALL">Tất cả</option>
              <option value="ACTIVE">Hoạt động</option>
              <option value="LOCKED">Đã khóa</option>
            </select>
          </label>
          {isAdmin && teacherOptions.length > 0 && (
            <label className="filter-label">
              Giảng viên
              <select
                value={classTeacherFilter}
                onChange={(e) => {
                  setClassTeacherFilter(e.target.value);
                  setClassPage(1);
                }}
              >
                <option value="ALL">Tất cả</option>
                {teacherOptions.map((teacher) => (
                  <option key={teacher} value={teacher}>
                    {teacher}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="filter-label">
            Sắp xếp
            <select
              value={classSort}
              onChange={(e) => {
                setClassSort(
                  e.target.value as 'default' | 'newest' | 'oldest' | 'name' | 'students',
                );
                setClassPage(1);
              }}
            >
              <option value="default">Mặc định</option>
              <option value="newest">Mới nhất</option>
              <option value="oldest">Cũ nhất</option>
              <option value="name">Tên A → Z</option>
              <option value="students">Sĩ số nhiều nhất</option>
            </select>
          </label>
        </div>

        <BulkActionBar
          selectedCount={selectedClassIds.size}
          action={classBulkAction}
          busy={classBulkBusy}
          onActionChange={setClassBulkAction}
          onApply={handleClassBulkApply}
          onClear={() => setSelectedClassIds(new Set())}
        />

        {listLoading ? (
          <div className="load-state" role="status">
            Đang tải danh sách lớp học…
          </div>
        ) : (
          <>
            <DataTable
              headings={[
                <input
                  key="chk-all"
                  type="checkbox"
                  className="row-checkbox"
                  aria-label="Chọn tất cả"
                  checked={allClassesChecked}
                  onChange={() => toggleAllClassRows(classRowKeys)}
                />,
                'Tên lớp học',
                'Mã giảng viên',
                'Tên giảng viên',
                'Phòng học',
                'Trạng thái',
                'Sĩ số',
                'Số ca học',
                'Ngày tạo',
                'Thao tác',
              ]}
              rows={classRows}
              rowKeys={classRowKeys}
              selectedIds={selectedClassIds}
              selectable
              empty="Không có lớp học nào phù hợp."
            />
            <Pager
              page={safeClassPage}
              pages={classTotalPages}
              total={filteredClassrooms.length}
              onPage={setClassPage}
            />
          </>
        )}
      </section>

      {classModal}
      {sessionModal}
      {confirmDialog && (
        <ConfirmModal
          eyebrow={confirmDialog.eyebrow}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          tone={confirmDialog.tone}
          busy={actionBusy}
          onConfirm={() => void confirmDialog.onConfirm()}
          onCancel={() => setConfirmDialog(null)}
        />
      )}
    </>
  );
}
