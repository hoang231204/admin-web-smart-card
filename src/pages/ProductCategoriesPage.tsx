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
import { BulkActionBar, type BulkAction } from '../components/BulkActionBar';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';

interface FlattenedCategory {
  item: ProductCategoryItem;
  depth: number;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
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
  const canBulk = canEdit || canDelete;

  const [categories, setCategories] = useState<ProductCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'ROOT' | 'CHILD'>('ALL');
  const [sortBy, setSortBy] = useState<'TREE' | 'NAME_ASC' | 'NAME_DESC' | 'PRODUCTS_DESC'>('TREE');
  const [reloadKey, setReloadKey] = useState(0);

  // Bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction>('');
  const [bulkBusy, setBulkBusy] = useState(false);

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
    const q = normalizeSearch(search);
    const list = flatCategories.filter(({ item }) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (levelFilter === 'ROOT' && item.parentId !== null) return false;
      if (levelFilter === 'CHILD' && item.parentId === null) return false;
      if (q) {
        const hay = normalizeSearch(`${item.name} ${item.parentName ?? ''}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'NAME_ASC') {
      return [...list].sort((a, b) => a.item.name.localeCompare(b.item.name, 'vi'));
    }
    if (sortBy === 'NAME_DESC') {
      return [...list].sort((a, b) => b.item.name.localeCompare(a.item.name, 'vi'));
    }
    if (sortBy === 'PRODUCTS_DESC') {
      return [...list].sort((a, b) => (b.item.productCount ?? 0) - (a.item.productCount ?? 0));
    }
    return list;
  }, [flatCategories, search, statusFilter, levelFilter, sortBy]);

  const visibleIdStrings = useMemo(
    () => filtered.map(({ item }) => String(item.id)),
    [filtered],
  );

  const allVisibleSelected =
    visibleIdStrings.length > 0 && visibleIdStrings.every((id) => selectedIds.has(id));

  function toggleSelectAll() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIdStrings.forEach((id) => next.delete(id));
      } else {
        visibleIdStrings.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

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
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(String(item.id));
            return next;
          });
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err);
        }
      },
    });
  }

  async function executeBulk(action: BulkAction) {
    const targets = categories.filter((c) => selectedIds.has(String(c.id)));
    if (targets.length === 0) return;

    setBulkBusy(true);
    let ok = 0;
    let fail = 0;
    try {
      if (action === 'LOCK') {
        for (const cat of targets) {
          try {
            await updateProductCategoryApi(cat.id, { status: 'INACTIVE' });
            ok += 1;
          } catch {
            fail += 1;
          }
        }
        if (ok > 0) notifyApiSuccess(`Đã tạm ẩn ${ok} danh mục.`);
        if (fail > 0) notifyApiError(new Error(`Không thể tạm ẩn ${fail} danh mục.`));
      } else if (action === 'DELETE') {
        // Delete deeper child categories first so parent-child deletion succeeds cleanly
        const depthMap = new Map(flatCategories.map(({ item, depth }) => [item.id, depth]));
        const ordered = [...targets].sort(
          (a, b) => (depthMap.get(b.id) ?? 0) - (depthMap.get(a.id) ?? 0),
        );
        for (const cat of ordered) {
          try {
            await deleteProductCategoryApi(cat.id);
            ok += 1;
          } catch {
            fail += 1;
          }
        }
        if (ok > 0) notifyApiSuccess(`Đã xóa ${ok} danh mục.`);
        if (fail > 0) {
          notifyApiError(
            new Error(`${fail} danh mục không thể xóa (đang chứa danh mục con hoặc sản phẩm).`),
          );
        }
      }
      setSelectedIds(new Set());
      setBulkAction('');
      setReloadKey((k) => k + 1);
    } finally {
      setBulkBusy(false);
    }
  }

  function handleBulkApply() {
    if (!bulkAction || selectedIds.size === 0 || bulkBusy) return;
    if (bulkAction === 'DELETE') {
      setConfirmState({
        title: 'Xóa nhiều danh mục',
        message: `Bạn có chắc chắn muốn xóa ${selectedIds.size} danh mục đã chọn?`,
        confirmLabel: 'Xóa đã chọn',
        tone: 'danger',
        onConfirm: () => executeBulk('DELETE'),
      });
    } else {
      setConfirmState({
        title: 'Khóa / tạm ẩn nhiều danh mục',
        message: `Chuyển ${selectedIds.size} danh mục đã chọn sang trạng thái Tạm ẩn?`,
        confirmLabel: 'Xác nhận',
        tone: 'primary',
        onConfirm: () => executeBulk('LOCK'),
      });
    }
  }

  const rows = filtered.map(({ item, depth }, idx) => {
    const idStr = String(item.id);
    const cells = [
      <span key="stt" className="muted mono">
        {idx + 1}
      </span>,
      <div
        key="name"
        style={{
          paddingLeft: sortBy === 'TREE' ? depth * 22 : 0,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontWeight: depth === 0 ? 700 : 500,
        }}
      >
        {sortBy === 'TREE' && depth > 0 && <span className="muted">└─</span>}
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
    ];

    if (canBulk) {
      cells.unshift(
        <input
          key="chk"
          type="checkbox"
          className="row-checkbox"
          aria-label={`Chọn danh mục ${item.name}`}
          checked={selectedIds.has(idStr)}
          onChange={() => toggleSelectOne(idStr)}
        />,
      );
    }
    return cells;
  });

  const headings = [
    ...(canBulk
      ? [
          <input
            key="all"
            type="checkbox"
            className="row-checkbox"
            aria-label="Chọn tất cả danh mục"
            checked={allVisibleSelected}
            onChange={toggleSelectAll}
          />,
        ]
      : []),
    'STT',
    'Tên danh mục',
    'Danh mục cha',
    'Số sản phẩm',
    'Trạng thái',
    'Thao tác',
  ];

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Danh mục sản phẩm</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filtered.length} danh mục</span>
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
              placeholder="Tên danh mục, danh mục cha…"
            />
          </label>
          <label className="filter-label">
            Trạng thái
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')
              }
            >
              <option value="ALL">Tất cả</option>
              <option value="ACTIVE">Hoạt động</option>
              <option value="INACTIVE">Tạm ẩn</option>
            </select>
          </label>
          <label className="filter-label">
            Cấp danh mục
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as 'ALL' | 'ROOT' | 'CHILD')}
            >
              <option value="ALL">Tất cả cấp</option>
              <option value="ROOT">Danh mục gốc</option>
              <option value="CHILD">Danh mục con</option>
            </select>
          </label>
          <label className="filter-label">
            Sắp xếp
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'TREE' | 'NAME_ASC' | 'NAME_DESC' | 'PRODUCTS_DESC',
                )
              }
            >
              <option value="TREE">Theo cây phân cấp</option>
              <option value="NAME_ASC">Tên A → Z</option>
              <option value="NAME_DESC">Tên Z → A</option>
              <option value="PRODUCTS_DESC">Nhiều sản phẩm nhất</option>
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

        {loading ? (
          <div className="load-state" role="status">
            Đang tải danh mục sản phẩm…
          </div>
        ) : (
          <DataTable
            headings={headings}
            rows={rows}
            rowKeys={visibleIdStrings}
            selectedIds={selectedIds}
            selectable={canBulk}
            empty="Chưa có danh mục sản phẩm nào phù hợp."
          />
        )}
      </section>

      {modalOpen && (
        <div className="detail-backdrop" onClick={() => setModalOpen(false)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Sửa danh mục' : 'Thêm danh mục'}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-detail"
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">DANH MỤC SẢN PHẨM</span>
            <h2>{editing ? 'Chỉnh sửa danh mục' : 'Thêm danh mục mới'}</h2>
            <form onSubmit={handleSubmit} className="student-form">
              <label>
                Tên danh mục
                <input
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="vd: Đồ ăn, Đồ uống, Cơm trưa…"
                />
              </label>
              <label>
                Danh mục cha (tùy chọn)
                <select value={parentId} onChange={(e) => setParentId(e.target.value)}>
                  <option value="">-- Không có (Danh mục gốc) --</option>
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
