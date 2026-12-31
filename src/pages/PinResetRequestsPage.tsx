import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AuthUser, PinResetRequestItem } from '../types/admin';
import {
  approvePinResetRequestApi,
  hasPermission,
  listPinResetRequestsApi,
  notifyApiError,
  notifyApiSuccess,
  rejectPinResetRequestApi,
} from '../services/api';
import { formatDateTime } from '../utils/format';
import { Badge } from '../components/Badge';
import { DataTable } from '../components/DataTable';

function generateRandom6DigitPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function PinResetRequestsPage({
  currentUser,
  onPendingCountChange,
}: {
  currentUser: AuthUser | null;
  onPendingCountChange?: (count: number) => void;
}) {
  const canEditCard = hasPermission(currentUser, 'card_edit');
  const [items, setItems] = useState<PinResetRequestItem[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  // Approve modal
  const [approvingItem, setApprovingItem] = useState<PinResetRequestItem | null>(null);
  const [tempPin, setTempPin] = useState('123456');
  const [approveNote, setApproveNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Reject modal
  const [rejectingItem, setRejectingItem] = useState<PinResetRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    listPinResetRequestsApi({ status: statusFilter }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setItems(res.items);
        setPendingCount(res.pendingCount);
        onPendingCountChange?.(res.pendingCount);
      })
      .catch((err) => {
        if (!controller.signal.aborted) notifyApiError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [statusFilter, reloadKey, onPendingCountChange]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.studentId.toLowerCase().includes(q) ||
        it.studentName.toLowerCase().includes(q) ||
        it.studentEmail.toLowerCase().includes(q) ||
        it.cardNumber.toLowerCase().includes(q) ||
        it.reason.toLowerCase().includes(q),
    );
  }, [items, search]);

  async function handleApproveSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!approvingItem || busy) return;
    if (!/^\d{6}$/.test(tempPin.trim())) {
      notifyApiError(new Error('Mã PIN tạm thời phải gồm đúng 6 chữ số.'));
      return;
    }
    setBusy(true);
    try {
      const res = await approvePinResetRequestApi(approvingItem.id, {
        newPin: tempPin.trim(),
        adminNote: approveNote.trim() || undefined,
      });
      const emailHint = res.emailSent
        ? ` Đã gửi email thông báo tới ${res.studentEmail}.`
        : res.emailReason === 'SMTP_NOT_CONFIGURED'
          ? ' (Chưa cấu hình SMTP trong .env nên chưa gửi email.)'
          : ' (Không gửi được email thông báo.)';
      notifyApiSuccess(
        `Đã duyệt và cấp lại mã PIN tạm (${res.tempPin}) cho ${approvingItem.studentId}.${emailHint}`,
      );
      setApprovingItem(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleRejectSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!rejectingItem || busy) return;
    if (rejectReason.trim().length < 3) {
      notifyApiError(new Error('Vui lòng nhập rõ lý do từ chối (tối thiểu 3 ký tự).'));
      return;
    }
    setBusy(true);
    try {
      const res = await rejectPinResetRequestApi(rejectingItem.id, {
        adminNote: rejectReason.trim(),
      });
      const emailHint = res.emailSent
        ? ` Đã gửi email lý do từ chối tới ${res.studentEmail}.`
        : res.emailReason === 'SMTP_NOT_CONFIGURED'
          ? ' (Chưa cấu hình SMTP trong .env nên chưa gửi email.)'
          : '';
      notifyApiSuccess(`Đã từ chối yêu cầu của ${rejectingItem.studentId}.${emailHint}`);
      setRejectingItem(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setBusy(false);
    }
  }

  const rows = filtered.map((item, idx) => [
    <span key="stt" className="muted mono">
      {idx + 1}
    </span>,
    <span key="sid" className="mono">
      {item.studentId}
    </span>,
    <div key="sv">
      <div style={{ fontWeight: 600 }}>{item.studentName}</div>
      <div className="muted" style={{ fontSize: 12 }}>
        {item.studentEmail || 'Chưa có email'}
      </div>
    </div>,
    <span key="card" className="mono">
      {item.cardNumber}
    </span>,
    <div key="reason" style={{ maxWidth: 220, whiteSpace: 'normal', fontSize: 13 }}>
      {item.reason}
    </div>,
    <Badge
      key="st"
      value={
        item.status === 'APPROVED'
          ? 'ACTIVE'
          : item.status === 'REJECTED'
            ? 'REVOKED'
            : 'PENDING'
      }
      label={
        item.status === 'APPROVED'
          ? 'Đã duyệt'
          : item.status === 'REJECTED'
            ? 'Đã từ chối'
            : 'Chờ duyệt'
      }
    />,
    <div key="note" style={{ maxWidth: 200, whiteSpace: 'normal', fontSize: 12.5 }}>
      {item.adminNote || <span className="muted">—</span>}
    </div>,
    formatDateTime(item.createdAt),
    item.status === 'PENDING' && canEditCard ? (
      <div key="act" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="act-btn act-create"
          onClick={() => {
            setTempPin('123456');
            setApproveNote('');
            setApprovingItem(item);
          }}
        >
          Duyệt cấp lại
        </button>
        <button
          type="button"
          className="act-btn act-delete"
          onClick={() => {
            setRejectReason('');
            setRejectingItem(item);
          }}
        >
          Từ chối
        </button>
      </div>
    ) : (
      <span key="act" className="muted">
        —
      </span>
    ),
  ]);

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2>Yêu cầu cấp lại mã PIN</h2>
          </div>
          <div className="panel-head-actions">
            <span className="quiet-pill">{pendingCount} chờ duyệt</span>
            <button
              type="button"
              className="refresh"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Làm mới
            </button>
          </div>
        </div>

        <div className="table-controls">
          <label className="search-label">
            Tìm kiếm
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mã SV, họ tên, số thẻ, lý do…"
            />
          </label>
          <label className="filter-label">
            Trạng thái
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED')
              }
            >
              <option value="ALL">Tất cả</option>
              <option value="PENDING">Chờ duyệt</option>
              <option value="APPROVED">Đã duyệt</option>
              <option value="REJECTED">Đã từ chối</option>
            </select>
          </label>
        </div>

        {loading ? (
          <div className="load-state" role="status">
            Đang tải danh sách yêu cầu cấp lại mã PIN…
          </div>
        ) : (
          <DataTable
            headings={[
              'STT',
              'Mã SV',
              'Sinh viên',
              'Số thẻ',
              'Lý do quên PIN',
              'Trạng thái',
              'Ghi chú xử lý',
              'Thời gian gửi',
              'Thao tác',
            ]}
            rows={rows}
            empty="Chưa có yêu cầu cấp lại mã PIN nào."
          />
        )}
      </section>

      {approvingItem && (
        <div className="detail-backdrop" onClick={() => !busy && setApprovingItem(null)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Duyệt cấp lại mã PIN"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-detail"
              type="button"
              disabled={busy}
              onClick={() => setApprovingItem(null)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">DUYỆT YÊU CẦU CẤP LẠI PIN</span>
            <h2>Đặt lại mã PIN cho {approvingItem.studentId}</h2>
            <p className="muted" style={{ marginTop: 0, marginBottom: 14, fontSize: 13.5 }}>
              Sinh viên: <strong>{approvingItem.studentName}</strong> · Thẻ:{' '}
              <strong className="mono">{approvingItem.cardNumber}</strong>
              <br />
              Email nhận thông báo: <strong>{approvingItem.studentEmail || 'Chưa cập nhật'}</strong>
            </p>
            <form onSubmit={handleApproveSubmit} className="student-form">
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                <label style={{ flex: 1 }}>
                  Mã PIN tạm thời (6 chữ số)
                  <input
                    type="text"
                    required
                    maxLength={6}
                    pattern="\d{6}"
                    value={tempPin}
                    onChange={(e) => setTempPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                  />
                </label>
                <button
                  type="button"
                  className="refresh"
                  style={{ height: 40 }}
                  onClick={() => setTempPin(generateRandom6DigitPin())}
                >
                  Sinh ngẫu nhiên
                </button>
              </div>
              <label>
                Ghi chú gửi kèm email (tùy chọn)
                <input
                  maxLength={255}
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="vd: Đã xác minh trực tiếp tại phòng đào tạo"
                />
              </label>
              <div className="form-actions">
                <button
                  type="button"
                  className="refresh"
                  disabled={busy}
                  onClick={() => setApprovingItem(null)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={busy}>
                  {busy ? 'Đang xử lý…' : 'Duyệt & Gửi email'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {rejectingItem && (
        <div className="detail-backdrop" onClick={() => !busy && setRejectingItem(null)}>
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Từ chối yêu cầu cấp lại PIN"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-detail"
              type="button"
              disabled={busy}
              onClick={() => setRejectingItem(null)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">TỪ CHỐI YÊU CẦU CẤP LẠI PIN</span>
            <h2>Từ chối yêu cầu của {rejectingItem.studentId}</h2>
            <p className="muted" style={{ marginTop: 0, marginBottom: 14, fontSize: 13.5 }}>
              Lý do từ chối sẽ được gửi trực tiếp qua email{' '}
              <strong>{rejectingItem.studentEmail || '(chưa có email)'}</strong> cho sinh viên.
            </p>
            <form onSubmit={handleRejectSubmit} className="student-form">
              <label>
                Lý do từ chối (bắt buộc)
                <textarea
                  required
                  rows={3}
                  maxLength={255}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="vd: Vui lòng mang theo CCCD/Thẻ SV lên phòng quản trị để xác minh danh tính trực tiếp."
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--sb-border)',
                    fontFamily: 'inherit',
                    fontSize: 14,
                  }}
                />
              </label>
              <div className="form-actions">
                <button
                  type="button"
                  className="refresh"
                  disabled={busy}
                  onClick={() => setRejectingItem(null)}
                >
                  Hủy
                </button>
                <button type="submit" className="danger-button" disabled={busy}>
                  {busy ? 'Đang xử lý…' : 'Từ chối & Gửi email'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
