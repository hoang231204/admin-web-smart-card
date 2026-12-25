import { useEffect, useMemo, useState, type FormEvent } from 'react';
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
import { ConfirmModal, type ConfirmDialogState } from '../components/ConfirmModal';
import { DataTable } from '../components/DataTable';

export function ProductsPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canCreate = hasPermission(currentUser, 'product_create');
  const canEdit = hasPermission(currentUser, 'product_edit');
  const canDelete = hasPermission(currentUser, 'product_delete');
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<ProductCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('25000');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      listProductsApi(
        {
          categoryId: categoryFilter ? Number(categoryFilter) : undefined,
        },
        controller.signal,
      ),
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
  }, [categoryFilter, reloadKey]);

  const categoryLabelById = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of categories) {
      map.set(c.id, c.parentName ? `${c.parentName} → ${c.name}` : c.name);
    }
    return map;
  }, [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.categoryName ?? '').toLowerCase().includes(q),
    );
  }, [products, search]);

  function openCreate() {
    setEditing(null);
    setCategoryId(categories[0] ? String(categories[0].id) : '');
    setName('');
    setPrice('25000');
    setStatus('ACTIVE');
    setModalOpen(true);
  }

  function openEdit(item: ProductItem) {
    setEditing(item);
    setCategoryId(String(item.categoryId));
    setName(item.name);
    setPrice(String(item.price));
    setStatus(item.status);
    setModalOpen(true);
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
          setReloadKey((k) => k + 1);
        } catch (err) {
          notifyApiError(err);
        }
      },
    });
  }

  const rows = filtered.map((item, idx) => [
    <span key="stt" className="muted mono">
      {idx + 1}
    </span>,
    <strong key="name">{item.name}</strong>,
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
  ]);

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
        </div>

        {loading ? (
          <div className="load-state" role="status">
            Đang tải danh sách sản phẩm…
          </div>
        ) : (
          <DataTable
            headings={['STT', 'Tên sản phẩm', 'Danh mục', 'Giá bán', 'Trạng thái', 'Thao tác']}
            rows={rows}
            empty="Chưa có sản phẩm nào. Hãy tạo danh mục trước rồi thêm sản phẩm."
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
            <span className="eyebrow">QUẢN LÝ SẢN PHẨM</span>
            <h2>{editing ? 'Sửa sản phẩm' : 'Thêm sản phẩm mới'}</h2>
            <form onSubmit={handleSubmit} className="student-form">
              <label>
                Danh mục sản phẩm *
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
                Tên sản phẩm *
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="vd: Cơm gà xối mỡ, Trà đào cam sả…"
                />
              </label>
              <label>
                Giá bán (VNĐ) *
                <input
                  type="number"
                  required
                  min={1000}
                  step={1000}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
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
                <button type="submit" className="primary-button" disabled={saving}>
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
