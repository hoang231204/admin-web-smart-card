import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AuthUser, ProductCategoryItem } from '../types/admin';
import {
  createProductCategoryApi,
  deleteProductCategoryApi,
  hasPermission,
  listProductCategoriesApi,
  notifyApiError,
  notifyApiSuccess,
  updateProductCategoryApi,
} from '../services/api';
import { Badge } from '../components/Badge';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';

interface FlattenedCategory {
  item: ProductCategoryItem;
  depth: number;
}

function buildCategoryTreeFlat(items: ProductCategoryItem[]): FlattenedCategory[] {
  const byParent = new Map<number | null, ProductCategoryItem[]>();
  const idSet = new Set(items.map((c) => c.id));
  for (const item of items) {
    const pid = item.parentId && idSet.has(item.parentId) ? item.parentId : null;
    const list = byParent.get(pid) ?? [];
    list.push(item);
    byParent.set(pid, list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  const out: FlattenedCategory[] = [];
  const visited = new Set<number>();
  function visit(parentId: number | null, depth: number) {
    const children = byParent.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      out.push({ item: child, depth });
      visit(child.id, depth + 1);
    }
  }
  visit(null, 0);
  return out;
}

export function ProductCategoriesPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canCreate = hasPermission(currentUser, 'product_category_create');
  const canEdit = hasPermission(currentUser, 'product_category_edit');
  const canDelete = hasPermission(currentUser, 'product_category_delete');
  const [categories, setCategories] = useState<ProductCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductCategoryItem | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    listProductCategoriesApi(undefined, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setCategories(list);
      })
      .catch((err) => {
        if (!controller.signal.aborted) notifyApiError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const flatCategories = useMemo(() => buildCategoryTreeFlat(categories), [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return flatCategories;
    return flatCategories.filter(
      ({ item }) =>
        item.name.toLowerCase().includes(q) ||
        (item.parentName ?? '').toLowerCase().includes(q),
    );
  }, [flatCategories, search]);

  function openCreate(defaultParentId?: number) {
    setEditing(null);
    setName('');
    setParentId(defaultParentId ? String(defaultParentId) : '');
    setStatus('ACTIVE');
    setModalOpen(true);
  }

  function openEdit(item: ProductCategoryItem) {
    setEditing(item);
    setName(item.name);
    setParentId(item.parentId ? String(item.parentId) : '');
    setStatus(item.status);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        parentId: parentId ? Number(parentId) : null,
        status,
      };
      if (editing) {
        await updateProductCategoryApi(editing.id, payload);
        notifyApiSuccess(`Đã cập nhật danh mục "${payload.name}".`);
      } else {
        await createProductCategoryApi(payload);
        notifyApiSuccess(`Đã tạo danh mục "${payload.name}".`);
      }
      setModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(item: ProductCategoryItem) {
    setConfirmState({
      title: 'Xóa danh mục sản phẩm',
      message: `Bạn có chắc chắn muốn xóa danh mục "${item.name}"?`,
      confirmLabel: 'Xóa danh mục',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteProductCategoryApi(item.id);
          notifyApiSuccess(`Đã xóa danh mục "${item.name}".`);
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err);
        }
      },
    });
  }

  const rows = filtered.map(({ item, depth }, idx) => [
    <span key="stt" className="muted mono">
      {idx + 1}
    </span>,
    <div
      key="name"
      style={{
        paddingLeft: depth * 22,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        fontWeight: depth === 0 ? 700 : 500,
      }}
    >
      {depth > 0 && <span className="muted">└─</span>}
      <span>{item.name}</span>
    </div>,
    item.parentName ? item.parentName : <span className="muted">Danh mục gốc</span>,
    <span key="cnt" className="mono">
      {item.productCount ?? 0}
    </span>,
    <Badge
      key="st"
      value={item.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED'}
      label={item.status === 'ACTIVE' ? 'Hoạt động' : 'Tạm ẩn'}
    />,
    <div key="act" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {canCreate && (
        <button
          type="button"
          className="act-btn act-detail"
          onClick={() => openCreate(item.id)}
        >
          + Danh mục con
        </button>
      )}
      {canEdit && (
        <button type="button" className="act-btn act-edit" onClick={() => openEdit(item)}>
          Sửa
        </button>
      )}
      {canDelete && (
        <button type="button" className="act-btn act-delete" onClick={() => handleDelete(item)}>
          Xóa
        </button>
      )}
      {!canCreate && !canEdit && !canDelete && <span className="muted">—</span>}
    </div>,
  ]);

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Danh mục sản phẩm</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{categories.length} danh mục</span>
            {canCreate && (
              <button type="button" className="primary-button" onClick={() => openCreate()}>
                + Thêm danh mục
              </button>
            )}
          </div>
        </div>

        <div className="table-controls">
          <label className="search-label">
            Tìm kiếm
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tên danh mục…"
            />
          </label>
        </div>

        {loading ? (
          <div className="load-state" role="status">
            Đang tải danh mục sản phẩm…
          </div>
        ) : (
          <DataTable
            headings={['STT', 'Tên danh mục', 'Danh mục cha', 'Số sản phẩm', 'Trạng thái', 'Thao tác']}
            rows={rows}
            empty="Chưa có danh mục sản phẩm nào."
          />
        )}
      </section>

      {modalOpen && (
        <div className="detail-backdrop" onClick={() => !saving && setModalOpen(false)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="close-detail"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">DANH MỤC SẢN PHẨM</span>
            <h2>{editing ? 'Sửa danh mục' : 'Thêm danh mục mới'}</h2>
            <form onSubmit={handleSubmit} className="student-form">
              <label>
                Tên danh mục *
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="vd: Đồ ăn, Nước uống, Cơm trưa…"
                />
              </label>
              <label>
                Danh mục cha (tùy chọn)
                <select value={parentId} onChange={(e) => setParentId(e.target.value)}>
                  <option value="">-- Danh mục gốc (không có cha) --</option>
                  {flatCategories
                    .filter(({ item }) => !editing || item.id !== editing.id)
                    .map(({ item, depth }) => (
                      <option key={item.id} value={String(item.id)}>
                        {'— '.repeat(depth)}
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Trạng thái
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                >
                  <option value="ACTIVE">Hoạt động</option>
                  <option value="INACTIVE">Tạm ẩn</option>
                </select>
              </label>
              <div className="form-actions">
                <button
                  type="button"
                  className="refresh"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={saving}>
                  {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Tạo danh mục'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          tone={confirmState.tone}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => {
            const action = confirmState.onConfirm;
            setConfirmState(null);
            void action();
          }}
        />
      )}
    </>
  );
}
