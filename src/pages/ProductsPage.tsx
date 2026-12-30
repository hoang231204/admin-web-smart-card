import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import type { AuthUser, ProductCategoryItem, ProductItem } from '../types/admin';
import {
  createProductApi,
  deleteProductApi,
  hasPermission,
  listProductCategoriesApi,
  listProductsApi,
  notifyApiError,
  notifyApiSuccess,
  updateProductApi,
} from '../services/api';
import { formatMoney } from '../utils/format';
import { Badge } from '../components/Badge';
import { BulkActionBar, type BulkAction } from '../components/BulkActionBar';
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function toProductImageSrc(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  return `data:image/jpeg;base64,${trimmed}`;
}

async function compressProductImageToBase64(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được file ảnh.'));
      el.src = objectUrl;
    });
    const maxDim = 480;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProductsPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canCreate = hasPermission(currentUser, 'product_create');
  const canEdit = hasPermission(currentUser, 'product_edit');
  const canDelete = hasPermission(currentUser, 'product_delete');
  const canBulk = canEdit || canDelete;

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<ProductCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'NAME_ASC' | 'PRICE_ASC' | 'PRICE_DESC'>('NEWEST');
  const [reloadKey, setReloadKey] = useState(0);

  // Bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction>('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('25000');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      listProductsApi(undefined, controller.signal),
      listProductCategoriesApi(undefined, controller.signal),
    ])
      .then(([prodList, catList]) => {
        if (controller.signal.aborted) return;
        setProducts(prodList);
        setCategories(catList);
      })
      .catch((err) => {
        if (!controller.signal.aborted) notifyApiError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const categoriesById = useMemo(() => {
    const map = new Map<number, ProductCategoryItem>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const categoryLabelById = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of categories) {
      const names: string[] = [c.name];
      let cur = c.parentId ? categoriesById.get(c.parentId) : undefined;
      let guard = 0;
      while (cur && guard < 10) {
        names.unshift(cur.name);
        cur = cur.parentId ? categoriesById.get(cur.parentId) : undefined;
        guard += 1;
      }
      map.set(c.id, names.join(' → '));
    }
    return map;
  }, [categories, categoriesById]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(search);

    // Include descendant categories when filtering by a parent category
    let allowedCatIds: Set<number> | null = null;
    if (categoryFilter) {
      const rootId = Number(categoryFilter);
      allowedCatIds = new Set<number>([rootId]);
      let added = true;
      while (added) {
        added = false;
        for (const c of categories) {
          if (c.parentId !== null && allowedCatIds.has(c.parentId) && !allowedCatIds.has(c.id)) {
            allowedCatIds.add(c.id);
            added = true;
          }
        }
      }
    }

    const list = products.filter((p) => {
      if (allowedCatIds && !allowedCatIds.has(p.categoryId)) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        const catLabel = categoryLabelById.get(p.categoryId) ?? p.categoryName ?? '';
        const hay = normalizeSearch(`${p.name} ${catLabel}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'NAME_ASC') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    }
    if (sortBy === 'PRICE_ASC') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'PRICE_DESC') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [products, categories, categoryFilter, statusFilter, search, sortBy, categoryLabelById]);

  const visibleIdStrings = useMemo(() => filtered.map((p) => String(p.id)), [filtered]);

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

  function openCreate() {
    setEditing(null);
    setCategoryId(categories[0] ? String(categories[0].id) : '');
    setName('');
    setPrice('25000');
    setImageBase64(null);
    setStatus('ACTIVE');
    setModalOpen(true);
  }

  function openEdit(item: ProductItem) {
    setEditing(item);
    setCategoryId(String(item.categoryId));
    setName(item.name);
    setPrice(String(item.price));
    setImageBase64(item.imageBase64 ?? null);
    setStatus(item.status);
    setModalOpen(true);
  }

  async function handleImageFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notifyApiError(new Error('Vui lòng chọn file hình ảnh (JPG, PNG, WEBP).'));
      return;
    }
    setImageBusy(true);
    try {
      const dataUrl = await compressProductImageToBase64(file);
      setImageBase64(dataUrl);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setImageBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const parsedCat = Number(categoryId);
    const parsedPrice = Number(price);
    if (!Number.isInteger(parsedCat) || parsedCat <= 0) {
      notifyApiError(new Error('Vui lòng chọn danh mục sản phẩm.'));
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice <= 0) {
      notifyApiError(new Error('Giá sản phẩm phải là số nguyên dương.'));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        categoryId: parsedCat,
        name: name.trim(),
        price: parsedPrice,
        imageBase64,
        status,
      };
      if (editing) {
        await updateProductApi(editing.id, payload);
        notifyApiSuccess(`Đã cập nhật sản phẩm "${payload.name}".`);
      } else {
        await createProductApi(payload);
        notifyApiSuccess(`Đã thêm sản phẩm "${payload.name}".`);
      }
      setModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(item: ProductItem) {
    setConfirmState({
      title: 'Xóa sản phẩm',
      message: `Bạn có chắc chắn muốn xóa sản phẩm "${item.name}"?`,
      confirmLabel: 'Xóa sản phẩm',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteProductApi(item.id);
          notifyApiSuccess(`Đã xóa sản phẩm "${item.name}".`);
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
    const targets = products.filter((p) => selectedIds.has(String(p.id)));
    if (targets.length === 0) return;

    setBulkBusy(true);
    let ok = 0;
    let fail = 0;
    try {
      if (action === 'LOCK') {
        for (const prod of targets) {
          try {
            await updateProductApi(prod.id, { status: 'INACTIVE' });
            ok += 1;
          } catch {
            fail += 1;
          }
        }
        if (ok > 0) notifyApiSuccess(`Đã ngừng bán ${ok} sản phẩm.`);
        if (fail > 0) notifyApiError(new Error(`Không thể cập nhật ${fail} sản phẩm.`));
      } else if (action === 'DELETE') {
        for (const prod of targets) {
          try {
            await deleteProductApi(prod.id);
            ok += 1;
          } catch {
            fail += 1;
          }
        }
        if (ok > 0) notifyApiSuccess(`Đã xóa ${ok} sản phẩm.`);
        if (fail > 0) notifyApiError(new Error(`Không thể xóa ${fail} sản phẩm.`));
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
        title: 'Xóa nhiều sản phẩm',
        message: `Bạn có chắc chắn muốn xóa ${selectedIds.size} sản phẩm đã chọn?`,
        confirmLabel: 'Xóa đã chọn',
        tone: 'danger',
        onConfirm: () => executeBulk('DELETE'),
      });
    } else {
      setConfirmState({
        title: 'Khóa / ngừng bán nhiều sản phẩm',
        message: `Chuyển ${selectedIds.size} sản phẩm đã chọn sang trạng thái Ngừng bán?`,
        confirmLabel: 'Xác nhận',
        tone: 'primary',
        onConfirm: () => executeBulk('LOCK'),
      });
    }
  }

  const rows = filtered.map((item, idx) => {
    const idStr = String(item.id);
    const cells = [
      <span key="stt" className="muted mono">
        {idx + 1}
      </span>,
      <div key="name" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {toProductImageSrc(item.imageBase64) ? (
          <img
            src={toProductImageSrc(item.imageBase64)!}
            alt={item.name}
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              objectFit: 'cover',
              border: '1px solid var(--sb-border)',
              flexShrink: 0,
            }}
          />
        ) : (
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              background: '#f1f5f9',
              border: '1px solid var(--sb-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#94a3b8',
              fontSize: 11,
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            SP
          </div>
        )}
        <strong>{item.name}</strong>
      </div>,
      categoryLabelById.get(item.categoryId) ?? item.categoryName ?? '—',
      <strong key="price" style={{ color: 'var(--sb-primary)' }}>
        {formatMoney(String(item.price))}
      </strong>,
      <Badge
        key="st"
        value={item.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED'}
        label={item.status === 'ACTIVE' ? 'Đang bán' : 'Ngừng bán'}
      />,
      <div key="act" style={{ display: 'flex', gap: 6 }}>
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
        {!canEdit && !canDelete && <span className="muted">—</span>}
      </div>,
    ];

    if (canBulk) {
      cells.unshift(
        <input
          key="chk"
          type="checkbox"
          className="row-checkbox"
          aria-label={`Chọn sản phẩm ${item.name}`}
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
            aria-label="Chọn tất cả sản phẩm"
            checked={allVisibleSelected}
            onChange={toggleSelectAll}
          />,
        ]
      : []),
    'STT',
    'Tên sản phẩm',
    'Danh mục',
    'Giá bán',
    'Trạng thái',
    'Thao tác',
  ];

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Danh sách sản phẩm</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filtered.length} sản phẩm</span>
            {canCreate && (
              <button type="button" className="primary-button" onClick={openCreate}>
                + Thêm sản phẩm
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
              placeholder="Tên sản phẩm, danh mục…"
            />
          </label>
          <label className="filter-label">
            Danh mục
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {categoryLabelById.get(c.id) ?? c.name}
                </option>
              ))}
            </select>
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
              <option value="ACTIVE">Đang bán</option>
              <option value="INACTIVE">Ngừng bán</option>
            </select>
          </label>
          <label className="filter-label">
            Sắp xếp
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'NEWEST' | 'NAME_ASC' | 'PRICE_ASC' | 'PRICE_DESC',
                )
              }
            >
              <option value="NEWEST">Mặc định</option>
              <option value="NAME_ASC">Tên A → Z</option>
              <option value="PRICE_ASC">Giá thấp → cao</option>
              <option value="PRICE_DESC">Giá cao → thấp</option>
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
            Đang tải danh sách sản phẩm…
          </div>
        ) : (
          <DataTable
            headings={headings}
            rows={rows}
            rowKeys={visibleIdStrings}
            selectedIds={selectedIds}
            selectable={canBulk}
            empty="Chưa có sản phẩm nào phù hợp."
          />
        )}
      </section>

      {modalOpen && (
        <div className="detail-backdrop" onClick={() => setModalOpen(false)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Sửa sản phẩm' : 'Thêm sản phẩm'}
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
            <span className="eyebrow">QUẢN LÝ SẢN PHẨM</span>
            <h2>{editing ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm mới'}</h2>
            <form onSubmit={handleSubmit} className="student-form">
              <label>
                Danh mục sản phẩm
                <select
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">-- Chọn danh mục --</option>
                  {categories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {categoryLabelById.get(c.id) ?? c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tên sản phẩm
                <input
                  required
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="vd: Cơm gà xối mỡ, Trà đào…"
                />
              </label>
              <label>
                Giá bán (VND)
                <input
                  type="number"
                  required
                  min={1000}
                  step={1000}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
              <div style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--sb-text-muted, #64748b)' }}>
                  Hình ảnh sản phẩm (tùy chọn)
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {toProductImageSrc(imageBase64) ? (
                    <img
                      src={toProductImageSrc(imageBase64)!}
                      alt="Xem trước sản phẩm"
                      style={{
                        width: 72,
                        height: 72,
                        borderRadius: 10,
                        objectFit: 'cover',
                        border: '1px solid var(--sb-border)',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 72,
                        height: 72,
                        borderRadius: 10,
                        background: '#f8fafc',
                        border: '1px dashed #cbd5e1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11.5,
                        color: '#94a3b8',
                        flexShrink: 0,
                      }}
                    >
                      Chưa có ảnh
                    </div>
                  )}
                  <div style={{ display: 'grid', gap: 6, flex: 1 }}>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={imageBusy}
                      onChange={handleImageFileChange}
                    />
                    {imageBase64 && (
                      <div>
                        <button
                          type="button"
                          className="row-action"
                          style={{ color: '#dc2626', fontSize: 12.5 }}
                          onClick={() => setImageBase64(null)}
                        >
                          Xóa hình ảnh
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <label>
                Trạng thái
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                >
                  <option value="ACTIVE">Đang bán</option>
                  <option value="INACTIVE">Ngừng bán</option>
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
                <button type="submit" className="primary-button" disabled={saving || imageBusy}>
                  {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Thêm sản phẩm'}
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
