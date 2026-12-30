import { useEffect, useMemo, useState } from 'react';
import type { ProductCategoryItem, ProductItem } from '../types/admin';
import {
  listProductCategoriesApi,
  listProductsApi,
  notifyApiError,
} from '../services/api';
import { formatMoney } from '../utils/format';

export interface PosCartItem {
  product: ProductItem;
  quantity: number;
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

function toProductImageSrc(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  return `data:image/jpeg;base64,${trimmed}`;
}

export function PosPage({
  onProceedToCreateOrder,
}: {
  onProceedToCreateOrder: (items: PosCartItem[]) => void;
}) {
  const [categories, setCategories] = useState<ProductCategoryItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [cart, setCart] = useState<PosCartItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      listProductCategoriesApi({ status: 'ACTIVE' }, controller.signal),
      listProductsApi({ status: 'ACTIVE' }, controller.signal),
    ])
      .then(([cats, prods]) => {
        if (controller.signal.aborted) return;
        setCategories(cats);
        setProducts(prods);
      })
      .catch((err) => {
        if (!controller.signal.aborted) notifyApiError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const categoriesById = useMemo(() => {
    const map = new Map<number, ProductCategoryItem>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const categoryPathById = useMemo(() => {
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

  const filteredProducts = useMemo(() => {
    const q = normalizeSearch(search);
    let allowedCatIds: Set<number> | null = null;
    if (selectedCategoryId) {
      const rootId = Number(selectedCategoryId);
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

    return products.filter((p) => {
      if (allowedCatIds && !allowedCatIds.has(p.categoryId)) return false;
      if (q) {
        const catPath = categoryPathById.get(p.categoryId) ?? p.categoryName ?? '';
        if (!normalizeSearch(`${p.name} ${catPath}`).includes(q)) return false;
      }
      return true;
    });
  }, [products, categories, selectedCategoryId, search, categoryPathById]);

  // Group products by category (sorted by category path)
  const groupedSections = useMemo(() => {
    const map = new Map<number, { categoryId: number; title: string; items: ProductItem[] }>();
    for (const p of filteredProducts) {
      const existing = map.get(p.categoryId);
      if (existing) {
        existing.items.push(p);
      } else {
        map.set(p.categoryId, {
          categoryId: p.categoryId,
          title: categoryPathById.get(p.categoryId) ?? p.categoryName ?? 'Khác',
          items: [p],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title, 'vi'));
  }, [filteredProducts, categoryPathById]);

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of cart) map.set(item.product.id, item.quantity);
    return map;
  }, [cart]);

  const totalCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const totalAmount = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [cart],
  );

  function addProduct(product: ProductItem) {
    setCart((prev) => {
      const idx = prev.findIndex((it) => it.product.id === product.id);
      if (idx >= 0) {
        return prev.map((it, i) =>
          i === idx ? { ...it, quantity: Math.min(999, it.quantity + 1) } : it,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  }

  function changeQty(productId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((it) =>
          it.product.id === productId
            ? { ...it, quantity: Math.min(999, it.quantity + delta) }
            : it,
        )
        .filter((it) => it.quantity > 0),
    );
  }

  function removeItem(productId: number) {
    setCart((prev) => prev.filter((it) => it.product.id !== productId));
  }

  const rootAndActiveCategories = useMemo(
    () =>
      [...categories].sort((a, b) =>
        (categoryPathById.get(a.id) ?? a.name).localeCompare(
          categoryPathById.get(b.id) ?? b.name,
          'vi',
        ),
      ),
    [categories, categoryPathById],
  );

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 20,
        alignItems: 'flex-start',
      }}
    >
      {/* Left: Menu */}
      <section className="panel" style={{ flex: '1 1 560px', minWidth: 0 }}>
        <div className="panel-head">
          <div>
            <h2>Thực đơn bán hàng</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{filteredProducts.length} sản phẩm</span>
          </div>
        </div>

        <div className="table-controls" style={{ marginBottom: 14 }}>
          <label className="search-label" style={{ flex: 1 }}>
            Tìm kiếm sản phẩm
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Gõ tên món ăn, đồ uống, danh mục…"
            />
          </label>
        </div>

        {/* Category Filter Tabs */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 20,
          }}
        >
          <button
            type="button"
            onClick={() => setSelectedCategoryId('')}
            style={{
              padding: '7px 14px',
              borderRadius: 999,
              border: '1px solid',
              borderColor: selectedCategoryId === '' ? 'var(--sb-primary)' : 'var(--sb-border)',
              background: selectedCategoryId === '' ? 'var(--sb-primary)' : '#ffffff',
              color: selectedCategoryId === '' ? '#ffffff' : '#334155',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Tất cả
          </button>
          {rootAndActiveCategories.map((cat) => {
            const active = selectedCategoryId === String(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(String(cat.id))}
                style={{
                  padding: '7px 14px',
                  borderRadius: 999,
                  border: '1px solid',
                  borderColor: active ? 'var(--sb-primary)' : 'var(--sb-border)',
                  background: active ? 'var(--sb-primary)' : '#ffffff',
                  color: active ? '#ffffff' : '#334155',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {categoryPathById.get(cat.id) ?? cat.name}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="load-state" role="status">
            Đang tải thực đơn sản phẩm…
          </div>
        ) : groupedSections.length === 0 ? (
          <div className="table-empty">
            Chưa có sản phẩm nào đang bán phù hợp. Vui lòng thêm sản phẩm ở mục Sản phẩm.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 24 }}>
            {groupedSections.map((group) => (
              <div key={group.categoryId}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 12,
                    paddingBottom: 6,
                    borderBottom: '1px solid var(--sb-border)',
                  }}
                >
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 15.5,
                      fontWeight: 700,
                      color: '#1e293b',
                    }}
                  >
                    {group.title}
                  </h3>
                  <span className="muted" style={{ fontSize: 12.5 }}>
                    {group.items.length} món
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
                    gap: 14,
                  }}
                >
                  {group.items.map((product) => {
                    const imgSrc = toProductImageSrc(product.imageBase64);
                    const inCartQty = cartQtyByProductId.get(product.id) ?? 0;

                    return (
                      <div
                        key={product.id}
                        style={{
                          border: '1.5px solid',
                          borderColor: inCartQty > 0 ? 'var(--sb-primary)' : 'var(--sb-border)',
                          borderRadius: 12,
                          background: '#ffffff',
                          overflow: 'hidden',
                          display: 'flex',
                          flexDirection: 'column',
                          boxShadow:
                            inCartQty > 0
                              ? '0 4px 14px rgba(78, 115, 223, 0.14)'
                              : '0 1px 3px rgba(15, 23, 42, 0.04)',
                          transition: 'border-color 0.15s, box-shadow 0.15s',
                        }}
                      >
                        <div
                          style={{
                            position: 'relative',
                            width: '100%',
                            height: 132,
                            background: '#f1f5f9',
                            overflow: 'hidden',
                          }}
                        >
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={product.name}
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                display: 'block',
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: '#94a3b8',
                                fontSize: 13,
                                fontWeight: 600,
                              }}
                            >
                              Chưa có ảnh
                            </div>
                          )}
                          {inCartQty > 0 && (
                            <span
                              style={{
                                position: 'absolute',
                                top: 8,
                                right: 8,
                                background: 'var(--sb-primary)',
                                color: '#ffffff',
                                borderRadius: 999,
                                padding: '2px 9px',
                                fontSize: 12,
                                fontWeight: 700,
                                boxShadow: '0 2px 6px rgba(15, 23, 42, 0.25)',
                              }}
                            >
                              ×{inCartQty}
                            </span>
                          )}
                        </div>

                        <div
                          style={{
                            padding: '10px 12px 12px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            flex: 1,
                          }}
                        >
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: 14,
                              color: '#1e293b',
                              lineHeight: 1.35,
                              minHeight: 38,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}
                            title={product.name}
                          >
                            {product.name}
                          </div>

                          <div
                            style={{
                              marginTop: 'auto',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}
                          >
                            <strong style={{ color: 'var(--sb-primary)', fontSize: 14.5 }}>
                              {formatMoney(String(product.price))}
                            </strong>

                            {inCartQty > 0 ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <button
                                  type="button"
                                  onClick={() => changeQty(product.id, -1)}
                                  aria-label={`Giảm ${product.name}`}
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 7,
                                    border: '1px solid var(--sb-border)',
                                    background: '#f8fafc',
                                    color: '#1e293b',
                                    fontWeight: 700,
                                    fontSize: 15,
                                    cursor: 'pointer',
                                    lineHeight: '1',
                                  }}
                                >
                                  −
                                </button>
                                <span
                                  className="mono"
                                  style={{
                                    minWidth: 20,
                                    textAlign: 'center',
                                    fontWeight: 700,
                                    fontSize: 13,
                                  }}
                                >
                                  {inCartQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addProduct(product)}
                                  aria-label={`Thêm ${product.name}`}
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 7,
                                    border: 'none',
                                    background: 'var(--sb-primary)',
                                    color: '#ffffff',
                                    fontWeight: 700,
                                    fontSize: 16,
                                    cursor: 'pointer',
                                    lineHeight: '1',
                                  }}
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => addProduct(product)}
                                title="Thêm vào đơn hàng"
                                aria-label={`Thêm ${product.name}`}
                                style={{
                                  width: 32,
                                  height: 32,
                                  borderRadius: 8,
                                  border: 'none',
                                  background: 'var(--sb-primary)',
                                  color: '#ffffff',
                                  fontWeight: 700,
                                  fontSize: 19,
                                  cursor: 'pointer',
                                  lineHeight: '1',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                +
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Right: Sticky Cart */}
      <aside
        className="panel"
        style={{
          flex: '0 0 340px',
          width: 340,
          maxWidth: '100%',
          position: 'sticky',
          top: 20,
        }}
      >
        <div className="panel-head" style={{ marginBottom: 14 }}>
          <div>
            <h2>Giỏ hàng</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{totalCount} món</span>
            {cart.length > 0 && (
              <button
                type="button"
                className="row-action"
                style={{ color: '#dc2626', fontSize: 12.5 }}
                onClick={() => setCart([])}
              >
                Xóa hết
              </button>
            )}
          </div>
        </div>

        {cart.length === 0 ? (
          <div
            style={{
              padding: '28px 14px',
              textAlign: 'center',
              color: '#64748b',
              fontSize: 13.5,
              background: '#f8fafc',
              borderRadius: 10,
              border: '1px dashed #cbd5e1',
              marginBottom: 16,
            }}
          >
            Chưa có sản phẩm nào được chọn. Bấm dấu <strong>+</strong> trên sản phẩm để thêm vào
            đơn.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gap: 10,
              maxHeight: 420,
              overflowY: 'auto',
              marginBottom: 16,
            }}
          >
            {cart.map(({ product, quantity }) => {
              const imgSrc = toProductImageSrc(product.imageBase64);
              return (
                <div
                  key={product.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 10px',
                    border: '1px solid var(--sb-border)',
                    borderRadius: 10,
                    background: '#f8fafc',
                  }}
                >
                  {imgSrc && (
                    <img
                      src={imgSrc}
                      alt={product.name}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 7,
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 13.5,
                        color: '#1e293b',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {product.name}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      {formatMoney(String(product.price * quantity))}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => changeQty(product.id, -1)}
                      aria-label={`Giảm ${product.name}`}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 6,
                        border: '1px solid var(--sb-border)',
                        background: '#ffffff',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      −
                    </button>
                    <span
                      className="mono"
                      style={{ minWidth: 20, textAlign: 'center', fontWeight: 700, fontSize: 13 }}
                    >
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => changeQty(product.id, 1)}
                      aria-label={`Tăng ${product.name}`}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 6,
                        border: '1px solid var(--sb-border)',
                        background: '#ffffff',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(product.id)}
                      aria-label={`Xóa ${product.name}`}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 6,
                        border: 'none',
                        background: '#fee2e2',
                        color: '#dc2626',
                        fontWeight: 700,
                        cursor: 'pointer',
                        marginLeft: 2,
                      }}
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 14px',
            borderRadius: 10,
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            marginBottom: 14,
          }}
        >
          <span style={{ fontWeight: 600, fontSize: 14, color: '#1e293b' }}>Tổng tiền</span>
          <strong style={{ fontSize: 18, color: 'var(--sb-primary)' }}>
            {formatMoney(String(totalAmount))}
          </strong>
        </div>

        <button
          type="button"
          className="primary-button"
          disabled={cart.length === 0}
          onClick={() => onProceedToCreateOrder(cart)}
          style={{ width: '100%', padding: '11px 16px', fontSize: 14.5 }}
        >
          Tạo đơn hàng ({totalCount})
        </button>
      </aside>
    </div>
  );
}
