import { useEffect, useMemo, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import type {
  AuthUser,
  OrderItemRecord,
  OrderPaymentMethod,
  PaymentMethodSettings,
  ProductCategoryItem,
  ProductItem,
  ServerPageMeta,
  Student,
} from '../types/admin';
import {
  BackendApiError,
  confirmCashOrderApi,
  createOrderApi,
  getOrderDetailApi,
  getPaymentMethodSettingsApi,
  hasPermission,
  listOrdersApi,
  listProductCategoriesApi,
  listProductsApi,
  notifyApiError,
  notifyApiSuccess,
  updateOrderPaymentMethodApi,
} from '../services/api';
import { formatDateTime, formatMoney } from '../utils/format';
import { Badge } from '../components/Badge';
import { DataTable } from '../components/DataTable';
import { Pager } from '../components/Pager';
import { SearchableCombobox } from '../components/SearchableCombobox';

function paymentMethodLabel(method?: OrderPaymentMethod): string {
  if (method === 'VIETQR_SEPAY') return 'VietQR (SePay)';
  if (method === 'CASH') return 'Tiền mặt';
  return 'Ví thẻ SV';
}

export function OrdersPage({
  students,
  studentsById,
  currentUser,
  initialCartItems,
  onConsumeInitialCart,
}: {
  students: Student[];
  studentsById: Map<string, Student>;
  currentUser: AuthUser | null;
  initialCartItems?: Array<{ product: ProductItem; quantity: number }> | null;
  onConsumeInitialCart?: () => void;
}) {
  const canCreateOrder = hasPermission(currentUser, 'order_create');
  const [orders, setOrders] = useState<OrderItemRecord[]>([]);
  const [meta, setMeta] = useState<ServerPageMeta>({
    total: 0,
    from: 0,
    to: 0,
    perPage: 10,
    currentPage: 1,
    lastPage: 1,
  });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sort, setSort] = useState('-createdAt');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Catalog & Payment Method Settings
  const [categories, setCategories] = useState<ProductCategoryItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentMethodSettings>({
    smartCardWallet: true,
    vietqrSepay: true,
    cash: true,
  });

  // Create order modal
  const [formOpen, setFormOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [orderItems, setOrderItems] = useState<Array<{ product: ProductItem; quantity: number }>>([]);
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>('SMART_CARD_WALLET');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Order Detail modal
  const [detailOrder, setDetailOrder] = useState<OrderItemRecord | null>(null);
  const [appQrDataUrl, setAppQrDataUrl] = useState<string>('');
  const [switchingMethod, setSwitchingMethod] = useState(false);
  const [confirmingCash, setConfirmingCash] = useState(false);

  const enabledMethods = useMemo<OrderPaymentMethod[]>(() => {
    const list: OrderPaymentMethod[] = [];
    if (paymentSettings.smartCardWallet) list.push('SMART_CARD_WALLET');
    if (paymentSettings.vietqrSepay) list.push('VIETQR_SEPAY');
    if (paymentSettings.cash) list.push('CASH');
    return list;
  }, [paymentSettings]);

  const categoriesById = useMemo(() => {
    const map = new Map<number, ProductCategoryItem>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const categoryOptions = useMemo(() => {
    function buildPath(cat: ProductCategoryItem): string {
      const names: string[] = [cat.name];
      let cur = cat.parentId ? categoriesById.get(cat.parentId) : undefined;
      let guard = 0;
      while (cur && guard < 10) {
        names.unshift(cur.name);
        cur = cur.parentId ? categoriesById.get(cur.parentId) : undefined;
        guard += 1;
      }
      return names.join(' → ');
    }
    return categories
      .map((cat) => ({ id: cat.id, label: buildPath(cat) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  }, [categories, categoriesById]);

  // Include products in selectedCategoryId AND all descendant categories
  const filteredProducts = useMemo(() => {
    if (!selectedCategoryId) return products;
    const rootId = Number(selectedCategoryId);
    const allowedIds = new Set<number>([rootId]);
    let added = true;
    while (added) {
      added = false;
      for (const c of categories) {
        if (c.parentId !== null && allowedIds.has(c.parentId) && !allowedIds.has(c.id)) {
          allowedIds.add(c.id);
          added = true;
        }
      }
    }
    return products.filter((p) => allowedIds.has(p.categoryId));
  }, [products, categories, selectedCategoryId]);

  const studentOptions = useMemo(
    () =>
      students.map((s) => ({
        value: s.studentCode,
        label: s.fullName,
        sublabel: s.studentCode,
        searchText: `${s.studentCode} ${s.fullName} ${s.email ?? ''}`,
      })),
    [students],
  );

  const productOptions = useMemo(
    () =>
      filteredProducts.map((p) => ({
        value: String(p.id),
        label: p.name,
        sublabel: formatMoney(String(p.price)),
        searchText: `${p.name} ${p.categoryName ?? ''}`,
      })),
    [filteredProducts],
  );

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === selectedProductId) ?? null,
    [products, selectedProductId],
  );

  const totalItemCount = useMemo(
    () => orderItems.reduce((sum, item) => sum + item.quantity, 0),
    [orderItems],
  );

  const computedTotalAmount = useMemo(
    () => orderItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [orderItems],
  );

  function handleAddProductToOrder() {
    if (!selectedProduct) return;
    setOrderItems((prev) => {
      const idx = prev.findIndex((it) => it.product.id === selectedProduct.id);
      if (idx >= 0) {
        return prev.map((it, i) =>
          i === idx ? { ...it, quantity: Math.min(999, it.quantity + 1) } : it,
        );
      }
      return [...prev, { product: selectedProduct, quantity: 1 }];
    });
    setSelectedProductId('');
    if (formError) setFormError('');
  }

  function handleChangeOrderItemQty(productId: number, delta: number) {
    setOrderItems((prev) =>
      prev
        .map((it) =>
          it.product.id === productId
            ? { ...it, quantity: Math.min(999, it.quantity + delta) }
            : it,
        )
        .filter((it) => it.quantity > 0),
    );
  }

  function handleRemoveOrderItem(productId: number) {
    setOrderItems((prev) => prev.filter((it) => it.product.id !== productId));
  }

  async function loadCatalogAndSettings() {
    try {
      const [cats, prods, settings] = await Promise.all([
        listProductCategoriesApi({ status: 'ACTIVE' }),
        listProductsApi({ status: 'ACTIVE' }),
        getPaymentMethodSettingsApi(),
      ]);
      setCategories(cats);
      setProducts(prods);
      setPaymentSettings(settings);
    } catch {
      // Keep defaults if catalog or settings fail silently on background fetch
    }
  }

  useEffect(() => {
    void loadCatalogAndSettings();
  }, []);

  // Auto-open Create Order modal when navigated from POS Sales Menu with selected items
  useEffect(() => {
    if (!initialCartItems || initialCartItems.length === 0) return;
    setFormError('');
    setStudentId('');
    setSelectedCategoryId('');
    setSelectedProductId('');
    setOrderItems(initialCartItems.map((it) => ({ product: it.product, quantity: it.quantity })));
    const defaultMethod: OrderPaymentMethod = paymentSettings.smartCardWallet
      ? 'SMART_CARD_WALLET'
      : paymentSettings.vietqrSepay
        ? 'VIETQR_SEPAY'
        : 'CASH';
    setPaymentMethod(defaultMethod);
    setFormOpen(true);
    void loadCatalogAndSettings();
    onConsumeInitialCart?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCartItems]);

  async function generateAppQr(order: OrderItemRecord) {
    try {
      const payload = JSON.stringify({
        type: 'SMART_CARD_ORDER',
        orderId: order.id,
        orderCode: order.orderCode,
      });
      const dataUrl = await QRCode.toDataURL(payload, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      setAppQrDataUrl(dataUrl);
    } catch {
      setAppQrDataUrl('');
    }
  }

  async function openOrderDetailModal(order: OrderItemRecord) {
    setDetailOrder(order);
    setAppQrDataUrl('');
    if (
      order.status === 'PENDING' &&
      order.paymentMethod !== 'VIETQR_SEPAY' &&
      order.paymentMethod !== 'CASH'
    ) {
      void generateAppQr(order);
    }
    try {
      const fresh = await getOrderDetailApi(order.id);
      setDetailOrder(fresh);
      if (
        fresh.status === 'PENDING' &&
        fresh.paymentMethod !== 'VIETQR_SEPAY' &&
        fresh.paymentMethod !== 'CASH'
      ) {
        void generateAppQr(fresh);
      }
    } catch {
      // Keep initial row data
    }
  }

  // Auto-poll order status while detail modal is open on a PENDING order
  useEffect(() => {
    if (!detailOrder || detailOrder.status !== 'PENDING') return;
    const orderId = detailOrder.id;
    let cancelled = false;

    const timer = window.setInterval(() => {
      void getOrderDetailApi(orderId)
        .then((fresh) => {
          if (cancelled) return;
          if (fresh.status !== 'PENDING') {
            setDetailOrder(fresh);
            setOrders((prev) => prev.map((o) => (o.id === fresh.id ? fresh : o)));
            if (fresh.status === 'PAID') {
              notifyApiSuccess(
                `Đơn hàng ${fresh.orderCode} đã thanh toán thành công (${paymentMethodLabel(fresh.paymentMethod)}).`,
              );
            }
          }
        })
        .catch(() => {
          // Ignore transient polling errors
        });
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [detailOrder?.id, detailOrder?.status]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    listOrdersApi(
      {
        page,
        perPage,
        search: debouncedSearch,
        status: statusFilter,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        sort,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setOrders(res.items);
        setMeta(res.meta);
        if (res.meta.currentPage !== page) {
          setPage(res.meta.currentPage);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof BackendApiError
            ? `[${err.code}] ${err.message}`
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách đơn hàng.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, perPage, debouncedSearch, statusFilter, fromDate, toDate, sort, reloadKey]);

  function openCreateOrderModal() {
    setFormError('');
    setStudentId('');
    setSelectedCategoryId('');
    setSelectedProductId('');
    setOrderItems([]);
    const defaultMethod: OrderPaymentMethod = paymentSettings.smartCardWallet
      ? 'SMART_CARD_WALLET'
      : paymentSettings.vietqrSepay
        ? 'VIETQR_SEPAY'
        : 'CASH';
    setPaymentMethod(defaultMethod);
    setFormOpen(true);
    void loadCatalogAndSettings();
  }

  async function handleCreateOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const finalItems =
      orderItems.length > 0
        ? orderItems
        : selectedProduct
          ? [{ product: selectedProduct, quantity: 1 }]
          : [];

    if (finalItems.length === 0) {
      setFormError('Vui lòng chọn và thêm ít nhất một sản phẩm vào đơn hàng.');
      return;
    }
    if (!enabledMethods.includes(paymentMethod)) {
      setFormError('Phương thức thanh toán này đang bị tắt trong Cấu hình.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const created = await createOrderApi({
        studentId: studentId || null,
        items: finalItems.map((it) => ({
          productId: it.product.id,
          quantity: it.quantity,
        })),
        paymentMethod,
      });
      setFormOpen(false);
      notifyApiSuccess(
        `Đã tạo đơn hàng ${created.orderCode} (${formatMoney(String(created.totalAmount))}).`,
      );
      setPage(1);
      setReloadKey((k) => k + 1);
      void openOrderDetailModal(created);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleSwitchPaymentMethod(nextMethod: OrderPaymentMethod) {
    if (!detailOrder || switchingMethod || detailOrder.paymentMethod === nextMethod) return;
    setSwitchingMethod(true);
    try {
      const updated = await updateOrderPaymentMethodApi(detailOrder.id, nextMethod);
      setDetailOrder(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      if (updated.paymentMethod === 'SMART_CARD_WALLET') {
        void generateAppQr(updated);
      } else {
        setAppQrDataUrl('');
      }
      notifyApiSuccess(`Đã chuyển sang phương thức ${paymentMethodLabel(updated.paymentMethod)}.`);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSwitchingMethod(false);
    }
  }

  async function handleConfirmCashPaid() {
    if (!detailOrder || confirmingCash) return;
    setConfirmingCash(true);
    try {
      const updated = await confirmCashOrderApi(detailOrder.id);
      setDetailOrder(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      notifyApiSuccess(`Đã xác nhận thu tiền mặt đơn hàng ${updated.orderCode}.`);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setConfirmingCash(false);
    }
  }

  function resolveOrderStudent(order: OrderItemRecord): { code: string; name: string } {
    const rawId = order.studentId?.trim();
    if (!rawId) {
      return { code: '—', name: 'Khách vãng lai' };
    }
    const upper = rawId.toUpperCase();
    const owner =
      studentsById.get(rawId) ??
      students.find(
        (s) =>
          s.id.toUpperCase() === upper ||
          s.studentCode.toUpperCase() === upper,
      );
    return {
      code: owner?.studentCode ?? rawId,
      name: owner?.fullName ?? order.studentName ?? rawId,
    };
  }

  const rows = orders.map((order) => {
    const resolved = resolveOrderStudent(order);
    return [
      <span key="code" className="mono">
        {order.orderCode}
      </span>,
      <span key="scode" className="mono">
        {resolved.code}
      </span>,
      resolved.name,
      order.description || '—',
      formatMoney(String(order.totalAmount)),
      <span
        key="pm"
        style={{
          display: 'inline-block',
          padding: '2px 8px',
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 600,
          background:
            order.paymentMethod === 'VIETQR_SEPAY'
              ? '#ecfdf5'
              : order.paymentMethod === 'CASH'
                ? '#fffbeb'
                : '#eff6ff',
          color:
            order.paymentMethod === 'VIETQR_SEPAY'
              ? '#047857'
              : order.paymentMethod === 'CASH'
                ? '#b45309'
                : '#1d4ed8',
        }}
      >
        {paymentMethodLabel(order.paymentMethod)}
      </span>,
      <Badge
        key="st"
        value={order.status}
        label={order.status === 'PENDING' ? 'Chờ thanh toán' : undefined}
      />,
      formatDateTime(order.createdAt),
      <button
        key="detail"
        type="button"
        className="act-btn act-detail"
        onClick={() => void openOrderDetailModal(order)}
      >
        Chi tiết
      </button>,
    ];
  });

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Danh sách đơn hàng</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{meta.total} bản ghi</span>
            {canCreateOrder && (
              <button
                type="button"
                className="primary-button"
                onClick={openCreateOrderModal}
              >
                + Tạo đơn hàng
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="form-error" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </p>
        )}

        <div className="table-controls">
          <label className="search-label">
            Tìm kiếm
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mã đơn, sản phẩm…"
            />
          </label>
          <label className="filter-label">
            Trạng thái
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">Tất cả</option>
              <option value="PENDING">Chờ thanh toán</option>
              <option value="PAID">Đã thanh toán</option>
              <option value="CANCELLED">Đã hủy</option>
            </select>
          </label>
          <label className="filter-label">
            Sắp xếp
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value="-createdAt">Mới nhất</option>
              <option value="createdAt">Cũ nhất</option>
              <option value="-totalAmount">Số tiền cao → thấp</option>
              <option value="totalAmount">Số tiền thấp → cao</option>
            </select>
          </label>
          <label className="filter-label">
            Từ ngày
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="filter-label">
            Đến ngày
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>

        {loading ? (
          <div className="load-state" role="status">
            Đang tải danh sách đơn hàng…
          </div>
        ) : (
          <DataTable
            headings={[
              'Mã đơn',
              'Mã sinh viên',
              'Sinh viên',
              'Sản phẩm',
              'Số tiền',
              'Phương thức',
              'Trạng thái',
              'Thời gian',
              'Thao tác',
            ]}
            rows={rows}
            empty="Không có đơn hàng nào phù hợp."
          />
        )}

        <Pager
          page={meta.currentPage}
          pages={meta.lastPage}
          total={meta.total}
          from={meta.from}
          to={meta.to}
          perPage={perPage}
          onPage={setPage}
          onPerPageChange={(nextPerPage) => {
            setPerPage(nextPerPage);
            setPage(1);
          }}
        />
      </section>

      {formOpen && (
        <div className="detail-backdrop" onClick={() => setFormOpen(false)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Tạo đơn hàng mới"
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
            <span className="eyebrow">QUẢN LÝ ĐƠN HÀNG</span>
            <h2>Tạo đơn hàng mới</h2>
            <form onSubmit={handleCreateOrder} className="student-form">
              <SearchableCombobox
                label="Sinh viên"
                placeholder="Nhập mã sinh viên hoặc họ tên…"
                emptySelectedText="Khách vãng lai"
                options={studentOptions}
                value={studentId}
                onChange={setStudentId}
                allowClear
              />

              <label>
                Danh mục sản phẩm
                <select
                  value={selectedCategoryId}
                  onChange={(e) => {
                    setSelectedCategoryId(e.target.value);
                    setSelectedProductId('');
                  }}
                >
                  <option value="">-- Tất cả danh mục --</option>
                  {categoryOptions.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <SearchableCombobox
                    label="Sản phẩm"
                    placeholder="Gõ tên sản phẩm để tìm nhanh…"
                    options={productOptions}
                    value={selectedProductId}
                    onChange={setSelectedProductId}
                    allowClear
                    disabled={products.length === 0}
                  />
                </div>
                <button
                  type="button"
                  className="primary-button"
                  disabled={!selectedProduct}
                  onClick={handleAddProductToOrder}
                  title="Thêm sản phẩm vào đơn hàng"
                  aria-label="Thêm sản phẩm vào đơn hàng"
                  style={{
                    height: 40,
                    minWidth: 44,
                    padding: '0 14px',
                    fontSize: 20,
                    lineHeight: '1',
                    flexShrink: 0,
                  }}
                >
                  +
                </button>
              </div>

              {products.length === 0 && (
                <p className="muted" style={{ fontSize: 13, margin: '0' }}>
                  Chưa có sản phẩm nào đang hoạt động. Vui lòng tạo Danh mục và Sản phẩm trước.
                </p>
              )}

              {orderItems.length > 0 && (
                <div
                  style={{
                    border: '1px solid var(--sb-border)',
                    borderRadius: 10,
                    background: '#f8fafc',
                    padding: '10px 12px',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#475569',
                    }}
                  >
                    <span>Sản phẩm đã thêm ({totalItemCount})</span>
                    <button
                      type="button"
                      className="row-action"
                      style={{ color: '#dc2626', fontSize: 12 }}
                      onClick={() => setOrderItems([])}
                    >
                      Xóa tất cả
                    </button>
                  </div>

                  <div style={{ display: 'grid', gap: 8, maxHeight: 190, overflowY: 'auto' }}>
                    {orderItems.map(({ product, quantity: itemQty }) => (
                      <div
                        key={product.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          background: '#ffffff',
                          border: '1px solid var(--sb-border)',
                          borderRadius: 8,
                          padding: '8px 10px',
                        }}
                      >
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
                            {formatMoney(String(product.price))} × {itemQty} ={' '}
                            <strong style={{ color: 'var(--sb-primary)' }}>
                              {formatMoney(String(product.price * itemQty))}
                            </strong>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={() => handleChangeOrderItemQty(product.id, -1)}
                            aria-label={`Giảm số lượng ${product.name}`}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 6,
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
                              minWidth: 24,
                              textAlign: 'center',
                              fontWeight: 700,
                              fontSize: 13.5,
                            }}
                          >
                            {itemQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleChangeOrderItemQty(product.id, 1)}
                            aria-label={`Tăng số lượng ${product.name}`}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 6,
                              border: '1px solid var(--sb-border)',
                              background: '#f8fafc',
                              color: '#1e293b',
                              fontWeight: 700,
                              fontSize: 15,
                              cursor: 'pointer',
                              lineHeight: '1',
                            }}
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveOrderItem(product.id)}
                            title="Bỏ sản phẩm"
                            aria-label={`Bỏ ${product.name}`}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 6,
                              border: 'none',
                              background: '#fee2e2',
                              color: '#dc2626',
                              fontWeight: 700,
                              fontSize: 15,
                              cursor: 'pointer',
                              lineHeight: '1',
                              marginLeft: 2,
                            }}
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                }}
              >
                <span style={{ fontWeight: 600, fontSize: 14, color: '#1e293b' }}>
                  Tổng tiền ({totalItemCount} sản phẩm)
                </span>
                <strong style={{ fontSize: 17, color: 'var(--sb-primary)' }}>
                  {formatMoney(String(computedTotalAmount))}
                </strong>
              </div>

              <label>
                Phương thức thanh toán
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as OrderPaymentMethod)}
                  disabled={enabledMethods.length === 0}
                >
                  {paymentSettings.smartCardWallet && (
                    <option value="SMART_CARD_WALLET">
                      Ví thẻ sinh viên
                    </option>
                  )}
                  {paymentSettings.vietqrSepay && (
                    <option value="VIETQR_SEPAY">
                      Chuyển khoản trực tiếp
                    </option>
                  )}
                  {paymentSettings.cash && (
                    <option value="CASH">
                      Tiền mặt
                    </option>
                  )}
                </select>
              </label>

              {enabledMethods.length === 0 && (
                <p className="form-error" role="alert">
                  Tất cả phương thức thanh toán đang bị tắt trong Cấu hình.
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
                  onClick={() => setFormOpen(false)}
                  disabled={saving}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={
                    saving ||
                    (orderItems.length === 0 && !selectedProduct) ||
                    enabledMethods.length === 0
                  }
                >
                  {saving ? 'Đang tạo…' : 'Tạo đơn hàng'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {detailOrder && (
        <div className="detail-backdrop" onClick={() => setDetailOrder(null)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Chi tiết đơn hàng"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 480 }}
          >
            <button
              className="close-detail"
              type="button"
              onClick={() => setDetailOrder(null)}
              aria-label="Đóng chi tiết đơn hàng"
            >
              ×
            </button>
            <span className="eyebrow">CHI TIẾT ĐƠN HÀNG</span>
            <h2 style={{ marginBottom: 12 }}>{detailOrder.orderCode}</h2>

            <div
              style={{
                background: '#f8fafc',
                border: '1px solid var(--sb-border)',
                borderRadius: 10,
                padding: '12px 14px',
                fontSize: 13.5,
                display: 'grid',
                gap: 8,
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="muted">Trạng thái:</span>
                <Badge
                  value={detailOrder.status}
                  label={detailOrder.status === 'PENDING' ? 'Chờ thanh toán' : undefined}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span className="muted">Sinh viên / Khách hàng:</span>
                <strong>{resolveOrderStudent(detailOrder).name}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span className="muted">Sản phẩm / Nội dung:</span>
                <span>{detailOrder.description || '—'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span className="muted">Số tiền:</span>
                <strong style={{ color: 'var(--sb-primary)', fontSize: 15 }}>
                  {formatMoney(String(detailOrder.totalAmount))}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span className="muted">Phương thức thanh toán:</span>
                <strong>{paymentMethodLabel(detailOrder.paymentMethod)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span className="muted">Thời gian tạo:</span>
                <span>{formatDateTime(detailOrder.createdAt)}</span>
              </div>
              {detailOrder.paidAt && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span className="muted">Thời gian thanh toán:</span>
                  <span>{formatDateTime(detailOrder.paidAt)}</span>
                </div>
              )}
            </div>

            {detailOrder.status === 'PENDING' && canCreateOrder && enabledMethods.length > 1 && (
              <div
                style={{
                  marginBottom: 14,
                  padding: '10px 12px',
                  border: '1px solid var(--sb-border)',
                  borderRadius: 10,
                  background: '#ffffff',
                }}
              >
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  Đổi phương thức thanh toán
                  <select
                    value={detailOrder.paymentMethod || 'SMART_CARD_WALLET'}
                    disabled={switchingMethod}
                    onChange={(e) =>
                      void handleSwitchPaymentMethod(e.target.value as OrderPaymentMethod)
                    }
                  >
                    {paymentSettings.smartCardWallet && (
                      <option value="SMART_CARD_WALLET">
                        Ví thẻ sinh viên
                      </option>
                    )}
                    {paymentSettings.vietqrSepay && (
                      <option value="VIETQR_SEPAY">
                        Chuyển khoản trực tiếp
                      </option>
                    )}
                    {paymentSettings.cash && (
                      <option value="CASH">
                        Tiền mặt
                      </option>
                    )}
                  </select>
                </label>
              </div>
            )}

            {detailOrder.status === 'PENDING' && (
              <div style={{ textAlign: 'center', marginBottom: 14 }}>
                {detailOrder.paymentMethod === 'CASH' ? (
                  <div
                    style={{
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      borderRadius: 12,
                      padding: '14px 16px',
                      display: 'grid',
                      gap: 12,
                    }}
                  >
                    <p style={{ margin: 0, fontSize: 13.5, color: '#92400e', lineHeight: 1.5 }}>
                      Đơn hàng thanh toán bằng <strong>tiền mặt</strong> tại quầy. Sau khi nhận đủ{' '}
                      <strong>{formatMoney(String(detailOrder.totalAmount))}</strong> từ khách hàng,
                      bấm nút bên dưới để xác nhận hoàn tất.
                    </p>
                    {canCreateOrder && (
                      <div>
                        <button
                          type="button"
                          className="primary-button"
                          disabled={confirmingCash}
                          onClick={() => void handleConfirmCashPaid()}
                          style={{ background: '#16a34a', borderColor: '#16a34a' }}
                        >
                          {confirmingCash ? 'Đang xác nhận…' : 'Đã thanh toán'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : detailOrder.paymentMethod === 'VIETQR_SEPAY' ? (
                  <>
                    <p className="muted" style={{ marginTop: 0, marginBottom: 10, fontSize: 13 }}>
                      Khách hàng mở ứng dụng ngân hàng bất kỳ để quét mã VietQR. Hệ thống tự động
                      xác nhận thanh toán qua SePay.
                    </p>
                    {detailOrder.vietqrUrl ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          padding: 10,
                          background: '#ffffff',
                          border: '1px solid var(--sb-border)',
                          borderRadius: 14,
                          marginBottom: 10,
                        }}
                      >
                        <img
                          src={detailOrder.vietqrUrl}
                          alt={`VietQR ${detailOrder.orderCode}`}
                          style={{ width: 250, maxWidth: '100%', height: 'auto', display: 'block' }}
                        />
                      </div>
                    ) : (
                      <p className="form-error">
                        Chưa cấu hình tài khoản ngân hàng VietQR (VIETQR_BANK_ID / VIETQR_ACCOUNT_NO).
                      </p>
                    )}
                    {detailOrder.vietqrTransferContent && (
                      <div
                        style={{
                          textAlign: 'left',
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          borderRadius: 10,
                          padding: '10px 12px',
                          fontSize: 13,
                          display: 'grid',
                          gap: 4,
                        }}
                      >
                        {detailOrder.vietqrBankId && detailOrder.vietqrAccountNo && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span className="muted">Tài khoản nhận:</span>
                            <strong className="mono">
                              {detailOrder.vietqrBankId} · {detailOrder.vietqrAccountNo}
                            </strong>
                          </div>
                        )}
                        {detailOrder.vietqrAccountName && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span className="muted">Chủ tài khoản:</span>
                            <strong>{detailOrder.vietqrAccountName}</strong>
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <span className="muted">Nội dung CK:</span>
                          <strong className="mono" style={{ color: '#047857' }}>
                            {detailOrder.vietqrTransferContent}
                          </strong>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <p className="muted" style={{ marginTop: 0, marginBottom: 10, fontSize: 13 }}>
                      Sinh viên mở ứng dụng Smart Student Card và bấm nút quét QR trên trang chủ để
                      thanh toán bằng ví thẻ.
                    </p>
                    {appQrDataUrl && (
                      <div
                        style={{
                          display: 'inline-flex',
                          padding: 12,
                          background: '#ffffff',
                          border: '1px solid var(--sb-border)',
                          borderRadius: 14,
                        }}
                      >
                        <img
                          src={appQrDataUrl}
                          alt={`QR ${detailOrder.orderCode}`}
                          style={{ width: 220, height: 220, display: 'block' }}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="form-actions" style={{ justifyContent: 'center', marginTop: 8 }}>
              <button
                type="button"
                className="primary-button"
                onClick={() => setDetailOrder(null)}
              >
                Đóng
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
