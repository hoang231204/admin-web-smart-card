import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, FacultyItem, TeacherItem } from '../types/admin';
import {
  ACTION_FAILED_MESSAGE,
  BackendApiError,
  createTeacherApi,
  deleteTeacherApi,
  hasPermission,
  listFacultiesApi,
  listTeachersApi,
  notifyApiError,
  notifyApiSuccess,
  updateTeacherApi,
  updateTeacherStatusApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { pushToast } from '../utils/toast';
import { Badge } from '../components/Badge';
import { BulkActionBar, type BulkAction } from '../components/BulkActionBar';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';
import { Pager } from '../components/Pager';
import { RowActions } from '../components/RowActions';

const PAGE_SIZE = 10;

export function TeachersPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canCreate = hasPermission(currentUser, 'teacher_create');
  const canEdit = hasPermission(currentUser, 'teacher_edit');
  const canDelete = hasPermission(currentUser, 'teacher_delete');

  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [facultiesList, setFacultiesList] = useState<FacultyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'LOCKED'>('ALL');
  const [sort, setSort] = useState<'default' | 'newest' | 'oldest' | 'name-asc' | 'name-desc'>('default');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction>('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [detailTeacher, setDetailTeacher] = useState<TeacherItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherItem | null>(null);

  const [teacherCode, setTeacherCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    Promise.all([
      listTeachersApi({}, controller.signal),
      listFacultiesApi({ status: 'ACTIVE' }, controller.signal).catch(() => [] as FacultyItem[]),
    ])
      .then(([list, fList]) => {
        if (!controller.signal.aborted) {
          setTeachers(list);
          setFacultiesList(fList);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách giảng viên.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  function openCreate() {
    setEditing(null);
    setTeacherCode('');
    setFullName('');
    setEmail('');
    setPhone('');
    setDepartment('');
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(item: TeacherItem) {
    setDetailTeacher(null);
    setEditing(item);
    setTeacherCode(item.teacherCode);
    setFullName(item.fullName);
    setEmail(item.email ?? '');
    setPhone(item.phone ?? '');
    setDepartment(item.department ?? '');
    setFormError('');
    setFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    if (!fullName.trim()) {
      setFormError('Vui lòng nhập họ tên giảng viên.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateTeacherApi(editing.userId, {
          teacherCode: teacherCode.trim().toUpperCase(),
          fullName: fullName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          department: department.trim() || null,
        });
        notifyApiSuccess(`Đã cập nhật giảng viên ${fullName.trim()}.`);
      } else {
        const created = await createTeacherApi({
          fullName: fullName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          department: department.trim() || null,
        });
        notifyApiSuccess(`Đã thêm giảng viên ${created.fullName} (${created.teacherCode}).`);
      }
      setFormOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể lưu thông tin giảng viên.');
      setFormError(err instanceof Error ? err.message : 'Không thể lưu thông tin giảng viên.');
    } finally {
      setSaving(false);
    }
  }

  function handleToggleLock(item: TeacherItem) {
    const nextStatus: 'ACTIVE' | 'LOCKED' = item.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    setConfirmDialog({
      eyebrow: nextStatus === 'LOCKED' ? 'KHÓA GIẢNG VIÊN' : 'MỞ KHÓA GIẢNG VIÊN',
      title: nextStatus === 'LOCKED' ? 'Xác nhận khóa giảng viên' : 'Xác nhận mở khóa giảng viên',
      message: `Bạn có chắc chắn muốn ${nextStatus === 'LOCKED' ? 'khóa' : 'mở khóa'} giảng viên ${item.fullName} (${item.teacherCode})?`,
      confirmLabel: nextStatus === 'LOCKED' ? 'Khóa' : 'Mở khóa',
      tone: nextStatus === 'LOCKED' ? 'danger' : 'primary',
      onConfirm: async () => {
        setBusyId(item.userId);
        try {
          await updateTeacherStatusApi(item.userId, nextStatus);
          notifyApiSuccess(
            `${nextStatus === 'LOCKED' ? 'Đã khóa' : 'Đã mở khóa'} giảng viên ${item.fullName}.`,
          );
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err, 'Không thể cập nhật trạng thái giảng viên.');
          setConfirmDialog(null);
        } finally {
          setBusyId(null);
        }
      },
    });
  }

  function handleDelete(item: TeacherItem) {
    setConfirmDialog({
      eyebrow: 'XÓA GIẢNG VIÊN',
      title: 'Xác nhận xóa giảng viên',
      message: `Bạn có chắc chắn muốn xóa giảng viên ${item.fullName} (${item.teacherCode})? Tài khoản đăng nhập của giảng viên này cũng sẽ bị xóa.`,
      confirmLabel: 'Xóa',
      tone: 'danger',
      onConfirm: async () => {
        setBusyId(item.userId);
        try {
          await deleteTeacherApi(item.userId);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(String(item.userId));
            return next;
          });
          notifyApiSuccess(`Đã xóa giảng viên ${item.fullName}.`);
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err, 'Không thể xóa giảng viên.');
          setConfirmDialog(null);
        } finally {
          setBusyId(null);
        }
      },
    });
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll(keys: string[]) {
    setSelectedIds((prev) => {
      const allSelected = keys.length > 0 && keys.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) keys.forEach((id) => next.delete(id));
      else keys.forEach((id) => next.add(id));
      return next;
    });
  }

  function handleBulkApply() {
    const ids = Array.from(selectedIds).map((v) => Number(v));
    if (!bulkAction || ids.length === 0 || bulkBusy) return;
    const isDelete = bulkAction === 'DELETE';
    const actionLabel = isDelete ? 'xóa' : 'khóa';
    setConfirmDialog({
      eyebrow: 'THAO TÁC HÀNG LOẠT',
      title: isDelete ? 'Xác nhận xóa giảng viên' : 'Xác nhận khóa giảng viên',
      message: `Bạn có chắc chắn muốn ${actionLabel} ${ids.length} giảng viên đã chọn?`,
      confirmLabel: isDelete ? 'Xóa đã chọn' : 'Khóa đã chọn',
      tone: 'danger',
      onConfirm: async () => {
        setBulkBusy(true);
        try {
          const results = await Promise.allSettled(
            ids.map((id) => (isDelete ? deleteTeacherApi(id) : updateTeacherStatusApi(id, 'LOCKED'))),
          );
          const ok = results.filter((r) => r.status === 'fulfilled').length;
          const fail = results.length - ok;
          if (fail === 0) {
            notifyApiSuccess(`Đã ${actionLabel} thành công ${ok} giảng viên.`);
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
          setSelectedIds(new Set());
          setBulkAction('');
          if (ok > 0) setReloadKey((k) => k + 1);
          setConfirmDialog(null);
        } finally {
          setBulkBusy(false);
        }
      },
    });
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = teachers
    .filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      return `${item.teacherCode} ${item.fullName} ${item.username} ${item.email ?? ''} ${item.department ?? ''}`
        .toLowerCase()
        .includes(normalizedQuery);
    })
    .sort((a, b) => {
      if (sort === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      if (sort === 'name-asc') return a.fullName.localeCompare(b.fullName, 'vi');
      if (sort === 'name-desc') return b.fullName.localeCompare(a.fullName, 'vi');
      return 0;
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rowKeys = paged.map((i) => String(i.userId));
  const allChecked = rowKeys.length > 0 && rowKeys.every((id) => selectedIds.has(id));

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Danh sách giảng viên</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filtered.length} bản ghi</span>
            {canCreate && (
              <button className="primary-button" type="button" onClick={openCreate}>
                + Thêm giảng viên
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
              placeholder="Tên, mã, nội dung…"
            />
          </label>
          <label className="filter-label">
            Bộ lọc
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
          <label className="filter-label">
            Sắp xếp
            <select
              value={sort}
              onChange={(e) => {
                setSort(
                  e.target.value as 'default' | 'newest' | 'oldest' | 'name-asc' | 'name-desc',
                );
                setPage(1);
              }}
            >
              <option value="default">Mặc định</option>
              <option value="newest">Mới nhất</option>
              <option value="oldest">Cũ nhất</option>
              <option value="name-asc">Tên A → Z</option>
              <option value="name-desc">Tên Z → A</option>
            </select>
          </label>
        </div>

        <BulkActionBar
          selectedCount={selectedIds.size}
          action={bulkAction}
          busy={bulkBusy}
          allowDelete={canDelete}
          allowLock={canEdit}
          onActionChange={setBulkAction}
          onApply={handleBulkApply}
          onClear={() => setSelectedIds(new Set())}
        />

        {error && (
          <p className="form-error" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </p>
        )}

        {loading ? (
          <div className="panel-state">Đang tải danh sách giảng viên…</div>
        ) : (
          <>
            <DataTable
              headings={[
                <input
                  key="chk-all"
                  type="checkbox"
                  className="row-checkbox"
                  aria-label="Chọn tất cả"
                  checked={allChecked}
                  onChange={() => toggleAll(rowKeys)}
                />,
                'Mã GV',
                'Họ và tên',
                'Tài khoản',
                'Khoa',
                'Số lớp',
                'Trạng thái',
                'Ngày tạo',
                'Thao tác',
              ]}
              rows={paged.map((item) => {
                const key = String(item.userId);
                return [
                  <input
                    key="chk"
                    type="checkbox"
                    className="row-checkbox"
                    aria-label={`Chọn ${item.fullName}`}
                    checked={selectedIds.has(key)}
                    onChange={() => toggleRow(key)}
                  />,
                  <strong key="code" className="mono">{item.teacherCode}</strong>,
                  item.fullName,
                  <span key="u" className="mono">{item.username}</span>,
                  item.department || '—',
                  `${item.classroomCount}`,
                  <Badge key="st" value={item.status} />,
                  formatDate(item.createdAt),
                  <RowActions
                    key="act"
                    isLocked={item.status === 'LOCKED'}
                    disabled={busyId === item.userId || bulkBusy}
                    showLock={canEdit}
                    showEdit={canEdit}
                    showDelete={canDelete}
                    onDetail={() => setDetailTeacher(item)}
                    onLock={() => handleToggleLock(item)}
                    onEdit={() => openEdit(item)}
                    onDelete={() => handleDelete(item)}
                  />,
                ];
              })}
              rowKeys={rowKeys}
              selectedIds={selectedIds}
              selectable
              empty="Chưa có giảng viên nào. Nhấn '+ Thêm giảng viên' để tạo mới."
            />
            <Pager page={safePage} pages={totalPages} total={filtered.length} onPage={setPage} />
          </>
        )}
      </section>

      {detailTeacher && (
        <div className="detail-backdrop" onClick={() => setDetailTeacher(null)}>
          <aside className="detail-panel" onClick={(e) => e.stopPropagation()} aria-label={detailTeacher.fullName}>
            <button
              className="close-detail"
              type="button"
              onClick={() => setDetailTeacher(null)}
              aria-label="Đóng chi tiết"
            >
              ×
            </button>
            <span className="eyebrow">CHI TIẾT GIẢNG VIÊN</span>
            <h2>{detailTeacher.fullName}</h2>
            <dl className="detail-grid">
              <dt>Mã giảng viên</dt>
              <dd className="mono">{detailTeacher.teacherCode}</dd>
              <dt>Tài khoản đăng nhập</dt>
              <dd className="mono">{detailTeacher.username}</dd>
              <dt>Email</dt>
              <dd>{detailTeacher.email || '—'}</dd>
              <dt>Số điện thoại</dt>
              <dd>{detailTeacher.phone || '—'}</dd>
              <dt>Khoa / Bộ môn</dt>
              <dd>{detailTeacher.department || '—'}</dd>
              <dt>Số lớp phụ trách</dt>
              <dd>{detailTeacher.classroomCount}</dd>
              <dt>Trạng thái</dt>
              <dd>
                <Badge value={detailTeacher.status} />
              </dd>
              <dt>Ngày tạo</dt>
              <dd>{formatDate(detailTeacher.createdAt)}</dd>
            </dl>
            {canEdit && (
              <div className="detail-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => openEdit(detailTeacher)}
                >
                  Sửa thông tin
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {formOpen && (
        <div className="detail-backdrop" onClick={() => !saving && setFormOpen(false)}>
          <aside className="detail-panel" onClick={(e) => e.stopPropagation()}>
            <button
              className="close-detail"
              type="button"
              disabled={saving}
              onClick={() => setFormOpen(false)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">{editing ? 'CẬP NHẬT GIẢNG VIÊN' : 'THÊM GIẢNG VIÊN'}</span>
            <h2>{editing ? editing.fullName : 'Thêm giảng viên mới'}</h2>

            <form className="student-form" onSubmit={(e) => void handleSubmit(e)}>
              {editing ? (
                <label>
                  Mã giảng viên
                  <input value={teacherCode} readOnly />
                </label>
              ) : (
                <p className="form-note" style={{ marginTop: 0 }}>
                  Mã giảng viên sẽ được tự động sinh tăng dần (VD:{' '}
                  <strong className="mono">
                    GV{String(new Date().getFullYear()).slice(-2)}000
                  </strong>
                  ).
                </p>
              )}
              <label>
                Họ và tên *
                <input
                  required
                  maxLength={150}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="VD: Nguyễn Văn B"
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  autoComplete="off"
                  maxLength={150}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="gv@actvn.edu.vn"
                />
              </label>
              <label>
                Số điện thoại
                <input
                  maxLength={32}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0912345678"
                />
              </label>
              <label>
                Khoa
                {facultiesList.length > 0 ? (
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  >
                    <option value="">-- Chọn khoa --</option>
                    {department && !facultiesList.some((f) => f.name === department) && (
                      <option value={department}>{department}</option>
                    )}
                    {facultiesList.map((f) => (
                      <option key={f.id} value={f.name}>
                        {f.name} ({f.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    maxLength={128}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="VD: Công nghệ thông tin"
                  />
                )}
              </label>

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
                  onClick={() => setFormOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={saving}>
                  {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo giảng viên'}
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
          busy={busyId !== null}
          onConfirm={() => void confirmDialog.onConfirm()}
          onCancel={() => setConfirmDialog(null)}
        />
      )}
    </>
  );
}
