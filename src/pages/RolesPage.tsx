import { Fragment, useEffect, useState, type FormEvent } from 'react';
import type { AdminRoleItem, AuthUser } from '../types/admin';
import {
  BackendApiError,
  createRoleApi,
  deleteRoleApi,
  getRoleCreateMetaApi,
  getRolePermissionsApi,
  hasPermission,
  notifyApiError,
  notifyApiSuccess,
  updateRoleApi,
  updateRolePermissionsApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';

const PERMISSION_GROUPS: {
  title: string;
  items: { key: string; label: string }[];
}[] = [
  {
    title: 'Quản lý Sinh viên',
    items: [
      { key: 'student_view', label: 'Xem danh sách & chi tiết sinh viên' },
      { key: 'student_create', label: 'Thêm mới sinh viên' },
      { key: 'student_edit', label: 'Sửa & khóa/mở khóa sinh viên' },
      { key: 'student_delete', label: 'Xóa sinh viên' },
    ],
  },
  {
    title: 'Quản lý Thẻ sinh viên',
    items: [
      { key: 'card_view', label: 'Xem danh sách & chi tiết thẻ' },
      { key: 'card_create', label: 'Phát hành & cấp lại thẻ' },
      { key: 'card_edit', label: 'Khóa/mở khóa, thu hồi & đặt lại PIN thẻ' },
      { key: 'card_delete', label: 'Xóa thẻ' },
    ],
  },
  {
    title: 'Quản lý Giảng viên',
    items: [
      { key: 'teacher_view', label: 'Xem danh sách giảng viên' },
      { key: 'teacher_create', label: 'Thêm mới giảng viên' },
      { key: 'teacher_edit', label: 'Sửa & khóa/mở khóa giảng viên' },
      { key: 'teacher_delete', label: 'Xóa giảng viên' },
    ],
  },
  {
    title: 'Quản lý Phòng học',
    items: [
      { key: 'room_view', label: 'Xem danh sách phòng học' },
      { key: 'room_create', label: 'Thêm mới phòng học' },
      { key: 'room_edit', label: 'Sửa & khóa/mở khóa phòng học' },
      { key: 'room_delete', label: 'Xóa phòng học' },
    ],
  },
  {
    title: 'Quản lý Khoa / Ngành / Lớp',
    items: [
      { key: 'faculty_view', label: 'Xem danh sách khoa, ngành, lớp' },
      { key: 'faculty_create', label: 'Thêm mới khoa' },
      { key: 'faculty_edit', label: 'Sửa khoa & quản lý ngành, lớp' },
      { key: 'faculty_delete', label: 'Xóa khoa, ngành, lớp' },
    ],
  },
  {
    title: 'Quản lý Điểm danh',
    items: [
      { key: 'attendance_view', label: 'Xem danh sách lớp & kết quả điểm danh' },
      { key: 'attendance_create', label: 'Tạo lớp học & ca điểm danh' },
      { key: 'attendance_edit', label: 'Sửa, khóa lớp/ca & duyệt nghỉ phép' },
      { key: 'attendance_delete', label: 'Xóa lớp học & ca điểm danh' },
    ],
  },
  {
    title: 'Quản lý Danh mục sản phẩm',
    items: [
      { key: 'product_category_view', label: 'Xem danh sách danh mục sản phẩm' },
      { key: 'product_category_create', label: 'Thêm mới danh mục sản phẩm' },
      { key: 'product_category_edit', label: 'Sửa danh mục sản phẩm' },
      { key: 'product_category_delete', label: 'Xóa danh mục sản phẩm' },
    ],
  },
  {
    title: 'Quản lý Sản phẩm',
    items: [
      { key: 'product_view', label: 'Xem danh sách sản phẩm' },
      { key: 'product_create', label: 'Thêm mới sản phẩm' },
      { key: 'product_edit', label: 'Sửa sản phẩm' },
      { key: 'product_delete', label: 'Xóa sản phẩm' },
    ],
  },
  {
    title: 'Ví, Đơn hàng & Giao dịch',
    items: [
      { key: 'wallet_view', label: 'Xem danh sách ví sinh viên' },
      { key: 'wallet_topup', label: 'Nạp tiền trực tiếp vào ví' },
      { key: 'wallet_edit', label: 'Khóa/mở khóa ví' },
      { key: 'wallet_delete', label: 'Xóa ví' },
      { key: 'order_view', label: 'Xem danh sách đơn hàng' },
      { key: 'order_create', label: 'Tạo đơn hàng mới' },
      { key: 'payment_create', label: 'Thực hiện thanh toán' },
      { key: 'transaction_view', label: 'Xem lịch sử giao dịch' },
      { key: 'transaction_delete', label: 'Xóa giao dịch' },
    ],
  },
  {
    title: 'Hệ thống (Audit, Tài khoản, Phân quyền, Cấu hình)',
    items: [
      { key: 'apdu_log_view', label: 'Xem nhật ký Audit' },
      { key: 'user_view', label: 'Xem danh sách tài khoản' },
      { key: 'user_create', label: 'Tạo tài khoản quản trị' },
      { key: 'user_edit', label: 'Sửa & khóa/mở khóa tài khoản' },
      { key: 'user_delete', label: 'Xóa tài khoản' },
      { key: 'role_view', label: 'Xem danh sách nhóm quyền' },
      { key: 'role_create', label: 'Tạo nhóm quyền mới' },
      { key: 'role_edit', label: 'Chỉnh sửa phân quyền' },
      { key: 'role_delete', label: 'Xóa nhóm quyền' },
      { key: 'setting_view', label: 'Xem cấu hình hệ thống' },
      { key: 'setting_edit', label: 'Thay đổi cấu hình hệ thống' },
    ],
  },
];

export function RolesPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canCreate = hasPermission(currentUser, 'role_create');
  const canEdit = hasPermission(currentUser, 'role_edit');
  const canDelete = hasPermission(currentUser, 'role_delete');
  const [roles, setRoles] = useState<AdminRoleItem[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<string[]>([]);
  const [permDraft, setPermDraft] = useState<Record<number, Set<string>>>({});
  const [loading, setLoading] = useState(true);
  const [savingPerms, setSavingPerms] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminRoleItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    Promise.all([
      getRolePermissionsApi(),
      getRoleCreateMetaApi().catch(() => ({ availablePermissions: [] as string[] })),
    ])
      .then(([roleList, meta]) => {
        if (!active) return;
        setRoles(roleList);
        const allPerms =
          meta.availablePermissions.length > 0
            ? meta.availablePermissions
            : Array.from(new Set(roleList.flatMap((r) => r.permissions))).sort();
        setAvailablePermissions(allPerms);
        const draft: Record<number, Set<string>> = {};
        for (const r of roleList) {
          draft[r.id] = new Set(r.permissions);
        }
        setPermDraft(draft);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách nhóm quyền.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  function openCreate() {
    setEditing(null);
    setTitle('');
    setDescription('');
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(role: AdminRoleItem) {
    setEditing(role);
    setTitle(role.title);
    setDescription(role.description);
    setFormError('');
    setFormOpen(true);
  }

  function togglePerm(roleId: number, perm: string) {
    setPermDraft((prev) => {
      const nextSet = new Set(prev[roleId] ?? []);
      if (nextSet.has(perm)) nextSet.delete(perm);
      else nextSet.add(perm);
      return { ...prev, [roleId]: nextSet };
    });
  }

  function toggleGroupForRole(roleId: number, perms: string[]) {
    setPermDraft((prev) => {
      const nextSet = new Set(prev[roleId] ?? []);
      const allChecked = perms.every((p) => nextSet.has(p));
      if (allChecked) {
        perms.forEach((p) => nextSet.delete(p));
      } else {
        perms.forEach((p) => nextSet.add(p));
      }
      return { ...prev, [roleId]: nextSet };
    });
  }

  async function handleSavePermissions() {
    setSavingPerms(true);
    setError('');
    try {
      const payload = roles.map((r) => ({
        id: r.id,
        permissions: Array.from(permDraft[r.id] ?? []),
      }));
      await updateRolePermissionsApi(payload);
      notifyApiSuccess('Đã lưu ma trận phân quyền thành công.');
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSavingPerms(false);
    }
  }

  function handleDelete(role: AdminRoleItem) {
    if (deleting) return;
    setConfirmDialog({
      eyebrow: 'XÓA NHÓM QUYỀN',
      title: 'Xác nhận xóa nhóm quyền',
      message: `Bạn có chắc chắn muốn xóa nhóm quyền "${role.title}"? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xóa nhóm quyền',
      tone: 'danger',
      onConfirm: async () => {
        setDeleting(true);
        try {
          await deleteRoleApi(role.id);
          notifyApiSuccess(`Đã xóa nhóm quyền "${role.title}".`);
          setReloadKey((k) => k + 1);
          setConfirmDialog(null);
        } catch (err) {
          notifyApiError(err);
          setConfirmDialog(null);
        } finally {
          setDeleting(false);
        }
      },
    });
  }

  async function handleSubmitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateRoleApi(editing.id, { title: title.trim(), description: description.trim() });
        notifyApiSuccess(`Đã cập nhật nhóm quyền "${title.trim()}".`);
      } else {
        await createRoleApi({
          title: title.trim(),
          description: description.trim(),
          permissions: [],
        });
        notifyApiSuccess(`Đã tạo nhóm quyền "${title.trim()}".`);
      }
      setFormOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Nhóm quyền &amp; Phân quyền</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{roles.length} nhóm quyền</span>
            {canCreate && (
              <button type="button" className="primary-button" onClick={openCreate}>
                + Thêm nhóm quyền
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="form-error" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </p>
        )}

        {loading ? (
          <div className="load-state" role="status">
            Đang tải danh sách nhóm quyền…
          </div>
        ) : (
          <>
            <div className="table-scroll" style={{ marginBottom: 24 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Tên nhóm quyền</th>
                    <th>Mô tả</th>
                    <th>Số quyền</th>
                    <th>Ngày tạo</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {roles.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 20 }}>
                        Chưa có nhóm quyền nào.
                      </td>
                    </tr>
                  ) : (
                    roles.map((r) => (
                      <tr key={r.id}>
                        <td className="mono">#{r.id}</td>
                        <td>
                          <strong>{r.title}</strong>
                        </td>
                        <td>{r.description || '—'}</td>
                        <td>{r.countPermissions}</td>
                        <td>{formatDate(r.createdAt)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 10 }}>
                            {canEdit && (
                              <button
                                type="button"
                                className="row-action"
                                onClick={() => openEdit(r)}
                              >
                                Sửa
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                className="row-action"
                                style={{ color: '#e74a3b' }}
                                onClick={() => void handleDelete(r)}
                              >
                                Xóa
                              </button>
                            )}
                            {!canEdit && !canDelete && <span className="muted">—</span>}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {roles.length > 0 && availablePermissions.length > 0 && (
              <>
                <div className="panel-head" style={{ marginTop: 8 }}>
                  <div>
                    <h2>Ma trận phân quyền</h2>
                  </div>
                  <div className="panel-head-actions">
                    {canEdit && (
                      <button
                        type="button"
                        className="primary-button"
                        disabled={savingPerms}
                        onClick={() => void handleSavePermissions()}
                      >
                        {savingPerms ? 'Đang lưu…' : 'Lưu phân quyền'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Quyền (Permission)</th>
                        {roles.map((r) => (
                          <th key={r.id} style={{ textAlign: 'center' }}>
                            {r.title}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const availableSet = new Set(availablePermissions);
                        const renderedKeys = new Set<string>();
                        const groupsToRender = PERMISSION_GROUPS.map((g) => ({
                          title: g.title,
                          items: g.items.filter((it) => {
                            if (availableSet.has(it.key)) {
                              renderedKeys.add(it.key);
                              return true;
                            }
                            return false;
                          }),
                        })).filter((g) => g.items.length > 0);

                        const remaining = availablePermissions.filter((p) => !renderedKeys.has(p));
                        if (remaining.length > 0) {
                          groupsToRender.push({
                            title: 'Quyền khác',
                            items: remaining.map((key) => ({ key, label: key })),
                          });
                        }

                        return groupsToRender.map((group) => {
                          const groupKeys = group.items.map((it) => it.key);
                          return (
                            <Fragment key={group.title}>
                              <tr style={{ background: '#f1f5f9' }}>
                                <td style={{ fontWeight: 700, color: '#1e293b' }}>
                                  {group.title}
                                </td>
                                {roles.map((r) => {
                                  const allChecked = groupKeys.every((k) =>
                                    permDraft[r.id]?.has(k),
                                  );
                                  return (
                                    <td key={r.id} style={{ textAlign: 'center' }}>
                                      <input
                                        type="checkbox"
                                        className="row-checkbox"
                                        title={`Chọn tất cả nhóm ${group.title} cho ${r.title}`}
                                        disabled={!canEdit}
                                        checked={allChecked}
                                        onChange={() => toggleGroupForRole(r.id, groupKeys)}
                                      />
                                    </td>
                                  );
                                })}
                              </tr>
                              {group.items.map((item) => (
                                <tr key={item.key}>
                                  <td style={{ paddingLeft: 24 }}>
                                    <div style={{ fontWeight: 500, color: '#1e293b' }}>
                                      {item.label}
                                    </div>
                                    <div className="mono muted" style={{ fontSize: 11.5 }}>
                                      {item.key}
                                    </div>
                                  </td>
                                  {roles.map((r) => (
                                    <td key={r.id} style={{ textAlign: 'center' }}>
                                      <input
                                        type="checkbox"
                                        className="row-checkbox"
                                        disabled={!canEdit}
                                        checked={permDraft[r.id]?.has(item.key) ?? false}
                                        onChange={() => togglePerm(r.id, item.key)}
                                      />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </Fragment>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </section>

      {formOpen && (
        <div className="detail-backdrop" onClick={() => setFormOpen(false)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Sửa nhóm quyền' : 'Thêm nhóm quyền'}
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
            <span className="eyebrow">PHÂN QUYỀN</span>
            <h2>{editing ? `Sửa nhóm quyền "${editing.title}"` : 'Thêm nhóm quyền'}</h2>
            <form onSubmit={handleSubmitForm} className="student-form">
              <label>
                Tên nhóm quyền
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="vd: Quản trị viên"
                />
              </label>
              <label>
                Mô tả
                <input
                  maxLength={255}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mô tả phạm vi quyền hạn…"
                />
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
                  {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo nhóm quyền'}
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
          busy={deleting}
          onConfirm={() => void confirmDialog.onConfirm()}
          onCancel={() => setConfirmDialog(null)}
        />
      )}
    </>
  );
}
