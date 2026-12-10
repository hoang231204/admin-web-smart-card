import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, Card, OrderItemRecord, ServerPageMeta, Student } from '../types/admin';
import {
  BackendApiError,
  confirmAdminPaymentApi,
  createOrderApi,
  getAdminPaymentStatusApi,
  hasPermission,
  initiateAdminPaymentApi,
  listOrdersApi,
  notifyApiError,
  notifyApiSuccess,
} from '../services/api';
import { formatDateTime, formatMoney } from '../utils/format';
import { Badge } from '../components/Badge';
import { DataTable } from '../components/DataTable';
import { Pager } from '../components/Pager';

export function OrdersPage({
  students,
  cards,
  studentsById,
  currentUser,
  onPaymentCompleted,
}: {
  students: Student[];
  cards: Card[];
  studentsById: Map<string, Student>;
  currentUser: AuthUser | null;
  onPaymentCompleted?: () => void;
}) {
  const canCreateOrder = hasPermission(currentUser, 'order_create');
  const canCreatePayment = hasPermission(currentUser, 'payment_create');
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

  // Create order modal
  const [formOpen, setFormOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [amount, setAmount] = useState('35000');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // UC10 Operator card payment modal
  const [payOrder, setPayOrder] = useState<OrderItemRecord | null>(null);
  const [payCardId, setPayCardId] = useState('');
  const [payChallenge, setPayChallenge] = useState<{
    paymentId: string;
    challengeHex: string;
    expiresAtUnix: number;
  } | null>(null);
  const [payPin, setPayPin] = useState('');
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const [payReceipt, setPayReceipt] = useState<{
    txCode: string;
    orderCode: string;
    amount: number;
    balanceAfter: number;
    cardCounter: number;
    verifyStatus: string;
  } | null>(null);

  const activeCards = cards.filter((c) => c.status === 'ACTIVE');

  function openPayModal(order: OrderItemRecord) {
    setPayOrder(order);
    const matchedCard = order.studentId
      ? activeCards.find((c) => c.studentId === order.studentId)
      : activeCards[0];
    setPayCardId(matchedCard?.id ?? activeCards[0]?.id ?? '');
    setPayChallenge(null);
    setPayPin('');
    setPayIdempotencyKey(
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pay-${Date.now()}`,
    );
    setPayError('');
    setPayReceipt(null);
  }

  async function handleInitiateCardPayment() {
    if (!payOrder || !payCardId) {
      setPayError('Vui lòng chọn thẻ sinh viên ACTIVE để khởi tạo challenge.');
      return;
    }
    setPayBusy(true);
    setPayError('');
    try {
      const ch = await initiateAdminPaymentApi({ orderId: payOrder.id, cardId: payCardId });
      setPayChallenge({
        paymentId: ch.paymentId,
        challengeHex: ch.challengeHex,
        expiresAtUnix: ch.expiresAtUnix,
      });
      notifyApiSuccess(`Đã tạo challenge ${ch.paymentId.slice(0, 8)}… — mời sinh viên nhập PIN ký thẻ.`);
    } catch (err) {
      notifyApiError(err, 'Không khởi tạo được challenge thanh toán.');
      setPayError(err instanceof Error ? err.message : 'Khởi tạo thanh toán thất bại.');
    } finally {
      setPayPin('');
      setPayBusy(false);
    }
  }

  async function handleConfirmCardPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!payChallenge || payBusy) return;
    if (!/^[0-9A-Za-z]{4,8}$/.test(payPin.trim())) {
      setPayError('Mã PIN thẻ phải gồm 4–8 ký tự.');
      return;
    }
    setPayBusy(true);
    setPayError('');
    try {
      const res = await confirmAdminPaymentApi({
        paymentId: payChallenge.paymentId,
        pin: payPin.trim(),
        idempotencyKey: payIdempotencyKey,
      });
      setPayReceipt({
        txCode: res.txCode,
        orderCode: res.orderCode,
        amount: res.amount,
        balanceAfter: res.balanceAfter,
        cardCounter: res.cardCounter,
        verifyStatus: res.verifyStatus,
      });
      notifyApiSuccess(
        `Thanh toán thành công đơn ${res.orderCode} (${formatMoney(String(res.amount))}, counter #${res.cardCounter}).`,
      );
      setReloadKey((k) => k + 1);
      onPaymentCompleted?.();
    } catch (err) {
      notifyApiError(err, 'Xác nhận thanh toán thất bại.');
      setPayError(err instanceof Error ? err.message : 'Xác nhận thanh toán thất bại.');
    } finally {
      setPayPin('');
      setPayBusy(false);
    }
  }

  async function handleCheckPaymentStatus() {
    if (!payChallenge) return;
    setPayBusy(true);
    try {
      const st = await getAdminPaymentStatusApi(payChallenge.paymentId);
      if (st.status === 'COMPLETED' && st.transaction) {
        setPayReceipt({
          txCode: st.transaction.txCode,
          orderCode: st.orderCode,
          amount: st.amount,
          balanceAfter: st.transaction.balanceAfter,
          cardCounter: st.transaction.cardCounter ?? 0,
          verifyStatus: st.transaction.verifyStatus,
        });
        notifyApiSuccess(`Giao dịch ${st.orderCode} đã hoàn tất (${st.transaction.verifyStatus}).`);
        setReloadKey((k) => k + 1);
        onPaymentCompleted?.();
      } else {
        notifyApiSuccess(`Trạng thái hiện tại của giao dịch: ${st.status}.`);
      }
    } catch (err) {
      notifyApiError(err, 'Không tra cứu được trạng thái giao dịch.');
    } finally {
      setPayPin('');
      setPayBusy(false);
    }
  }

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

  async function handleCreateOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const parsedAmount = Number(amount);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      setFormError('Số tiền phải là số nguyên dương.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const created = await createOrderApi({
        studentId: studentId || null,
        amount: parsedAmount,
        description: description.trim() || undefined,
      });
      setFormOpen(false);
      setStudentId('');
      setAmount('35000');
      setDescription('');
      notifyApiSuccess(
        `Đã tạo đơn hàng ${created.orderCode} (${formatMoney(String(created.totalAmount))}).`,
      );
      setPage(1);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err, 'Không thể tạo đơn hàng.');
      setFormError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Không thể tạo đơn hàng.',
      );
    } finally {
      setSaving(false);
    }
  }

  const rows = orders.map((order) => {
    const owner = order.studentId ? studentsById.get(order.studentId) : undefined;
    return [
      <span key="code" className="mono">
        {order.orderCode}
      </span>,
      owner ? `${owner.fullName} (${owner.studentCode})` : order.studentId ?? 'Khách vãng lai',
      order.description || '—',
      formatMoney(String(order.totalAmount)),
      <Badge key="st" value={order.status} />,
      formatDateTime(order.createdAt),
      canCreatePayment && order.status === 'PENDING' ? (
        <button
          key="pay"
          type="button"
          className="act-btn act-detail"
          onClick={() => openPayModal(order)}
        >
          Thanh toán thẻ
        </button>
      ) : (
        <span key="pay-none" className="muted">
          —
        </span>
      ),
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
                onClick={() => {
                  setFormError('');
                  setFormOpen(true);
                }}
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
              placeholder="Mã đơn, mô tả…"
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
              'Sinh viên',
              'Nội dung',
              'Số tiền',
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
              <label>
                Sinh viên (tùy chọn)
                <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                  <option value="">-- Không gắn sinh viên trước --</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.studentCode}>
                      {s.studentCode} · {s.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Số tiền (VND)
                <input
                  type="number"
                  required
                  min={1000}
                  step={1000}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label>
                Nội dung / Mô tả
                <input
                  maxLength={255}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="vd: Cơm trưa căn tin"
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
                  {saving ? 'Đang tạo…' : 'Tạo đơn hàng'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {payOrder && (
        <div className="detail-backdrop" onClick={() => !payBusy && setPayOrder(null)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Thanh toán đơn hàng bằng thẻ thông minh"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-detail"
              type="button"
              disabled={payBusy}
              onClick={() => setPayOrder(null)}
              aria-label="Đóng thanh toán"
            >
              ×
            </button>
            <span className="eyebrow">UC10 · THANH TOÁN THẺ THÔNG MINH</span>
            <h2>Đơn {payOrder.orderCode}</h2>
            <p className="form-note">
              Số tiền: <strong>{formatMoney(String(payOrder.totalAmount))}</strong>
              {payOrder.description ? ` · ${payOrder.description}` : ''}
            </p>

            {payReceipt ? (
              <div className="notice" role="status" style={{ marginTop: 14 }}>
                <strong>Thanh toán thành công!</strong>
                <dl className="detail-grid" style={{ marginTop: 10 }}>
                  <dt>Mã giao dịch</dt>
                  <dd className="mono">{payReceipt.txCode}</dd>
                  <dt>Số tiền</dt>
                  <dd>{formatMoney(String(payReceipt.amount))}</dd>
                  <dt>Số dư sau GD</dt>
                  <dd>{formatMoney(String(payReceipt.balanceAfter))}</dd>
                  <dt>Counter thẻ</dt>
                  <dd className="mono">#{payReceipt.cardCounter}</dd>
                  <dt>Xác minh ECDSA</dt>
                  <dd>
                    <Badge value={payReceipt.verifyStatus} />
                  </dd>
                </dl>
                <div className="form-actions" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => setPayOrder(null)}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            ) : !payChallenge ? (
              <div className="student-form" style={{ marginTop: 14 }}>
                <label>
                  Chọn thẻ sinh viên (ACTIVE)
                  <select
                    value={payCardId}
                    onChange={(e) => setPayCardId(e.target.value)}
                    disabled={payBusy}
                  >
                    <option value="">-- Chọn thẻ ACTIVE --</option>
                    {activeCards.map((c) => {
                      const st = c.studentId ? studentsById.get(c.studentId) : undefined;
                      return (
                        <option key={c.id} value={c.id}>
                          {c.cardNumber} · {st ? `${st.studentCode} - ${st.fullName}` : c.studentId}
                        </option>
                      );
                    })}
                  </select>
                </label>
                {payError && (
                  <p className="form-error" role="alert">
                    {payError}
                  </p>
                )}
                <div className="form-actions">
                  <button
                    type="button"
                    className="refresh"
                    disabled={payBusy}
                    onClick={() => setPayOrder(null)}
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={payBusy || !payCardId}
                    onClick={() => void handleInitiateCardPayment()}
                  >
                    {payBusy ? 'Đang tạo challenge…' : 'Khởi tạo Challenge (116B)'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmCardPayment} className="student-form" style={{ marginTop: 14 }}>
                <div className="notice" role="status">
                  <div>
                    <strong>Payment ID:</strong> <code className="mono">{payChallenge.paymentId}</code>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <strong>Challenge (32B):</strong>{' '}
                    <code className="mono">{payChallenge.challengeHex.slice(0, 24)}…</code>
                  </div>
                </div>
                <label>
                  Mã PIN thẻ sinh viên (4–8 ký tự)
                  <input
                    type="password"
                    required
                    minLength={4}
                    maxLength={8}
                    value={payPin}
                    onChange={(e) => setPayPin(e.target.value)}
                    placeholder="Nhập PIN để ký ECDSA P-256…"
                    disabled={payBusy}
                  />
                </label>
                {payError && (
                  <p className="form-error" role="alert">
                    {payError}
                  </p>
                )}
                <div className="form-actions">
                  <button
                    type="button"
                    className="refresh"
                    disabled={payBusy}
                    onClick={() => void handleCheckPaymentStatus()}
                  >
                    Kiểm tra trạng thái
                  </button>
                  <button type="submit" className="primary-button" disabled={payBusy}>
                    {payBusy ? 'Đang ký thẻ & xác minh…' : 'Xác nhận & Ký thanh toán'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </>
  );
}
