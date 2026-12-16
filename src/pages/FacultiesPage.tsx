import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, FacultyItem, MajorItem, StudentClassItem } from '../types/admin';
import {
  BackendApiError,
  createFacultyApi,
  createMajorApi,
  createStudentClassApi,
  deleteFacultyApi,
  deleteMajorApi,
  deleteStudentClassApi,
  hasPermission,
  listFacultiesApi,
  notifyApiError,
  notifyApiSuccess,
  updateFacultyApi,
  updateFacultyStatusApi,
  updateMajorApi,
  updateStudentClassApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { Badge } from '../components/Badge';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';
import { Pager } from '../components/Pager';
import { RowActions } from '../components/RowActions';

const PAGE_SIZE = 10;

export function FacultiesPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canCreate = hasPermission(currentUser, 'faculty_create');
  const canEdit = hasPermission(currentUser, 'faculty_edit');
  const canDelete = hasPermission(currentUser, 'faculty_delete');

  const [faculties, setFaculties] = useState<FacultyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'LOCKED'>('ALL');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  // Selected faculty for drill-down (Majors & Classes)
  const [selectedFacultyId, setSelectedFacultyId] = useState<number | null>(null);

  // Faculty modal
  const [facultyModalOpen, setFacultyModalOpen] = useState(false);
  const [editingFaculty, setEditingFaculty] = useState<FacultyItem | null>(null);
  const [facultyCode, setFacultyCode] = useState('');
  const [facultyName, setFacultyName] = useState('');
  const [savingFaculty, setSavingFaculty] = useState(false);
  const [facultyFormError, setFacultyFormError] = useState('');

  // Major modal
  const [majorModalOpen, setMajorModalOpen] = useState(false);
  const [editingMajor, setEditingMajor] = useState<MajorItem | null>(null);
  const [majorName, setMajorName] = useState('');
  const [savingMajor, setSavingMajor] = useState(false);
  const [majorFormError, setMajorFormError] = useState('');

  // Class modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [classTargetMajor, setClassTargetMajor] = useState<MajorItem | null>(null);
  const [editingClass, setEditingClass] = useState<StudentClassItem | null>(null);
  const [className, setClassName] = useState('');
  const [savingClass, setSavingClass] = useState(false);
  const [classFormError, setClassFormError] = useState('');

  const [busy, setBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    listFacultiesApi({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setFaculties(list);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách khoa.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const selectedFaculty =
    selectedFacultyId !== null
      ? faculties.find((f) => f.id === selectedFacultyId) ?? null
      : null;

  // ---------- Faculty Handlers ----------
  function openCreateFaculty() {
    setEditingFaculty(null);
    setFacultyCode('');
    setFacultyName('');
    setFacultyFormError('');
    setFacultyModalOpen(true);
  }

  function openEditFaculty(item: FacultyItem) {
    setEditingFaculty(item);
    setFacultyCode(item.code);
    setFacultyName(item.name);
    setFacultyFormError('');
    setFacultyModalOpen(true);
  }

  async function handleFacultySubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingFaculty) return;
    const cleanCode = facultyCode.trim().toUpperCase();
    const cleanName = facultyName.trim();
    if (!cleanCode) {
      setFacultyFormError('Vui lòng nhập mã khoa.');
      return;
    }
    if (!cleanName) {
      setFacultyFormError('Vui lòng nhập tên khoa.');
      return;
    }
    setSavingFaculty(true);
    setFacultyFormError('');
    try {
      if (editingFaculty) {
        await updateFacultyApi(editingFaculty.id, { code: cleanCode, name: cleanName });
        notifyApiSuccess(`Đã cập nhật khoa ${cleanName} (${cleanCode}).`);
      } else {
        await createFacultyApi({ code: cleanCode, name: cleanName });
        notifyApiSuccess(`Đã thêm khoa ${cleanName} (${cleanCode}).`);
      }
      setFacultyModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể lưu thông tin khoa.');
      setFacultyFormError(err instanceof Error ? err.message : 'Không thể lưu thông tin khoa.');
    } finally {
      setSavingFaculty(false);
    }
  }

  function handleToggleFacultyLock(item: FacultyItem) {
    const nextStatus: 'ACTIVE' | 'LOCKED' = item.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    setConfirmDialog({
      eyebrow: nextStatus === 'LOCKED' ? 'KHÓA KHOA' : 'MỞ KHÓA KHOA',
      title: nextStatus === 'LOCKED' ? 'Xác nhận khóa khoa' : 'Xác nhận mở khóa khoa',
      message: `Bạn có chắc chắn muốn ${nextStatus === 'LOCKED' ? 'khóa' : 'mở khóa'} khoa ${item.name} (${item.code})?`,
      confirmLabel: nextStatus === 'LOCKED' ? 'Khóa' : 'Mở khóa',
      tone: nextStatus === 'LOCKED' ? 'danger' : 'primary',
      onConfirm: async () => {
        setBusy(true);
        try {
          await updateFacultyStatusApi(item.id, nextStatus);
          notifyApiSuccess(
            `${nextStatus === 'LOCKED' ? 'Đã khóa' : 'Đã mở khóa'} khoa ${item.name}.`,
          );
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err);
          setConfirmDialog(null);
        } finally {
          setBusy(false);
        }
      },
    });
  }

  function handleDeleteFaculty(item: FacultyItem) {
    setConfirmDialog({
      eyebrow: 'XÓA KHOA',
      title: 'Xác nhận xóa khoa',
      message: `Bạn có chắc chắn muốn xóa khoa "${item.name}" (${item.code})? Toàn bộ ${item.majorCount} ngành học và ${item.classCount} lớp trực thuộc cũng sẽ bị xóa.`,
      confirmLabel: 'Xóa khoa',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(true);
        try {
          await deleteFacultyApi(item.id);
          if (selectedFacultyId === item.id) setSelectedFacultyId(null);
          notifyApiSuccess(`Đã xóa khoa ${item.name}.`);
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err);
          setConfirmDialog(null);
        } finally {
          setBusy(false);
        }
      },
    });
  }

  // ---------- Major Handlers ----------
  function openCreateMajor() {
    setEditingMajor(null);
    setMajorName('');
    setMajorFormError('');
    setMajorModalOpen(true);
  }

  function openEditMajor(major: MajorItem) {
    setEditingMajor(major);
    setMajorName(major.name);
    setMajorFormError('');
    setMajorModalOpen(true);
  }

  async function handleMajorSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFaculty || savingMajor) return;
    const clean = majorName.trim();
    if (!clean) {
      setMajorFormError('Vui lòng nhập tên ngành học.');
      return;
    }
    setSavingMajor(true);
    setMajorFormError('');
    try {
      if (editingMajor) {
        await updateMajorApi(editingMajor.id, clean);
        notifyApiSuccess(`Đã cập nhật ngành "${clean}".`);
      } else {
        await createMajorApi(selectedFaculty.id, clean);
        notifyApiSuccess(`Đã thêm ngành "${clean}" vào khoa ${selectedFaculty.name}.`);
      }
      setMajorModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể lưu ngành học.');
      setMajorFormError(err instanceof Error ? err.message : 'Không thể lưu ngành học.');
    } finally {
      setSavingMajor(false);
    }
  }

  function handleDeleteMajor(major: MajorItem) {
    setConfirmDialog({
      eyebrow: 'XÓA NGÀNH HỌC',
      title: 'Xác nhận xóa ngành học',
      message: `Bạn có chắc chắn muốn xóa ngành "${major.name}" cùng toàn bộ ${major.classes.length} lớp thuộc ngành này?`,
      confirmLabel: 'Xóa ngành',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(true);
        try {
          await deleteMajorApi(major.id);
          notifyApiSuccess(`Đã xóa ngành "${major.name}".`);
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err);
          setConfirmDialog(null);
        } finally {
          setBusy(false);
        }
      },
    });
  }

  // ---------- Student Class Handlers ----------
  function openCreateClass(major: MajorItem) {
    setClassTargetMajor(major);
    setEditingClass(null);
    setClassName('');
    setClassFormError('');
    setClassModalOpen(true);
  }

  function openEditClass(major: MajorItem, cls: StudentClassItem) {
    setClassTargetMajor(major);
    setEditingClass(cls);
    setClassName(cls.name);
    setClassFormError('');
    setClassModalOpen(true);
  }

  async function handleClassSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!classTargetMajor || savingClass) return;
    const clean = className.trim();
    if (!clean) {
      setClassFormError('Vui lòng nhập tên lớp.');
      return;
    }
    setSavingClass(true);
    setClassFormError('');
    try {
      if (editingClass) {
        await updateStudentClassApi(editingClass.id, clean);
        notifyApiSuccess(`Đã cập nhật lớp "${clean}".`);
      } else {
        await createStudentClassApi(classTargetMajor.id, clean);
        notifyApiSuccess(`Đã thêm lớp "${clean}" vào ngành ${classTargetMajor.name}.`);
      }
      setClassModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể lưu lớp.');
      setClassFormError(err instanceof Error ? err.message : 'Không thể lưu lớp.');
    } finally {
      setSavingClass(false);
    }
  }

  function handleDeleteClass(cls: StudentClassItem) {
    setConfirmDialog({
      eyebrow: 'XÓA LỚP',
      title: 'Xác nhận xóa lớp',
      message: `Bạn có chắc chắn muốn xóa lớp "${cls.name}"?`,
      confirmLabel: 'Xóa lớp',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(true);
        try {
          await deleteStudentClassApi(cls.id);
          notifyApiSuccess(`Đã xóa lớp "${cls.name}".`);
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err);
          setConfirmDialog(null);
        } finally {
          setBusy(false);
        }
      },
    });
  }

  // ---------- Modals ----------
  const modals = (
    <>
      {facultyModalOpen && (
        <div className="detail-backdrop" onClick={() => !savingFaculty && setFacultyModalOpen(false)}>
          <aside className="detail-panel" onClick={(e) => e.stopPropagation()}>
            <button
              className="close-detail"
              type="button"
              disabled={savingFaculty}
              onClick={() => setFacultyModalOpen(false)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">{editingFaculty ? 'CẬP NHẬT KHOA' : 'THÊM KHOA MỚI'}</span>
            <h2>{editingFaculty ? editingFaculty.name : 'Thêm khoa mới'}</h2>

            <form className="student-form" onSubmit={(e) => void handleFacultySubmit(e)}>
              <label>
                Mã khoa * (dùng để tự sinh mã SV, VD: CT → CT26000)
                <input
                  required
                  maxLength={16}
                  value={facultyCode}
                  onChange={(e) => setFacultyCode(e.target.value)}
                  placeholder="VD: CT"
                />
              </label>
              <label>
                Tên khoa *
                <input
                  required
                  maxLength={150}
                  value={facultyName}
                  onChange={(e) => setFacultyName(e.target.value)}
                  placeholder="VD: Công nghệ thông tin"
                />
              </label>

              {facultyFormError && (
                <p className="form-error" role="alert">
                  {facultyFormError}
                </p>
              )}

              <div className="form-actions">
                <button
                  type="button"
                  className="refresh"
                  disabled={savingFaculty}
                  onClick={() => setFacultyModalOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={savingFaculty}>
                  {savingFaculty ? 'Đang lưu…' : editingFaculty ? 'Lưu thay đổi' : 'Tạo khoa'}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {majorModalOpen && selectedFaculty && (
        <div className="detail-backdrop" onClick={() => !savingMajor && setMajorModalOpen(false)}>
          <aside className="detail-panel" onClick={(e) => e.stopPropagation()}>
            <button
              className="close-detail"
              type="button"
              disabled={savingMajor}
              onClick={() => setMajorModalOpen(false)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">KHOA {selectedFaculty.name.toUpperCase()}</span>
            <h2>{editingMajor ? 'Sửa ngành học' : 'Thêm ngành học mới'}</h2>

            <form className="student-form" onSubmit={(e) => void handleMajorSubmit(e)}>
              <label>
                Tên ngành học *
                <input
                  required
                  maxLength={150}
                  value={majorName}
                  onChange={(e) => setMajorName(e.target.value)}
                  placeholder="VD: Trí tuệ nhân tạo"
                />
              </label>

              {majorFormError && (
                <p className="form-error" role="alert">
                  {majorFormError}
                </p>
              )}

              <div className="form-actions">
                <button
                  type="button"
                  className="refresh"
                  disabled={savingMajor}
                  onClick={() => setMajorModalOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={savingMajor}>
                  {savingMajor ? 'Đang lưu…' : editingMajor ? 'Lưu thay đổi' : 'Thêm ngành'}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {classModalOpen && classTargetMajor && (
        <div className="detail-backdrop" onClick={() => !savingClass && setClassModalOpen(false)}>
          <aside className="detail-panel" onClick={(e) => e.stopPropagation()}>
            <button
              className="close-detail"
              type="button"
              disabled={savingClass}
              onClick={() => setClassModalOpen(false)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">NGÀNH {classTargetMajor.name.toUpperCase()}</span>
            <h2>{editingClass ? 'Sửa tên lớp' : 'Thêm lớp mới'}</h2>

            <form className="student-form" onSubmit={(e) => void handleClassSubmit(e)}>
              <label>
                Tên lớp *
                <input
                  required
                  maxLength={100}
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="VD: CT7-1"
                />
              </label>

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
                  {savingClass ? 'Đang lưu…' : editingClass ? 'Lưu thay đổi' : 'Thêm lớp'}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {confirmDialog && (
        <ConfirmModal
          eyebrow={confirmDialog.eyebrow}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          tone={confirmDialog.tone}
          busy={busy}
          onConfirm={() => void confirmDialog.onConfirm()}
          onCancel={() => setConfirmDialog(null)}
        />
      )}
    </>
  );

  // ==================== LEVEL 2: CHI TIẾT KHOA (NGÀNH & LỚP) ====================
  if (selectedFaculty) {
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
            onClick={() => setSelectedFacultyId(null)}
          >
            ← Quay lại danh sách khoa
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {canEdit && (
              <button
                type="button"
                className="refresh"
                onClick={() => openEditFaculty(selectedFaculty)}
              >
                Sửa khoa
              </button>
            )}
            {canEdit && (
              <button type="button" className="primary-button" onClick={openCreateMajor}>
                + Thêm ngành học
              </button>
            )}
          </div>
        </div>

        <section
          className="panel"
          style={{ padding: '18px 22px', marginBottom: 20, borderLeft: '4px solid var(--sb-primary)' }}
        >
          <span className="eyebrow">QUẢN LÝ KHOA · NGÀNH HỌC · LỚP</span>
          <h2 style={{ margin: '6px 0 8px', display: 'flex', alignItems: 'center', gap: 10 }}>
            {selectedFaculty.name}
            <span className="mono att-class-chip">{selectedFaculty.code}</span>
            <Badge value={selectedFaculty.status} />
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Tổng số ngành: <strong>{selectedFaculty.majorCount}</strong> · Tổng số lớp:{' '}
            <strong>{selectedFaculty.classCount}</strong> · Tiền tố mã sinh viên:{' '}
            <strong className="mono">{selectedFaculty.code}26xxx</strong>
          </p>
        </section>

        {selectedFaculty.majors.length === 0 ? (
          <section className="panel" style={{ padding: 28, textAlign: 'center' }}>
            <p className="muted" style={{ marginBottom: 12 }}>
              Khoa này chưa có ngành học nào. Hãy thêm ngành học trước, sau đó thêm các lớp vào từng ngành.
            </p>
            {canEdit && (
              <button type="button" className="primary-button" onClick={openCreateMajor}>
                + Thêm ngành học đầu tiên
              </button>
            )}
          </section>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            {selectedFaculty.majors.map((major) => (
              <section key={major.id} className="panel" style={{ padding: '18px 20px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    marginBottom: 12,
                  }}
                >
                  <div>
                    <span className="eyebrow">NGÀNH HỌC</span>
                    <h3 style={{ margin: '4px 0 0', fontSize: 17 }}>
                      {major.name}{' '}
                      <span className="quiet-pill" style={{ marginLeft: 8 }}>
                        {major.classes.length} lớp
                      </span>
                    </h3>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {canEdit && (
                      <button
                        type="button"
                        className="act-btn act-create"
                        onClick={() => openCreateClass(major)}
                      >
                        + Thêm lớp
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        className="act-btn act-edit"
                        onClick={() => openEditMajor(major)}
                      >
                        Sửa ngành
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="act-btn act-delete"
                        onClick={() => handleDeleteMajor(major)}
                      >
                        Xóa ngành
                      </button>
                    )}
                  </div>
                </div>

                {major.classes.length === 0 ? (
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    Chưa có lớp nào trong ngành này. Bấm &quot;+ Thêm lớp&quot; để tạo mới.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {major.classes.map((cls) => (
                      <div
                        key={cls.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 12px',
                          borderRadius: 10,
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <strong className="mono" style={{ fontSize: 13.5, color: '#1e293b' }}>
                          {cls.name}
                        </strong>
                        {canEdit && (
                          <button
                            type="button"
                            className="row-action"
                            style={{ fontSize: 12 }}
                            onClick={() => openEditClass(major, cls)}
                          >
                            Sửa
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="row-action"
                            style={{ fontSize: 12, color: '#e74a3b' }}
                            onClick={() => handleDeleteClass(cls)}
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

        {modals}
      </>
    );
  }

  // ==================== LEVEL 1: DANH SÁCH KHOA ====================
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = faculties.filter((item) => {
    if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
    if (!normalizedQuery) return true;
    return `${item.code} ${item.name} ${item.majors.map((m) => m.name).join(' ')}`
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Danh sách khoa</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filtered.length} khoa</span>
            {canCreate && (
              <button className="primary-button" type="button" onClick={openCreateFaculty}>
                + Thêm khoa
              </button>
            )}
          </div>
        </div>

        <div className="table-controls">
          <label className="search-label">
            Tìm kiếm
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Mã khoa, tên khoa, tên ngành…"
            />
          </label>
          <label className="filter-label">
            Trạng thái
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'LOCKED');
                setPage(1);
              }}
            >
              <option value="ALL">Tất cả</option>
              <option value="ACTIVE">Hoạt động</option>
              <option value="LOCKED">Đã khóa</option>
            </select>
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </p>
        )}

        {loading ? (
          <div className="panel-state">Đang tải danh sách khoa…</div>
        ) : (
          <>
            <DataTable
              headings={[
                'Mã khoa',
                'Tên khoa',
                'Số ngành',
                'Số lớp',
                'Trạng thái',
                'Ngày tạo',
                'Thao tác',
              ]}
              rows={paged.map((item) => [
                <strong key="code" className="mono">
                  {item.code}
                </strong>,
                <strong key="name">{item.name}</strong>,
                `${item.majorCount} ngành`,
                `${item.classCount} lớp`,
                <Badge key="st" value={item.status} />,
                formatDate(item.createdAt),
                <RowActions
                  key="act"
                  isLocked={item.status === 'LOCKED'}
                  disabled={busy}
                  showLock={canEdit}
                  showEdit={canEdit}
                  showDelete={canDelete}
                  onDetail={() => setSelectedFacultyId(item.id)}
                  onLock={() => handleToggleFacultyLock(item)}
                  onEdit={() => openEditFaculty(item)}
                  onDelete={() => handleDeleteFaculty(item)}
                />,
              ])}
              rowKeys={paged.map((i) => String(i.id))}
              empty="Chưa có khoa nào. Nhấn '+ Thêm khoa' để tạo mới."
            />
            <Pager page={safePage} pages={totalPages} total={filtered.length} onPage={setPage} />
          </>
        )}
      </section>

      {modals}
    </>
  );
}
