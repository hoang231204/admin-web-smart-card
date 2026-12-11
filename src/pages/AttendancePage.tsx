import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import type {
  AttendanceCheckInStatus,
  AuthUser,
  Card,
  ClassRoom,
  ClassStudentAttendance,
  Student,
} from '../types/admin';
import { notifyApiSuccess } from '../services/api';
import { Badge } from '../components/Badge';
import { DataTable } from '../components/DataTable';

const STORAGE_KEY = 'ssc_teacher_classrooms_v1';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number(n));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function buildSeedClassrooms(
  currentUser: AuthUser | null,
  systemStudents: Student[],
  systemCards: Card[],
): ClassRoom[] {
  const ownerId = currentUser?.id ?? 1;
  const ownerUsername = currentUser?.username ?? 'teacher';
  const today = todayIso();

  const cardByStudent = new Map(
    systemCards
      .filter((c) => c.studentId && c.isCurrent)
      .map((c) => [c.studentId as string, c.cardNumber]),
  );

  const firstRealStudent = systemStudents[0];
  const sampleStudents1: ClassStudentAttendance[] = [
    {
      studentCode: firstRealStudent?.studentCode ?? 'CT070300',
      fullName: firstRealStudent?.fullName ?? 'Nguyễn Thị A',
      className: firstRealStudent?.className ?? 'CT7C',
      cardNumber:
        (firstRealStudent ? cardByStudent.get(firstRealStudent.id) : undefined) ?? 'SSC-2026-000001',
      checkInTime: '06:56:12',
      checkInStatus: 'ON_TIME',
      lateMinutes: 0,
      checkOutTime: '09:32:05',
      checkOutStatus: 'CHECKED_OUT',
    },
    {
      studentCode: 'CT070301',
      fullName: 'Trần Văn Bình',
      className: 'CT7C',
      cardNumber: 'SSC-2026-000002',
      checkInTime: '07:03:40',
      checkInStatus: 'ON_TIME',
      lateMinutes: 0,
      checkOutTime: '09:30:18',
      checkOutStatus: 'CHECKED_OUT',
    },
    {
      studentCode: 'CT070302',
      fullName: 'Lê Minh Châu',
      className: 'CT7C',
      cardNumber: 'SSC-2026-000003',
      checkInTime: '07:18:25',
      checkInStatus: 'LATE',
      lateMinutes: 18,
      checkOutTime: '09:31:10',
      checkOutStatus: 'CHECKED_OUT',
    },
    {
      studentCode: 'CT070303',
      fullName: 'Phạm Quốc Dũng',
      className: 'CT7C',
      cardNumber: 'SSC-2026-000004',
      checkInTime: '07:14:09',
      checkInStatus: 'LATE',
      lateMinutes: 14,
      checkOutTime: '09:05:00',
      checkOutStatus: 'LEFT_EARLY',
    },
    {
      studentCode: 'CT070304',
      fullName: 'Hoàng Thu Hà',
      className: 'CT7C',
      cardNumber: 'SSC-2026-000005',
      checkInTime: null,
      checkInStatus: 'ABSENT',
      lateMinutes: 0,
      checkOutTime: null,
      checkOutStatus: 'NOT_CHECKED_OUT',
    },
  ];

  const sampleStudents2: ClassStudentAttendance[] = [
    {
      studentCode: 'AT180101',
      fullName: 'Vũ Đức Hải',
      className: 'AT18A',
      cardNumber: 'SSC-2026-000011',
      checkInTime: '13:25:10',
      checkInStatus: 'ON_TIME',
      lateMinutes: 0,
      checkOutTime: null,
      checkOutStatus: 'NOT_CHECKED_OUT',
    },
    {
      studentCode: 'AT180102',
      fullName: 'Đỗ Ngọc Lan',
      className: 'AT18A',
      cardNumber: 'SSC-2026-000012',
      checkInTime: '13:47:30',
      checkInStatus: 'LATE',
      lateMinutes: 17,
      checkOutTime: null,
      checkOutStatus: 'NOT_CHECKED_OUT',
    },
    {
      studentCode: 'AT180103',
      fullName: 'Ngô Quang Minh',
      className: 'AT18A',
      cardNumber: 'SSC-2026-000013',
      checkInTime: null,
      checkInStatus: 'ABSENT',
      lateMinutes: 0,
      checkOutTime: null,
      checkOutStatus: 'NOT_CHECKED_OUT',
    },
  ];

  return [
    {
      id: 'cls-seed-1',
      name: 'Lập trình nhúng & Thẻ thông minh (L01)',
      room: 'P.302 - Nhà A2',
      date: today,
      startTime: '07:00',
      endTime: '09:30',
      lateGraceMinutes: 10,
      teacherId: ownerId,
      teacherUsername: ownerUsername,
      createdAt: new Date().toISOString(),
      students: sampleStudents1,
    },
    {
      id: 'cls-seed-2',
      name: 'An toàn hệ thống thông tin (N02)',
      room: 'P.205 - Nhà B1',
      date: today,
      startTime: '13:30',
      endTime: '16:00',
      lateGraceMinutes: 10,
      teacherId: ownerId,
      teacherUsername: ownerUsername,
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
      students: sampleStudents2,
    },
  ];
}

function loadClassroomsFromStorage(
  currentUser: AuthUser | null,
  systemStudents: Student[],
  systemCards: Card[],
): ClassRoom[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ClassRoom[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data
  }
  const seeded = buildSeedClassrooms(currentUser, systemStudents, systemCards);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // Ignore storage quota errors
  }
  return seeded;
}

function computeStats(students: ClassStudentAttendance[]) {
  const total = students.length;
  const onTime = students.filter((s) => s.checkInStatus === 'ON_TIME').length;
  const late = students.filter((s) => s.checkInStatus === 'LATE').length;
  const absent = students.filter((s) => s.checkInStatus === 'ABSENT').length;
  const checkedOut = students.filter((s) => s.checkOutStatus === 'CHECKED_OUT').length;
  const leftEarly = students.filter((s) => s.checkOutStatus === 'LEFT_EARLY').length;
  const present = onTime + late;
  const attendanceRate = total > 0 ? Math.round((present / total) * 100) : 0;
  return { total, onTime, late, absent, checkedOut, leftEarly, present, attendanceRate };
}

function normalizeColKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

async function parseStudentsFromExcelFile(
  file: File,
  cardByStudentCode: Map<string, string>,
): Promise<ClassStudentAttendance[]> {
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

  const parsed: ClassStudentAttendance[] = [];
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
      cardByStudentCode.get(studentCode.toUpperCase()) ||
      '';

    if (!studentCode || !fullName) continue;
    const upperCode = studentCode.toUpperCase();
    if (seenCodes.has(upperCode)) continue;
    seenCodes.add(upperCode);

    parsed.push({
      studentCode: upperCode,
      fullName,
      className: className || undefined,
      cardNumber: cardNumber || undefined,
      checkInTime: null,
      checkInStatus: 'ABSENT',
      lateMinutes: 0,
      checkOutTime: null,
      checkOutStatus: 'NOT_CHECKED_OUT',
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
    { MaSV: 'CT070300', HoTen: 'Nguyễn Thị A', LopHanhChinh: 'CT7C', SoThe: 'SSC-2026-000001' },
    { MaSV: 'CT070305', HoTen: 'Nguyễn Minh Khôi', LopHanhChinh: 'CT7C', SoThe: 'SSC-2026-000006' },
    { MaSV: 'CT070306', HoTen: 'Trần Thảo Vy', LopHanhChinh: 'CT7C', SoThe: 'SSC-2026-000007' },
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
  }));
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'KetQuaDiemDanh');
  const safeName = classroom.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  XLSX.writeFile(workbook, `diem_danh_${safeName}_${classroom.date}.xlsx`);
}

export function AttendancePage({
  currentUser,
  systemStudents,
  systemCards,
}: {
  currentUser: AuthUser | null;
  systemStudents: Student[];
  systemCards: Card[];
}) {
  const [classrooms, setClassrooms] = useState<ClassRoom[]>(() =>
    loadClassroomsFromStorage(currentUser, systemStudents, systemCards),
  );
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);

  // List filters
  const [classSearch, setClassSearch] = useState('');
  const [classDateFilter, setClassDateFilter] = useState('');

  // Detail filters
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AttendanceCheckInStatus>('ALL');

  // Create classroom modal
  const [createOpen, setCreateOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [dateInput, setDateInput] = useState(() => todayIso());
  const [startTimeInput, setStartTimeInput] = useState('07:00');
  const [endTimeInput, setEndTimeInput] = useState('09:30');
  const [graceInput, setGraceInput] = useState('10');
  const [importedStudents, setImportedStudents] = useState<ClassStudentAttendance[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [formError, setFormError] = useState('');

  const cardByStudentCode = useMemo(() => {
    const map = new Map<string, string>();
    const studentCodeById = new Map(systemStudents.map((s) => [s.id, s.studentCode.toUpperCase()]));
    for (const c of systemCards) {
      if (c.studentId && c.isCurrent) {
        const code = studentCodeById.get(c.studentId) ?? c.studentId.toUpperCase();
        map.set(code, c.cardNumber);
      }
    }
    return map;
  }, [systemStudents, systemCards]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(classrooms));
    } catch {
      // Ignore storage quota errors
    }
  }, [classrooms]);

  // Mỗi giáo viên chỉ xem được các lớp do chính mình tạo (ADMIN xem được tất cả)
  const isAdmin = currentUser?.role === 'ADMIN';
  const visibleClassrooms = useMemo(() => {
    const owned = isAdmin
      ? classrooms
      : classrooms.filter(
          (c) =>
            c.teacherUsername.toLowerCase() === (currentUser?.username ?? '').toLowerCase() ||
            c.teacherId === currentUser?.id,
        );

    return owned.filter((c) => {
      if (classDateFilter && c.date !== classDateFilter) return false;
      if (classSearch.trim()) {
        const q = classSearch.trim().toLowerCase();
        const hay = `${c.name} ${c.room} ${c.teacherUsername}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classrooms, isAdmin, currentUser, classDateFilter, classSearch]);

  const selectedClass = useMemo(
    () => visibleClassrooms.find((c) => c.id === selectedClassId) ?? null,
    [visibleClassrooms, selectedClassId],
  );

  async function handleCreateModalExcelChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const parsed = await parseStudentsFromExcelFile(file, cardByStudentCode);
      setImportedStudents(parsed);
      setImportFileName(file.name);
      notifyApiSuccess(`Đã đọc ${parsed.length} sinh viên từ file ${file.name}.`);
    } catch (err) {
      setImportedStudents([]);
      setImportFileName('');
      setFormError(err instanceof Error ? err.message : 'Không đọc được file Excel.');
    }
  }

  function handleCreateClassSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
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

    const grace = Math.max(0, Math.min(60, Number(graceInput) || 10));
    const newClass: ClassRoom = {
      id: `cls-${Date.now()}`,
      name: trimmedName,
      room: trimmedRoom,
      date: dateInput || todayIso(),
      startTime: startTimeInput,
      endTime: endTimeInput,
      lateGraceMinutes: grace,
      teacherId: currentUser?.id ?? 0,
      teacherUsername: currentUser?.username ?? 'teacher',
      createdAt: new Date().toISOString(),
      students: importedStudents,
    };

    setClassrooms((prev) => [newClass, ...prev]);
    setCreateOpen(false);
    setNameInput('');
    setRoomInput('');
    setImportedStudents([]);
    setImportFileName('');
    setFormError('');
    setSelectedClassId(newClass.id);
    notifyApiSuccess(`Đã tạo lớp "${newClass.name}" với ${newClass.students.length} sinh viên.`);
  }

  // ==================== VIEW 2: CHI TIẾT LỚP HỌC & ĐIỂM DANH ====================
  if (selectedClass) {
    const stats = computeStats(selectedClass.students);
    const filteredStudents = selectedClass.students.filter((s) => {
      if (statusFilter !== 'ALL' && s.checkInStatus !== statusFilter) return false;
      if (studentSearch.trim()) {
        const q = studentSearch.trim().toLowerCase();
        const hay = `${s.studentCode} ${s.fullName} ${s.cardNumber ?? ''} ${s.className ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const studentRows = filteredStudents.map((s) => [
      <span key="code" className="mono">
        {s.studentCode}
      </span>,
      <strong key="name">{s.fullName}</strong>,
      s.className || '—',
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
          {s.checkInTime ?? 'Chưa quẹt thẻ'}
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
        </div>
      </div>,
    ]);

    return (
      <>
        <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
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
                Phòng: <strong>{selectedClass.room}</strong> · Ngày: <strong>{selectedClass.date}</strong> ·
                Giờ vào: <strong>{selectedClass.startTime}</strong> · Giờ ra:{' '}
                <strong>{selectedClass.endTime}</strong> · Giáo viên:{' '}
                <strong className="mono">{selectedClass.teacherUsername}</strong>
              </p>
            </div>
            <div style={{ alignSelf: 'center' }}>
              <span className="quiet-pill">
                Chuyên cần: {stats.present}/{stats.total} ({stats.attendanceRate}%) · Đã điểm danh cuối giờ:{' '}
                {stats.checkedOut + stats.leftEarly}
              </span>
            </div>
          </div>
        </section>

        <div className="kpi-grid">
          <article className="kpi-card border-primary" style={{ padding: '16px 20px' }}>
            <div className="kpi-body">
              <span className="kpi-label text-primary" style={{ marginBottom: 6 }}>
                Tổng sĩ số
              </span>
              <span className="kpi-value">{stats.total} sinh viên</span>
            </div>
          </article>
          <article className="kpi-card border-success" style={{ padding: '16px 20px' }}>
            <div className="kpi-body">
              <span className="kpi-label text-success" style={{ marginBottom: 6 }}>
                Đúng giờ
              </span>
              <span className="kpi-value">{stats.onTime} sinh viên</span>
            </div>
          </article>
          <article className="kpi-card border-warning" style={{ padding: '16px 20px' }}>
            <div className="kpi-body">
              <span className="kpi-label text-warning" style={{ marginBottom: 6 }}>
                Muộn giờ
              </span>
              <span className="kpi-value">{stats.late} sinh viên</span>
            </div>
          </article>
          <article
            className="kpi-card border-info"
            style={{ borderLeftColor: '#e74a3b', padding: '16px 20px' }}
          >
            <div className="kpi-body">
              <span className="kpi-label text-danger" style={{ marginBottom: 6 }}>
                Vắng mặt
              </span>
              <span className="kpi-value">{stats.absent} sinh viên</span>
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
              Trạng thái đầu giờ
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AttendanceCheckInStatus)}
              >
                <option value="ALL">Tất cả ({stats.total})</option>
                <option value="ON_TIME">Đúng giờ ({stats.onTime})</option>
                <option value="LATE">Muộn giờ ({stats.late})</option>
                <option value="ABSENT">Vắng mặt ({stats.absent})</option>
              </select>
            </label>
          </div>

          <DataTable
            headings={[
              'Mã sinh viên',
              'Họ và tên',
              'Lớp',
              'Số thẻ',
              'Điểm danh đầu giờ',
              'Điểm danh cuối giờ',
            ]}
            rows={studentRows}
            empty="Lớp chưa có sinh viên nào."
          />
        </section>
      </>
    );
  }

  // ==================== VIEW 1: DANH SÁCH LỚP HỌC CỦA GIÁO VIÊN ====================
  const classRows = visibleClassrooms.map((cls) => {
    const st = computeStats(cls.students);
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
      <span key="start-time" className="mono">
        {cls.startTime}
      </span>,
      <span key="end-time" className="mono">
        {cls.endTime}
      </span>,
      <span key="total">{st.total} SV</span>,
      <div key="summary" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Badge value="ACTIVE" label={`Đúng: ${st.onTime}`} />
        <Badge value="PENDING" label={`Muộn: ${st.late}`} />
        <Badge value="REVOKED" label={`Vắng: ${st.absent}`} />
      </div>,
      <button
        key="view"
        type="button"
        className="act-btn act-detail"
        onClick={() => setSelectedClassId(cls.id)}
      >
        Xem điểm danh
      </button>,
    ];
  });

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>
              {isAdmin ? 'Danh sách lớp học & điểm danh' : `Lớp học của tôi (${currentUser?.username ?? ''})`}
            </h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{visibleClassrooms.length} lớp học</span>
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

        <div className="table-controls">
          <label className="search-label">
            Tìm kiếm lớp học
            <input
              value={classSearch}
              onChange={(e) => setClassSearch(e.target.value)}
              placeholder="Tên lớp, phòng học, giáo viên…"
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

        <DataTable
          headings={[
            'Tên lớp học',
            'Phòng học',
            'Ngày học',
            'Giờ vào',
            'Giờ ra',
            'Sĩ số',
            <div key="stats-h" style={{ textAlign: 'center' }}>Thống kê</div>,
            'Thao tác',
          ]}
          rows={classRows}
          empty="Bạn chưa tạo lớp học nào. Bấm '+ Tạo lớp học' và import danh sách sinh viên từ file Excel."
        />
      </section>

      {createOpen && (
        <div className="detail-backdrop" onClick={() => setCreateOpen(false)}>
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
                  onClick={() => setCreateOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button">
                  Tạo lớp học
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
