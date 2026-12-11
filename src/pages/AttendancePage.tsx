import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import type {
  AttendanceCheckInStatus,
  AuthUser,
  ClassRoom,
  ClassRoomSummary,
} from '../types/admin';
import {
  BackendApiError,
  createClassroomApi,
  deleteClassroomApi,
  getClassroomDetailApi,
  importClassroomStudentsApi,
  listClassroomsApi,
  notifyApiError,
  notifyApiSuccess,
  tapClassroomAttendanceApi,
  type AttendanceStudentUploadInput,
} from '../services/api';
import { Badge } from '../components/Badge';
import { DataTable } from '../components/DataTable';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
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

function downloadExcelTemplate() {
  const sampleData = [
    { MaSV: 'CT070300', HoTen: 'Nguyễn Thị A', LopHanhChinh: 'CT7C', SoThe: '' },
    { MaSV: 'CT070301', HoTen: 'Trần Văn B', LopHanhChinh: 'CT7C', SoThe: '' },
  ];
  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'DanhSachSinhVien');
  XLSX.writeFile(workbook, 'mau_danh_sach_sinh_vien.xlsx');
}

function exportAttendanceReport(classroom: ClassRoom) {
  const rows = classroom.students.map((s, idx) => ({
    STT: idx + 1,
    MaSV: s.studentCode,
    HoTen: s.fullName,
    Lop: s.className ?? '',
    SoThe: s.cardNumber ?? '',
    GioVao: s.checkInTime ?? '—',
    TrangThaiDauGio:
      s.checkInStatus === 'ON_TIME'
        ? 'Đúng giờ'
        : s.checkInStatus === 'LATE'
          ? `Muộn ${s.lateMinutes ?? 0} phút`
          : 'Vắng mặt',
    GioRa: s.checkOutTime ?? '—',
    TrangThaiCuoiGio:
      s.checkOutStatus === 'CHECKED_OUT'
        ? 'Đã ra'
        : s.checkOutStatus === 'LEFT_EARLY'
          ? 'Về sớm'
          : 'Chưa ra',
    HoanThanhBuoiHoc: s.completed ? 'Có (true)' : 'Chưa (false)',
  }));
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'KetQuaDiemDanh');
  const safeName = classroom.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  XLSX.writeFile(workbook, `diem_danh_${safeName}_${classroom.date}.xlsx`);
}

export function AttendancePage({ currentUser }: { currentUser: AuthUser | null }) {
  const isAdmin = currentUser?.role === 'ADMIN';

  // List state
  const [classrooms, setClassrooms] = useState<ClassRoomSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [classSearch, setClassSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [classDateFilter, setClassDateFilter] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Detail state
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [selectedClass, setSelectedClass] = useState<ClassRoom | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AttendanceCheckInStatus | 'COMPLETED'>('ALL');
  const [tapBusyCode, setTapBusyCode] = useState<string | null>(null);
  const [importingBusy, setImportingBusy] = useState(false);

  // Create classroom modal
  const [createOpen, setCreateOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [dateInput, setDateInput] = useState(() => todayIso());
  const [startTimeInput, setStartTimeInput] = useState('07:00');
  const [endTimeInput, setEndTimeInput] = useState('09:30');
  const [graceInput, setGraceInput] = useState('10');
  const [importedStudents, setImportedStudents] = useState<AttendanceStudentUploadInput[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const appendExcelRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(classSearch);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [classSearch]);

  // Load classroom list from API
  useEffect(() => {
    const controller = new AbortController();
    setListLoading(true);
    setListError('');
    listClassroomsApi(
      {
        date: classDateFilter || undefined,
        search: debouncedSearch || undefined,
      },
      controller.signal,
    )
      .then((list) => {
        if (!controller.signal.aborted) {
          setClassrooms(list);
        }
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
  }, [classDateFilter, debouncedSearch, reloadKey]);

  // Load selected classroom detail from API
  useEffect(() => {
    if (selectedClassId === null) {
      setSelectedClass(null);
      return;
    }
    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError('');
    getClassroomDetailApi(selectedClassId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) {
          setSelectedClass(detail);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setDetailError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được chi tiết điểm danh lớp học.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
  }, [selectedClassId, reloadKey]);

  async function handleCreateModalExcelChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const parsed = await parseStudentsFromExcelFile(file);
      setImportedStudents(parsed);
      setImportFileName(file.name);
      notifyApiSuccess(`Đã đọc ${parsed.length} sinh viên từ file ${file.name}.`);
    } catch (err) {
      setImportedStudents([]);
      setImportFileName('');
      setFormError(err instanceof Error ? err.message : 'Không đọc được file Excel.');
    }
  }

  async function handleCreateClassSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const trimmedName = nameInput.trim();
    const trimmedRoom = roomInput.trim();
    if (!trimmedName || !trimmedRoom) {
      setFormError('Vui lòng nhập đầy đủ Tên lớp và Phòng học.');
      return;
    }
    if (parseTimeToMinutes(endTimeInput) <= parseTimeToMinutes(startTimeInput)) {
      setFormError('Giờ ra phải lớn hơn giờ vào.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const created = await createClassroomApi({
        name: trimmedName,
        room: trimmedRoom,
        date: dateInput || todayIso(),
        startTime: startTimeInput,
        endTime: endTimeInput,
        lateGraceMinutes: Math.max(0, Math.min(60, Number(graceInput) || 10)),
        students: importedStudents,
      });
      setCreateOpen(false);
      setNameInput('');
      setRoomInput('');
      setImportedStudents([]);
      setImportFileName('');
      setSelectedClassId(created.id);
      setSelectedClass(created);
      setReloadKey((k) => k + 1);
      notifyApiSuccess(`Đã tạo lớp "${created.name}" (${created.students.length} sinh viên).`);
    } catch (err) {
      notifyApiError(err, 'Tạo lớp học thất bại.');
      setFormError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Tạo lớp học thất bại.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAppendExcelToSelectedClass(e: ChangeEvent<HTMLInputElement>) {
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

  async function handleTapAttendance(studentCode: string, phase: 'CHECK_IN' | 'CHECK_OUT') {
    if (!selectedClass || tapBusyCode) return;
    setTapBusyCode(`${studentCode}:${phase}`);
    try {
      const res = await tapClassroomAttendanceApi(selectedClass.id, {
        phase,
        studentCode,
      });
      setSelectedClass((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          stats: res.stats,
          students: prev.students.map((s) =>
            s.studentCode === res.record.studentCode ? res.record : s,
          ),
        };
      });
      setReloadKey((k) => k + 1);
      const chipNote = res.cardVerifiedByChip ? ' · Đã xác minh ECDSA trên chip' : '';
      const completedNote = res.record.completed ? ' · Hoàn thành buổi học!' : '';
      notifyApiSuccess(
        phase === 'CHECK_IN'
          ? `Điểm danh ĐẦU GIỜ ${studentCode} (${res.record.checkInTime})${chipNote}`
          : `Điểm danh CUỐI GIỜ ${studentCode} (${res.record.checkOutTime})${chipNote}${completedNote}`,
      );
    } catch (err) {
      notifyApiError(err, 'Điểm danh thất bại.');
    } finally {
      setTapBusyCode(null);
    }
  }

  async function handleDeleteClassroom(cls: ClassRoomSummary) {
    if (!window.confirm(`Xác nhận xóa lớp học "${cls.name}" và toàn bộ kết quả điểm danh của lớp này?`)) {
      return;
    }
    try {
      await deleteClassroomApi(cls.id);
      if (selectedClassId === cls.id) {
        setSelectedClassId(null);
        setSelectedClass(null);
      }
      setReloadKey((k) => k + 1);
      notifyApiSuccess(`Đã xóa lớp học "${cls.name}".`);
    } catch (err) {
      notifyApiError(err, 'Xóa lớp học thất bại.');
    }
  }

  // ==================== VIEW 2: CHI TIẾT LỚP HỌC & ĐIỂM DANH ====================
  if (selectedClassId !== null) {
    if (detailLoading && !selectedClass) {
      return (
        <div className="panel load-state" role="status">
          Đang tải chi tiết điểm danh lớp học…
        </div>
      );
    }
    if (detailError || !selectedClass) {
      return (
        <section className="panel" style={{ padding: 20 }}>
          <p className="form-error" role="alert">
            {detailError || 'Không tìm thấy lớp học.'}
          </p>
          <button type="button" className="refresh" onClick={() => setSelectedClassId(null)}>
            ← Quay lại danh sách lớp
          </button>
        </section>
      );
    }

    const stats = selectedClass.stats;
    const filteredStudents = selectedClass.students.filter((s) => {
      if (statusFilter === 'COMPLETED') {
        if (!s.completed) return false;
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

    const studentRows = filteredStudents.map((s) => {
      const busyIn = tapBusyCode === `${s.studentCode}:CHECK_IN`;
      const busyOut = tapBusyCode === `${s.studentCode}:CHECK_OUT`;
      return [
        <span key="code" className="mono">
          {s.studentCode}
        </span>,
        <div key="name">
          <strong>{s.fullName}</strong>
          {s.className ? (
            <div className="muted" style={{ fontSize: 12 }}>
              {s.className}
            </div>
          ) : null}
        </div>,
        <span key="card" className="mono">
          {s.cardNumber || '—'}
        </span>,
        <div key="in">
          <Badge
            value={
              s.checkInStatus === 'ON_TIME'
                ? 'ACTIVE'
                : s.checkInStatus === 'LATE'
                  ? 'PENDING'
                  : 'REVOKED'
            }
            label={
              s.checkInStatus === 'ON_TIME'
                ? 'Đúng giờ'
                : s.checkInStatus === 'LATE'
                  ? `Muộn ${s.lateMinutes ?? 0}p`
                  : 'Vắng mặt'
            }
          />
          <div className="muted mono" style={{ fontSize: 12, marginTop: 4 }}>
            {s.checkInTime ?? 'Chưa điểm danh'}
            {s.checkInCounter ? ` · #${s.checkInCounter}` : ''}
          </div>
        </div>,
        <div key="out">
          <Badge
            value={
              s.checkOutStatus === 'CHECKED_OUT'
                ? 'ACTIVE'
                : s.checkOutStatus === 'LEFT_EARLY'
                  ? 'PENDING'
                  : 'SUSPENDED'
            }
            label={
              s.checkOutStatus === 'CHECKED_OUT'
                ? 'Đã ra'
                : s.checkOutStatus === 'LEFT_EARLY'
                  ? 'Về sớm'
                  : 'Chưa ra'
            }
          />
          <div className="muted mono" style={{ fontSize: 12, marginTop: 4 }}>
            {s.checkOutTime ?? '—'}
            {s.checkOutCounter ? ` · #${s.checkOutCounter}` : ''}
          </div>
        </div>,
        <Badge
          key="comp"
          value={s.completed ? 'ACTIVE' : 'SUSPENDED'}
          label={s.completed ? 'Hoàn thành' : 'Chưa hoàn thành'}
        />,
        <div key="act" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="act-btn act-detail"
            disabled={Boolean(tapBusyCode)}
            onClick={() => void handleTapAttendance(s.studentCode, 'CHECK_IN')}
            title="Quẹt thẻ điểm danh đầu giờ (ECDSA 0x52)"
          >
            {busyIn ? 'Đang quẹt…' : 'Quẹt vào'}
          </button>
          <button
            type="button"
            className="act-btn"
            disabled={Boolean(tapBusyCode) || s.checkInStatus === 'ABSENT'}
            onClick={() => void handleTapAttendance(s.studentCode, 'CHECK_OUT')}
            title="Quẹt thẻ điểm danh cuối giờ (ECDSA 0x52)"
          >
            {busyOut ? 'Đang quẹt…' : 'Quẹt ra'}
          </button>
        </div>,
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
              setSelectedClassId(null);
              setStudentSearch('');
              setStatusFilter('ALL');
            }}
          >
            ← Quay lại danh sách lớp
          </button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              ref={appendExcelRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              style={{ display: 'none' }}
              onChange={(e) => void handleAppendExcelToSelectedClass(e)}
            />
            <button type="button" className="refresh" onClick={downloadExcelTemplate}>
              Tải Excel mẫu
            </button>
            <button
              type="button"
              className="refresh"
              disabled={importingBusy}
              onClick={() => appendExcelRef.current?.click()}
            >
              {importingBusy ? 'Đang import…' : '+ Import Excel thêm SV'}
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => exportAttendanceReport(selectedClass)}
            >
              Xuất Excel điểm danh
            </button>
          </div>
        </div>

        <section className="panel" style={{ padding: '16px 20px', marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <span className="eyebrow">CHI TIẾT LỚP HỌC & ĐIỂM DANH</span>
              <h2 style={{ margin: '4px 0 6px' }}>{selectedClass.name}</h2>
              <p className="muted" style={{ margin: 0 }}>
                Phòng: <strong>{selectedClass.room}</strong> · Ngày:{' '}
                <strong>{selectedClass.date}</strong> · Giờ vào:{' '}
                <strong>{selectedClass.startTime}</strong> · Giờ ra:{' '}
                <strong>{selectedClass.endTime}</strong> · Giáo viên:{' '}
                <strong className="mono">{selectedClass.teacherUsername}</strong>
              </p>
            </div>
            <div style={{ alignSelf: 'center' }}>
              <span className="quiet-pill">
                Hoàn thành buổi học: {stats.completed}/{stats.total} · Chuyên cần:{' '}
                {stats.attendanceRate}%
              </span>
            </div>
          </div>
        </section>

        <div className="kpi-grid">
          <article className="kpi-card border-primary">
            <div className="kpi-body">
              <span className="kpi-label text-primary">Tổng sĩ số</span>
              <span className="kpi-value">{stats.total} sinh viên</span>
              <span className="kpi-sub">
                Hoàn thành buổi học: {stats.completed} SV
              </span>
            </div>
          </article>
          <article className="kpi-card border-success">
            <div className="kpi-body">
              <span className="kpi-label text-success">Đúng giờ</span>
              <span className="kpi-value">{stats.onTime} sinh viên</span>
              <span className="kpi-sub">
                {stats.total > 0 ? Math.round((stats.onTime / stats.total) * 100) : 0}% sĩ số lớp
              </span>
            </div>
          </article>
          <article className="kpi-card border-warning">
            <div className="kpi-body">
              <span className="kpi-label text-warning">Muộn giờ</span>
              <span className="kpi-value">{stats.late} sinh viên</span>
              <span className="kpi-sub">
                Sau {selectedClass.startTime} (+{selectedClass.lateGraceMinutes} phút)
              </span>
            </div>
          </article>
          <article className="kpi-card border-info" style={{ borderLeftColor: '#e74a3b' }}>
            <div className="kpi-body">
              <span className="kpi-label text-danger">Vắng mặt</span>
              <span className="kpi-value">{stats.absent} sinh viên</span>
              <span className="kpi-sub">
                Chưa điểm danh đầu giờ · Về sớm: {stats.leftEarly}
              </span>
            </div>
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
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Mã SV, họ tên, số thẻ…"
              />
            </label>
            <label className="filter-label">
              Lọc trạng thái
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | AttendanceCheckInStatus | 'COMPLETED')
                }
              >
                <option value="ALL">Tất cả ({stats.total})</option>
                <option value="COMPLETED">Hoàn thành buổi học ({stats.completed})</option>
                <option value="ON_TIME">Đúng giờ ({stats.onTime})</option>
                <option value="LATE">Muộn giờ ({stats.late})</option>
                <option value="ABSENT">Vắng mặt ({stats.absent})</option>
              </select>
            </label>
          </div>

          <DataTable
            headings={[
              'Mã SV',
              'Họ và tên',
              'Số thẻ',
              'Điểm danh đầu giờ',
              'Điểm danh cuối giờ',
              'Hoàn thành',
              'Đầu đọc thẻ',
            ]}
            rows={studentRows}
            empty="Lớp chưa có sinh viên nào. Hãy bấm '+ Import Excel thêm SV' để nạp danh sách."
          />
        </section>
      </>
    );
  }

  // ==================== VIEW 1: DANH SÁCH LỚP HỌC ====================
  const classRows = classrooms.map((cls) => {
    const st = cls.stats;
    return [
      <div key="name">
        <strong>{cls.name}</strong>
        <div className="muted" style={{ fontSize: 12 }}>
          GV: <span className="mono">{cls.teacherUsername}</span>
        </div>
      </div>,
      cls.room,
      <span key="date" className="mono">
        {cls.date}
      </span>,
      <span key="time" className="mono">
        {cls.startTime} – {cls.endTime}
      </span>,
      <span key="total">{st.total} SV</span>,
      <div key="summary" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Badge value="ACTIVE" label={`Đúng: ${st.onTime}`} />
        <Badge value="PENDING" label={`Muộn: ${st.late}`} />
        <Badge value="REVOKED" label={`Vắng: ${st.absent}`} />
      </div>,
      <div key="actions" style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          className="act-btn act-detail"
          onClick={() => setSelectedClassId(cls.id)}
        >
          Xem điểm danh
        </button>
        <button
          type="button"
          className="act-btn act-delete"
          onClick={() => void handleDeleteClassroom(cls)}
        >
          Xóa
        </button>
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
                ? 'Danh sách lớp học & điểm danh'
                : `Lớp học của tôi (${currentUser?.username ?? ''})`}
            </h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{classrooms.length} lớp học</span>
            <button type="button" className="refresh" onClick={downloadExcelTemplate}>
              Tải Excel mẫu
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                setFormError('');
                setCreateOpen(true);
              }}
            >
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
            Tìm kiếm lớp học
            <input
              value={classSearch}
              onChange={(e) => setClassSearch(e.target.value)}
              placeholder="Tên lớp, phòng học…"
            />
          </label>
          <label className="filter-label">
            Ngày học
            <input
              type="date"
              value={classDateFilter}
              onChange={(e) => setClassDateFilter(e.target.value)}
            />
          </label>
        </div>

        {listLoading ? (
          <div className="load-state" role="status">
            Đang tải danh sách lớp học…
          </div>
        ) : (
          <DataTable
            headings={[
              'Tên lớp học',
              'Phòng học',
              'Ngày học',
              'Giờ vào – Giờ ra',
              'Sĩ số',
              'Thống kê (Đúng / Muộn / Vắng)',
              'Thao tác',
            ]}
            rows={classRows}
            empty="Chưa có lớp học nào. Bấm '+ Tạo lớp học' và import danh sách sinh viên từ file Excel."
          />
        )}
      </section>

      {createOpen && (
        <div className="detail-backdrop" onClick={() => !saving && setCreateOpen(false)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Tạo lớp học mới"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-detail"
              type="button"
              disabled={saving}
              onClick={() => setCreateOpen(false)}
              aria-label="Đóng biểu mẫu"
            >
              ×
            </button>
            <span className="eyebrow">QUẢN LÝ LỚP HỌC · GIÁO VIÊN</span>
            <h2>Tạo lớp học mới</h2>

            <form onSubmit={handleCreateClassSubmit} className="student-form">
              <label>
                Tên lớp học *
                <input
                  required
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="vd: Lập trình nhúng & Thẻ thông minh (L01)"
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label>
                  Phòng học *
                  <input
                    required
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    placeholder="vd: P.302 - Nhà A2"
                  />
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

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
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
                <label>
                  Cho phép trễ (phút)
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={graceInput}
                    onChange={(e) => setGraceInput(e.target.value)}
                  />
                </label>
              </div>

              <label>
                Import danh sách sinh viên từ file Excel (.xlsx, .xls, .csv)
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => void handleCreateModalExcelChange(e)}
                />
                <small className="muted">
                  File Excel cần có cột <code>MaSV</code> (hoặc <code>Mã SV</code>) và{' '}
                  <code>HoTen</code> (hoặc <code>Họ tên</code>).{' '}
                  <button
                    type="button"
                    style={{
                      border: 'none',
                      background: 'none',
                      color: '#4e73df',
                      textDecoration: 'underline',
                      cursor: 'pointer',
                      padding: 0,
                      fontWeight: 600,
                    }}
                    onClick={downloadExcelTemplate}
                  >
                    Tải file mẫu (.xlsx)
                  </button>
                </small>
              </label>

              {importedStudents.length > 0 && (
                <div className="notice" role="status">
                  Đã đọc <strong>{importedStudents.length} sinh viên</strong> từ{' '}
                  <code className="mono">{importFileName}</code> (vd:{' '}
                  {importedStudents
                    .slice(0, 3)
                    .map((s) => `${s.studentCode} - ${s.fullName}`)
                    .join(', ')}
                  {importedStudents.length > 3 ? '…' : ''}).
                </div>
              )}

              {formError && (
                <p className="form-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="form-actions">
                <button
                  type="button"
                  className="refresh"
                  disabled={saving}
                  onClick={() => setCreateOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={saving}>
                  {saving ? 'Đang tạo lớp…' : 'Tạo lớp học'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
