import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, OrderItemRecord, ServerPageMeta, Student } from '../types/admin';
import {
  BackendApiError,
  createOrderApi,
  hasPermission,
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
  studentsById,
  currentUser,
}: {
  students: Student[];
  studentsById: Map<string, Student>;
  currentUser: AuthUser | null;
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

  // Create order modal
  const [formOpen, setFormOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [amount, setAmount] = useState('35000');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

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
      notifyApiError(err);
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
      <span key="scode" className="mono">
        {owner?.studentCode ?? order.studentId ?? '—'}
      </span>,
      owner ? owner.fullName : 'Khách vãng lai',
      order.description || '—',
      formatMoney(String(order.totalAmount)),
      <Badge
        key="st"
        value={order.status}
        label={order.status === 'PENDING' ? 'Chờ thanh toán' : undefined}
      />,
      formatDateTime(order.createdAt),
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
              'Mã sinh viên',
              'Sinh viên',
              'Nội dung',
              'Số tiền',
              'Trạng thái',
              'Thời gian',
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
    </>
  );
}
