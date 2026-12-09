import { useState } from 'react';
import type { Card, Student } from '../types/admin';
import {
  BackendApiError,
  DEFAULT_APPLET_AID,
  notifyApiError,
  notifyApiSuccess,
  updateCardStatusApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { Badge } from './Badge';

const REACTIVATE_REASONS = [
  { value: 'VERIFIED_OWNER', label: 'VERIFIED_OWNER · Đã xác minh chủ thẻ' },
  { value: 'ADMIN_REQUEST', label: 'ADMIN_REQUEST · Mở khóa theo yêu cầu quản trị' },
];

export function CardDetail({
  card,
  owner,
  canEdit = true,
  onCardUpdated,
}: {
  card: Card;
  owner?: Student;
  canEdit?: boolean;
  onCardUpdated: (notice: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmReactivate, setConfirmReactivate] = useState(false);
  const [reason, setReason] = useState(REACTIVATE_REASONS[0].value);
  const [note, setNote] = useState('');

  function openReactivateConfirm() {
    setConfirmReactivate(true);
    setReason(REACTIVATE_REASONS[0].value);
    setNote('');
    setError('');
  }

  async function submitReactivate() {
    setBusy(true);
    setError('');
    try {
      await updateCardStatusApi(card.id, 'REACTIVATE');
      const msg = `Đã mở khóa thẻ ${card.cardNumber} (lý do: ${reason}).`;
      notifyApiSuccess(msg);
      onCardUpdated(msg);
    } catch (err) {
      notifyApiError(err, 'Không thể cập nhật trạng thái thẻ.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Không thể cập nhật trạng thái thẻ.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <dl className="detail-grid">
        <dt>Sinh viên</dt>
        <dd>{owner ? `${owner.fullName} · ${owner.studentCode}` : (card.studentId ?? '—')}</dd>
        <dt>Card ID (UUID)</dt>
        <dd className="mono">{card.id}</dd>
        <dt>Loại thẻ</dt>
        <dd>{card.cardType}</dd>
        <dt>Applet AID</dt>
        <dd className="mono">{card.appletAid ?? DEFAULT_APPLET_AID}</dd>
        <dt>Trạng thái</dt>
        <dd>
          <Badge value={card.status} />
        </dd>
        <dt>Phát hành</dt>
        <dd>{formatDate(card.issuedAt)}</dd>
        <dt>Kích hoạt</dt>
        <dd>{card.activatedAt ? formatDate(card.activatedAt) : 'Chưa kích hoạt'}</dd>
        <dt>Thẻ hiện tại</dt>
        <dd>{card.isCurrent ? 'Có' : 'Không'}</dd>
      </dl>

      {error && (
        <p className="form-error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      {canEdit && card.status === 'BLOCKED' && (
        <div className="detail-actions">
          <button
            className="refresh"
            type="button"
            disabled={busy}
            onClick={openReactivateConfirm}
          >
            Mở khóa thẻ
          </button>
        </div>
      )}

      {confirmReactivate && (
        <div
          className="lifecycle-confirm"
          role="region"
          aria-label="Xác nhận mở khóa thẻ"
        >
          <strong>Xác nhận mở khóa thẻ {card.cardNumber}</strong>
          <p className="form-note" style={{ marginTop: 6 }}>
            Đối tượng bị ảnh hưởng: {card.cardNumber}
            {owner ? ` (${owner.studentCode})` : ''}.
          </p>
          <div className="student-form" style={{ marginTop: 10 }}>
            <label>
              Lý do
              <select value={reason} onChange={(event) => setReason(event.target.value)}>
                {REACTIVATE_REASONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ghi chú (tùy chọn)
              <input
                maxLength={120}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Nhập ghi chú vận hành…"
              />
            </label>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="refresh"
              disabled={busy}
              onClick={() => setConfirmReactivate(false)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={submitReactivate}
            >
              {busy ? 'Đang xử lý…' : 'Xác nhận'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
