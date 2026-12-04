import { useState } from 'react';
import type { Card, Student } from '../types/admin';
import {
  BackendApiError,
  DEFAULT_APPLET_AID,
  updateCardStatusApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { Badge } from './Badge';

type CardLifecycleAction = 'SUSPEND' | 'REACTIVATE' | 'REVOKE';

const REASON_OPTIONS: Record<CardLifecycleAction, { value: string; label: string }[]> = {
  SUSPEND: [
    { value: 'LOST_CARD', label: 'LOST_CARD · Sinh viên báo mất thẻ' },
    { value: 'SUSPICIOUS_ACTIVITY', label: 'SUSPICIOUS_ACTIVITY · Hoạt động bất thường' },
    { value: 'ADMIN_REQUEST', label: 'ADMIN_REQUEST · Tạm khóa theo yêu cầu quản trị' },
  ],
  REACTIVATE: [
    { value: 'VERIFIED_OWNER', label: 'VERIFIED_OWNER · Đã xác minh chủ thẻ' },
    { value: 'ADMIN_REQUEST', label: 'ADMIN_REQUEST · Mở khóa theo yêu cầu quản trị' },
  ],
  REVOKE: [
    { value: 'REPLACED', label: 'REPLACED · Thu hồi để cấp thẻ thay thế' },
    { value: 'COMPROMISED', label: 'COMPROMISED · Nghi ngờ lộ thông tin thẻ' },
    { value: 'GRADUATED', label: 'GRADUATED · Sinh viên đã tốt nghiệp / thôi học' },
  ],
};

export function CardDetail({
  card,
  owner,
  onCardUpdated,
}: {
  card: Card;
  owner?: Student;
  onCardUpdated: (notice: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pendingAction, setPendingAction] = useState<CardLifecycleAction | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  function openLifecycleConfirm(action: CardLifecycleAction) {
    setPendingAction(action);
    setReason(REASON_OPTIONS[action][0].value);
    setNote('');
    setError('');
  }

  async function submitLifecycleAction() {
    if (!pendingAction) return;
    setBusy(true);
    setError('');
    try {
      await updateCardStatusApi(card.id, pendingAction);
      const actionLabel =
        pendingAction === 'SUSPEND'
          ? 'tạm dừng'
          : pendingAction === 'REACTIVATE'
            ? 'mở khóa'
            : 'thu hồi';
      onCardUpdated(`Đã ${actionLabel} thẻ ${card.cardNumber} (lý do: ${reason}).`);
    } catch (err) {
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

      <div className="detail-actions">
        {card.status === 'ACTIVE' && (
          <button
            className="refresh"
            type="button"
            disabled={busy}
            onClick={() => openLifecycleConfirm('SUSPEND')}
          >
            Tạm dừng thẻ
          </button>
        )}
        {card.status === 'BLOCKED' && (
          <button
            className="refresh"
            type="button"
            disabled={busy}
            onClick={() => openLifecycleConfirm('REACTIVATE')}
          >
            Mở khóa thẻ
          </button>
        )}
        {card.status !== 'REVOKED' && (
          <button
            className="danger-button"
            type="button"
            disabled={busy}
            onClick={() => openLifecycleConfirm('REVOKE')}
          >
            Thu hồi thẻ
          </button>
        )}
      </div>

      {pendingAction && (
        <div
          className="lifecycle-confirm"
          role="region"
          aria-label="Xác nhận thay đổi vòng đời thẻ"
        >
          <strong>
            {pendingAction === 'SUSPEND'
              ? `Xác nhận tạm dừng thẻ ${card.cardNumber}`
              : pendingAction === 'REACTIVATE'
                ? `Xác nhận mở khóa thẻ ${card.cardNumber}`
                : `Cảnh báo: Thu hồi vĩnh viễn thẻ ${card.cardNumber}`}
          </strong>
          <p className="form-note" style={{ marginTop: 6 }}>
            {pendingAction === 'REVOKE'
              ? 'Thao tác thu hồi không thể hoàn tác theo quy trình thông thường; thẻ sẽ bị vô hiệu hóa vĩnh viễn.'
              : `Đối tượng bị ảnh hưởng: ${card.cardNumber}${owner ? ` (${owner.studentCode})` : ''}.`}
          </p>
          <div className="student-form" style={{ marginTop: 10 }}>
            <label>
              Lý do
              <select value={reason} onChange={(event) => setReason(event.target.value)}>
                {REASON_OPTIONS[pendingAction].map((opt) => (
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
              onClick={() => setPendingAction(null)}
            >
              Hủy
            </button>
            <button
              type="button"
              className={pendingAction === 'REVOKE' ? 'danger-button' : 'primary-button'}
              disabled={busy}
              onClick={submitLifecycleAction}
            >
              {busy ? 'Đang xử lý…' : 'Xác nhận'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
