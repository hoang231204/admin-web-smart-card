import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, RoomItem } from '../types/admin';
import {
  ACTION_FAILED_MESSAGE,
  BackendApiError,
  createRoomApi,
  deleteRoomApi,
  hasPermission,
  listRoomsApi,
  notifyApiError,
  notifyApiSuccess,
  updateRoomApi,
  updateRoomStatusApi,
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

export function RoomsPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canCreate = hasPermission(currentUser, 'room_create');
  const canEdit = hasPermission(currentUser, 'room_edit');
  const canDelete = hasPermission(currentUser, 'room_delete');

  const [rooms, setRooms] = useState<RoomItem[]>([]);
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

  const [detailRoom, setDetailRoom] = useState<RoomItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RoomItem | null>(null);

  const [name, setName] = useState('');
  const [building, setBuilding] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    listRoomsApi({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setRooms(list);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách phòng học.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  function openCreate() {
    setEditing(null);
    setName('');
    setBuilding('');
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(item: RoomItem) {
    setDetailRoom(null);
    setEditing(item);
    setName(item.name);
    setBuilding(item.building ?? '');
    setFormError('');
    setFormOpen(true);
  }

  const autoRoomCode =
    name.trim() && building.trim()
      ? `${name.trim()}-${building.trim()}`.toUpperCase()
      : name.trim().toUpperCase();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    if (!name.trim()) {
      setFormError('Vui lòng nhập tên phòng học.');
      return;
    }
    if (!building.trim()) {
      setFormError('Vui lòng nhập tòa nhà.');
      return;
    }

    const generatedCode = `${name.trim()}-${building.trim()}`.toUpperCase();

    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateRoomApi(editing.id, {
          code: generatedCode,
          name: name.trim(),
          building: building.trim(),
          capacity: editing.capacity ?? 60,
        });
        notifyApiSuccess(`Đã cập nhật phòng học ${generatedCode}.`);
      } else {
        await createRoomApi({
          code: generatedCode,
          name: name.trim(),
          building: building.trim(),
          capacity: 60,
        });
        notifyApiSuccess(`Đã thêm phòng học ${generatedCode}.`);
      }
      setFormOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể lưu thông tin phòng học.');
      setFormError(err instanceof Error ? err.message : 'Không thể lưu thông tin phòng học.');
    } finally {
      setSaving(false);
    }
  }

  function handleToggleLock(item: RoomItem) {
    const nextStatus: 'ACTIVE' | 'LOCKED' = item.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    setConfirmDialog({
      eyebrow: nextStatus === 'LOCKED' ? 'KHÓA PHÒNG HỌC' : 'MỞ KHÓA PHÒNG HỌC',
      title: nextStatus === 'LOCKED' ? 'Xác nhận khóa phòng học' : 'Xác nhận mở khóa phòng học',
      message: `Bạn có chắc chắn muốn ${nextStatus === 'LOCKED' ? 'khóa' : 'mở khóa'} phòng ${item.code} (${item.name})?`,
      confirmLabel: nextStatus === 'LOCKED' ? 'Khóa' : 'Mở khóa',
      tone: nextStatus === 'LOCKED' ? 'danger' : 'primary',
      onConfirm: async () => {
        setBusyId(item.id);
        try {
          await updateRoomStatusApi(item.id, nextStatus);
          notifyApiSuccess(
            `${nextStatus === 'LOCKED' ? 'Đã khóa' : 'Đã mở khóa'} phòng học ${item.code}.`,
          );
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err, 'Không thể cập nhật trạng thái phòng học.');
          setConfirmDialog(null);
        } finally {
          setBusyId(null);
        }
      },
    });
  }

  function handleDelete(item: RoomItem) {
    setConfirmDialog({
      eyebrow: 'XÓA PHÒNG HỌC',
      title: 'Xác nhận xóa phòng học',
      message: `Bạn có chắc chắn muốn xóa phòng ${item.code} (${item.name})? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xóa',
      tone: 'danger',
      onConfirm: async () => {
        setBusyId(item.id);
        try {
          await deleteRoomApi(item.id);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(String(item.id));
            return next;
          });
          notifyApiSuccess(`Đã xóa phòng học ${item.code}.`);
          setConfirmDialog(null);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err, 'Không thể xóa phòng học.');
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
      title: isDelete ? 'Xác nhận xóa phòng học' : 'Xác nhận khóa phòng học',
      message: `Bạn có chắc chắn muốn ${actionLabel} ${ids.length} phòng học đã chọn?`,
      confirmLabel: isDelete ? 'Xóa đã chọn' : 'Khóa đã chọn',
      tone: 'danger',
      onConfirm: async () => {
        setBulkBusy(true);
        try {
          const results = await Promise.allSettled(
            ids.map((id) => (isDelete ? deleteRoomApi(id) : updateRoomStatusApi(id, 'LOCKED'))),
          );
          const ok = results.filter((r) => r.status === 'fulfilled').length;
          const fail = results.length - ok;
          if (fail === 0) {
            notifyApiSuccess(`Đã ${actionLabel} thành công ${ok} phòng học.`);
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
  const filtered = rooms
    .filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      return `${item.code} ${item.name} ${item.building ?? ''}`
        .toLowerCase()
        .includes(normalizedQuery);
    })
    .sort((a, b) => {
      if (sort === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      if (sort === 'name-asc') return a.code.localeCompare(b.code, 'vi');
      if (sort === 'name-desc') return b.code.localeCompare(a.code, 'vi');
      return 0;
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rowKeys = paged.map((i) => String(i.id));
  const allChecked = rowKeys.length > 0 && rowKeys.every((id) => selectedIds.has(id));

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Danh sách phòng học</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filtered.length} bản ghi</span>
            {canCreate && (
              <button className="primary-button" type="button" onClick={openCreate}>
                + Thêm phòng học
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
          <div className="panel-state">Đang tải danh sách phòng học…</div>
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
                'Mã phòng',
                'Tên phòng',
                'Tòa nhà',
                'Sức chứa',
                'Số lớp',
                'Trạng thái',
                'Ngày tạo',
                'Thao tác',
              ]}
              rows={paged.map((item) => {
                const key = String(item.id);
                return [
                  <input
                    key="chk"
                    type="checkbox"
                    className="row-checkbox"
                    aria-label={`Chọn ${item.code}`}
                    checked={selectedIds.has(key)}
                    onChange={() => toggleRow(key)}
                  />,
                  <strong key="code" className="mono">{item.code}</strong>,
                  item.name,
                  item.building || '—',
                  `${item.capacity} chỗ`,
                  `${item.classroomCount}`,
                  <Badge key="st" value={item.status} />,
                  formatDate(item.createdAt),
                  <RowActions
                    key="act"
                    isLocked={item.status === 'LOCKED'}
                    disabled={busyId === item.id || bulkBusy}
                    showLock={canEdit}
                    showEdit={canEdit}
                    showDelete={canDelete}
                    onDetail={() => setDetailRoom(item)}
                    onLock={() => handleToggleLock(item)}
                    onEdit={() => openEdit(item)}
                    onDelete={() => handleDelete(item)}
                  />,
                ];
              })}
              rowKeys={rowKeys}
              selectedIds={selectedIds}
              selectable
              empty="Chưa có phòng học nào. Nhấn '+ Thêm phòng học' để tạo mới."
            />
            <Pager page={safePage} pages={totalPages} total={filtered.length} onPage={setPage} />
          </>
        )}
      </section>

      {detailRoom && (
        <div className="detail-backdrop" onClick={() => setDetailRoom(null)}>
          <aside className="detail-panel" onClick={(e) => e.stopPropagation()} aria-label={detailRoom.name}>
            <button
              className="close-detail"
              type="button"
              onClick={() => setDetailRoom(null)}
              aria-label="Đóng chi tiết"
            >
              ×
            </button>
            <span className="eyebrow">CHI TIẾT PHÒNG HỌC</span>
            <h2>{detailRoom.code}</h2>
            <dl className="detail-grid">
              <dt>Mã phòng</dt>
              <dd className="mono">{detailRoom.code}</dd>
              <dt>Tên phòng</dt>
              <dd>{detailRoom.name}</dd>
              <dt>Tòa nhà</dt>
              <dd>{detailRoom.building || '—'}</dd>
              <dt>Sức chứa</dt>
              <dd>{detailRoom.capacity} chỗ ngồi</dd>
              <dt>Số lớp đang gán</dt>
              <dd>{detailRoom.classroomCount}</dd>
              <dt>Trạng thái</dt>
              <dd>
                <Badge value={detailRoom.status} />
              </dd>
              <dt>Ngày tạo</dt>
              <dd>{formatDate(detailRoom.createdAt)}</dd>
            </dl>
            {canEdit && (
              <div className="detail-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => openEdit(detailRoom)}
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
            <span className="eyebrow">{editing ? 'CẬP NHẬT PHÒNG HỌC' : 'THÊM PHÒNG HỌC'}</span>
            <h2>{editing ? editing.code : 'Thêm phòng học mới'}</h2>

            <form className="student-form" onSubmit={(e) => void handleSubmit(e)}>
              <label>
                Tên phòng *
                <input
                  required
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: 301"
                />
              </label>
              <label>
                Tòa nhà *
                <input
                  required
                  maxLength={128}
                  value={building}
                  onChange={(e) => setBuilding(e.target.value)}
                  placeholder="VD: TA2"
                />
              </label>
              {autoRoomCode && (
                <p className="form-note" style={{ marginTop: -4 }}>
                  Mã phòng tự động: <strong className="mono">{autoRoomCode}</strong>
                </p>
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
                  onClick={() => setFormOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={saving}>
                  {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo phòng học'}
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
