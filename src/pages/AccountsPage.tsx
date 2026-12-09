import { useEffect, useState, type FormEvent } from 'react';
import type { AdminAccount, AuthUser } from '../types/admin';
import {
  BackendApiError,
  createAdminAccountApi,
  deleteAdminAccountApi,
  hasPermission,
  listAdminAccountsApi,
  notifyApiError,
  notifyApiSuccess,
  updateAdminAccountApi,
  updateAdminAccountStatusApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { pushToast } from '../utils/toast';
import { Badge } from '../components/Badge';
import { BulkActionBar, type BulkAction } from '../components/BulkActionBar';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';
import { RowActions } from '../components/RowActions';

export function AccountsPage({
  currentUser,
}: {
  currentUser: AuthUser;
}) {
  const canCreate = hasPermission(currentUser, 'user_create');
  const canEdit = hasPermission(currentUser, 'user_edit');
  const canDelete = hasPermission(currentUser, 'user_delete');
  const canBulk = canEdit || canDelete;
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiUnsupported, setApiUnsupported] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [reloadKey, setReloadKey] = useState(0);

  // Selection & bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction>('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Detail & form drawer states
  const [detailAccount, setDetailAccount] = useState<AdminAccount | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'OPERATOR'>('ADMIN');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setApiUnsupported(false);

    listAdminAccountsApi()
      .then((list) => {
        if (!active) return;
        setAccounts(list);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof BackendApiError && err.status === 404) {
          setApiUnsupported(true);
          setAccounts([
            {
              id: currentUser.id,
              username: currentUser.username,
              role: currentUser.role === 'OPERATOR' ? 'OPERATOR' : 'ADMIN',
              isActive: true,
              createdAt: new Date().toISOString(),
            },
          ]);
          return;
        }
        setError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách tài khoản.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentUser, reloadKey]);

  function openCreate() {
    setEditing(null);
    setUsername('');
    setPassword('');
    setRole('ADMIN');
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(acc: AdminAccount) {
    setDetailAccount(null);
    setEditing(acc);
    setUsername(acc.username);
    setPassword('');
    setRole(acc.role);
    setFormError('');
    setFormOpen(true);
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll(ids: string[]) {
    setSelectedIds((prev) => {
      const allSelected = ids.length > 0 && ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) ids.forEach((id) => next.delete(id));
      else ids.forEach((id) => next.add(id));
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    if (!editing && username.trim().length < 3) {
      setFormError('Tên đăng nhập phải có ít nhất 3 ký tự.');
      return;
    }
    if (!editing && password.length < 6) {
      setFormError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (editing && password && password.length < 6) {
      setFormError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateAdminAccountApi(editing.id, {
          role,
          ...(password ? { password } : {}),
        });
        notifyApiSuccess(`Đã cập nhật tài khoản ${editing.username}.`);
      } else {
        const created = await createAdminAccountApi({
          username: username.trim(),
          password,
          role,
        });
        notifyApiSuccess(`Đã tạo tài khoản ${created.username} (${created.role}).`);
      }
      setFormOpen(false);
      setReloadKey((v) => v + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể lưu tài khoản.');
      setFormError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Không thể lưu tài khoản.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(acc: AdminAccount) {
    if (busyId !== null) return;
    setBusyId(acc.id);
    setError('');
    try {
      await updateAdminAccountStatusApi(acc.id, !acc.isActive);
      notifyApiSuccess(
        acc.isActive
          ? `Đã khóa tài khoản ${acc.username}.`
          : `Đã mở khóa tài khoản ${acc.username}.`,
      );
      setReloadKey((v) => v + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể thay đổi trạng thái tài khoản.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Không thể thay đổi trạng thái tài khoản.',
      );
    } finally {
      setBusyId(null);
    }
  }

  function handleDelete(acc: AdminAccount) {
    if (busyId !== null) return;
    setConfirmDialog({
      eyebrow: 'XÓA TÀI KHOẢN',
      title: 'Xác nhận xóa tài khoản',
      message: `Bạn có chắc chắn muốn xóa tài khoản "${acc.username}"? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xóa tài khoản',
      tone: 'danger',
      onConfirm: async () => {
        setBusyId(acc.id);
        setError('');
        try {
          await deleteAdminAccountApi(acc.id);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(String(acc.id));
            return next;
          });
          notifyApiSuccess(`Đã xóa tài khoản ${acc.username}.`);
          setReloadKey((v) => v + 1);
          setConfirmDialog(null);
        } catch (err) {
          notifyApiError(err, 'Không thể xóa tài khoản.');
          setError(
            err instanceof BackendApiError
              ? `[${err.code}] ${err.message}`
              : err instanceof Error
                ? err.message
                : 'Không thể xóa tài khoản.',
          );
          setConfirmDialog(null);
        } finally {
          setBusyId(null);
        }
      },
    });
  }

  function handleBulkApply() {
    const ids = Array.from(selectedIds)
      .map((v) => Number(v))
      .filter((id) => id !== currentUser.id);
    if (!bulkAction || ids.length === 0 || bulkBusy) {
      if (selectedIds.size > 0 && ids.length === 0) {
        pushToast({
          type: 'error',
          status: 400,
          message: 'Không thể tự khóa hoặc xóa tài khoản đang đăng nhập.',
        });
      }
      return;
    }
    const isDelete = bulkAction === 'DELETE';
    const actionLabel = isDelete ? 'xóa' : 'khóa';
    setConfirmDialog({
      eyebrow: 'THAO TÁC HÀNG LOẠT',
      title: isDelete ? 'Xác nhận xóa tài khoản' : 'Xác nhận khóa tài khoản',
      message: `Bạn có chắc chắn muốn ${actionLabel} ${ids.length} tài khoản đã chọn?`,
      confirmLabel: isDelete ? 'Xóa đã chọn' : 'Khóa đã chọn',
      tone: 'danger',
      onConfirm: async () => {
        setBulkBusy(true);
        try {
          const results = await Promise.allSettled(
            ids.map((id) =>
              isDelete
                ? deleteAdminAccountApi(id)
                : updateAdminAccountStatusApi(id, false),
            ),
          );
          const ok = results.filter((r) => r.status === 'fulfilled').length;
          const fail = results.length - ok;
          if (fail === 0) {
            notifyApiSuccess(`Đã ${actionLabel} thành công ${ok} tài khoản.`);
          } else {
            const firstErr = results.find((r) => r.status === 'rejected');
            const errObj = firstErr && firstErr.status === 'rejected' ? firstErr.reason : null;
            const errStatus = errObj instanceof BackendApiError ? errObj.status : undefined;
            const errMsg = errObj instanceof Error ? errObj.message : 'Lỗi không xác định';
            pushToast({
              type: 'error',
              status: errStatus,
              message: `Đã ${actionLabel} ${ok}/${results.length} tài khoản (${fail} thất bại: ${errMsg}).`,
            });
          }
          setSelectedIds(new Set());
          setBulkAction('');
          if (ok > 0) setReloadKey((v) => v + 1);
          setConfirmDialog(null);
        } finally {
          setBulkBusy(false);
        }
      },
    });
  }

  const filtered = accounts.filter((acc) => {
    const kw = query.trim().toLocaleLowerCase('vi');
    if (kw && !acc.username.toLocaleLowerCase('vi').includes(kw)) return false;
    if (roleFilter !== 'ALL' && acc.role !== roleFilter) return false;
    if (statusFilter === 'ACTIVE' && !acc.isActive) return false;
    if (statusFilter === 'LOCKED' && acc.isActive) return false;
    return true;
  });

  const rowKeys = filtered.map((acc) => String(acc.id));
  const allChecked = rowKeys.length > 0 && rowKeys.every((id) => selectedIds.has(id));

  const rows = filtered.map((acc) => {
    const isSelf = acc.id === currentUser.id;
    const key = String(acc.id);
    return [
      ...(canBulk
        ? [
            <input
              key="chk"
              type="checkbox"
              className="row-checkbox"
              aria-label={`Chọn tài khoản ${acc.username}`}
              checked={selectedIds.has(key)}
              onChange={() => toggleRow(key)}
            />,
          ]
        : []),
      <span className="mono" key="id">
        #{acc.id}
      </span>,
      <span key="u">
        <strong>{acc.username}</strong>
        {isSelf && (
          <span className="quiet-pill" style={{ marginLeft: 8 }}>
            Đang đăng nhập
          </span>
        )}
      </span>,
      <Badge key="r" value={acc.role} />,
      <Badge key="s" value={acc.isActive ? 'ACTIVE' : 'LOCKED'} />,
      formatDate(acc.createdAt),
      <RowActions
        key="actions"
        isLocked={!acc.isActive}
        disabled={apiUnsupported || busyId === acc.id || bulkBusy}
        disableLock={isSelf}
        disableDelete={isSelf}
        showLock={canEdit}
        showEdit={canEdit}
        showDelete={canDelete}
        onDetail={() => setDetailAccount(acc)}
        onLock={() => void handleToggleStatus(acc)}
        onEdit={() => openEdit(acc)}
        onDelete={() => void handleDelete(acc)}
      />,
    ];
  });

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Quản lý tài khoản quản trị</h2>
            {/* <p>Tích chọn để thao tác hàng loạt hoặc dùng các nút thao tác trên từng tài khoản</p> */}
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filtered.length} tài khoản</span>
            {canCreate && (
              <button
                type="button"
                className="primary-button"
                disabled={apiUnsupported}
                onClick={openCreate}
              >
                + Thêm tài khoản
              </button>
            )}
          </div>
        </div>

        {apiUnsupported && (
          <div className="notice" role="status">
            Backend hiện chưa mở endpoint <code>/api/v1/admin/users</code>. Đang hiển thị tài khoản
            đang đăng nhập hiện tại.
          </div>
        )}

        {error && (
          <p className="form-error" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </p>
        )}

        <div className="table-controls">
          <label className="search-label">
            Tìm kiếm
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tên đăng nhập…"
            />
          </label>
          <label className="filter-label">
            Vai trò
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="ALL">Tất cả vai trò</option>
              <option value="ADMIN">Quản trị viên</option>
              <option value="OPERATOR">Vận hành (OPERATOR)</option>
            </select>
          </label>
          <label className="filter-label">
            Trạng thái
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">Tất cả</option>
              <option value="ACTIVE">Hoạt động</option>
              <option value="LOCKED">Đã khóa</option>
            </select>
          </label>
        </div>

        <BulkActionBar
          selectedCount={selectedIds.size}
          action={bulkAction}
          busy={bulkBusy || apiUnsupported}
          allowDelete={canDelete}
          allowLock={canEdit}
          onActionChange={setBulkAction}
          onApply={() => void handleBulkApply()}
          onClear={() => setSelectedIds(new Set())}
        />

        {loading ? (
          <div className="load-state" role="status">
            Đang tải danh sách tài khoản…
          </div>
        ) : (
          <DataTable
            headings={[
              ...(canBulk
                ? [
                    <input
                      key="chk-all"
                      type="checkbox"
                      className="row-checkbox"
                      aria-label="Chọn tất cả"
                      checked={allChecked}
                      onChange={() => toggleAll(rowKeys)}
                    />,
                  ]
                : []),
              'ID',
              'Tên đăng nhập',
              'Vai trò',
              'Trạng thái',
              'Ngày tạo',
              'Thao tác',
            ]}
            rows={rows}
            rowKeys={rowKeys}
            selectedIds={canBulk ? selectedIds : undefined}
            selectable={canBulk}
            empty="Không có tài khoản nào phù hợp."
          />
        )}
      </section>

      {detailAccount && (
        <div className="detail-backdrop" onClick={() => setDetailAccount(null)}>
          <aside
            className="detail-panel"
            onClick={(e) => e.stopPropagation()}
            aria-label={detailAccount.username}
          >
            <button
              className="close-detail"
              type="button"
              onClick={() => setDetailAccount(null)}
              aria-label="Đóng chi tiết"
            >
              ×
            </button>
            <span className="eyebrow">CHI TIẾT TÀI KHOẢN</span>
            <h2>{detailAccount.username}</h2>
            <dl className="detail-grid">
              <dt>ID</dt>
              <dd className="mono">#{detailAccount.id}</dd>
              <dt>Tên đăng nhập</dt>
              <dd>{detailAccount.username}</dd>
              <dt>Vai trò</dt>
              <dd>
                <Badge value={detailAccount.role} />
              </dd>
              <dt>Trạng thái</dt>
              <dd>
                <Badge value={detailAccount.isActive ? 'ACTIVE' : 'LOCKED'} />
              </dd>
              <dt>Ngày tạo</dt>
              <dd>{formatDate(detailAccount.createdAt)}</dd>
            </dl>
            {canEdit && (
              <div className="detail-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={apiUnsupported}
                  onClick={() => openEdit(detailAccount)}
                >
                  Sửa tài khoản
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {formOpen && (
        <div className="detail-backdrop" onClick={() => setFormOpen(false)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Cập nhật tài khoản' : 'Thêm tài khoản quản trị'}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-detail"
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Đóng biểu mẫu"
            >
              ×
            </button>
            <span className="eyebrow">QUẢN LÝ TÀI KHOẢN</span>
            <h2>{editing ? `Sửa tài khoản ${editing.username}` : 'Thêm tài khoản quản trị'}</h2>
            <p className="form-note">
              {editing
                ? 'Cập nhật vai trò hoặc đặt mật khẩu mới cho tài khoản đăng nhập quản trị.'
                : 'Tạo tài khoản mới để đăng nhập vào hệ thống Smart Student Card Admin.'}
            </p>
            <form onSubmit={handleSubmit} className="student-form">
              <label>
                Tên đăng nhập
                <input
                  required
                  readOnly={!!editing}
                  minLength={3}
                  maxLength={50}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="vd: admin_khoa"
                />
              </label>

              <label>
                {editing ? 'Mật khẩu mới (để trống nếu không đổi)' : 'Mật khẩu'}
                <input
                  type="password"
                  required={!editing}
                  minLength={6}
                  maxLength={64}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editing ? 'Nhập mật khẩu mới…' : 'Tối thiểu 6 ký tự'}
                />
              </label>

              <label>
                Vai trò
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'ADMIN' | 'OPERATOR')}
                >
                  <option value="ADMIN">Quản trị viên (ADMIN)</option>
                  <option value="OPERATOR">Vận hành (OPERATOR)</option>
                </select>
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
                  onClick={() => setFormOpen(false)}
                  disabled={saving}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={saving}>
                  {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {confirmDialog && (
        <ConfirmModal
          eyebrow={confirmDialog.eyebrow}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          tone={confirmDialog.tone}
          busy={busyId !== null || bulkBusy}
          onConfirm={() => void confirmDialog.onConfirm()}
          onCancel={() => setConfirmDialog(null)}
        />
      )}
    </>
  );
}
