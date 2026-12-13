import { useState } from 'react';
import type { Card, Student } from '../types/admin';
import {
  DEFAULT_APPLET_AID,
  notifyApiError,
  notifyApiSuccess,
  reissueCardApi,
  resetCardPinApi,
  retryProvisionCardApi,
  updateCardStatusApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { Badge } from './Badge';

type LifecycleAction = 'REACTIVATE' | 'BLOCKED' | 'RESET_PIN' | 'REVOKE' | 'REISSUE';

const ACTION_CONFIG: Record<
  LifecycleAction,
  {
    title: string;
    confirmLabel: string;
    danger?: boolean;
    reasons: { value: string; label: string }[];
    successPrefix: string;
  }
> = {
  BLOCKED: {
    title: 'Xác nhận khóa thẻ',
    confirmLabel: 'Khóa thẻ',
    danger: true,
    reasons: [
      { value: 'LOST_CARD', label: 'LOST_CARD · Sinh viên báo mất / thất lạc thẻ' },
      { value: 'SECURITY_RISK', label: 'SECURITY_RISK · Nghi ngờ rủi ro bảo mật' },
      { value: 'ADMIN_REQUEST', label: 'ADMIN_REQUEST · Khóa theo yêu cầu quản trị' },
    ],
    successPrefix: 'Đã khóa thẻ',
  },
  REACTIVATE: {
    title: 'Xác nhận mở khóa thẻ',
    confirmLabel: 'Mở khóa thẻ',
    reasons: [
      { value: 'VERIFIED_OWNER', label: 'VERIFIED_OWNER · Đã xác minh chủ thẻ' },
      { value: 'ADMIN_REQUEST', label: 'ADMIN_REQUEST · Mở khóa theo yêu cầu quản trị' },
    ],
    successPrefix: 'Đã mở khóa thẻ',
  },
  RESET_PIN: {
    title: 'Xác nhận đặt lại mã PIN mặc định (123456)',
    confirmLabel: 'Đặt lại PIN về 123456',
    danger: true,
    reasons: [
      { value: 'FORGOT_PIN', label: 'FORGOT_PIN · Sinh viên quên mã PIN' },
      { value: 'PIN_BLOCKED', label: 'PIN_BLOCKED · Thẻ bị khóa PIN sau 3 lần sai' },
      { value: 'ADMIN_REQUEST', label: 'ADMIN_REQUEST · Đặt lại PIN theo yêu cầu quản trị' },
    ],
    successPrefix: 'Đã đặt lại mã PIN mặc định (123456) cho thẻ',
  },
  REVOKE: {
    title: 'Xác nhận thu hồi vĩnh viễn thẻ',
    confirmLabel: 'Thu hồi vĩnh viễn',
    danger: true,
    reasons: [
      { value: 'CARD_DAMAGED', label: 'CARD_DAMAGED · Thẻ hỏng, cấp đổi thẻ mới' },
      { value: 'GRADUATED', label: 'GRADUATED · Sinh viên tốt nghiệp / thôi học' },
      { value: 'COMPROMISED', label: 'COMPROMISED · Thẻ bị lộ thông tin bảo mật' },
    ],
    successPrefix: 'Đã thu hồi vĩnh viễn thẻ',
  },
  REISSUE: {
    title: 'Xác nhận cấp lại thẻ mới',
    confirmLabel: 'Thu hồi thẻ cũ & Cấp thẻ mới',
    danger: true,
    reasons: [
      { value: 'LOST_CARD', label: 'LOST_CARD · Sinh viên làm mất thẻ' },
      { value: 'CARD_DAMAGED', label: 'CARD_DAMAGED · Thẻ bị hỏng' },
      { value: 'PIN_BLOCKED', label: 'PIN_BLOCKED · Thẻ bị khóa PIN, cần cấp đổi' },
    ],
    successPrefix: 'Đã cấp lại thẻ mới thay thế thẻ',
  },
};

export function CardDetail({
  card,
  owner,
  mode = 'view',
  canCreate = true,
  canEdit = true,
  onStartEdit,
  onCardUpdated,
}: {
  card: Card;
  owner?: Student;
  mode?: 'view' | 'edit';
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onStartEdit?: () => void;
  onCardUpdated: (notice: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<LifecycleAction | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  function openConfirm(action: LifecycleAction) {
    setPendingAction(action);
    setReason(ACTION_CONFIG[action].reasons[0].value);
    setNote('');
  }

  async function submitLifecycleAction() {
    if (!pendingAction) return;
    setBusy(true);
    try {
      if (pendingAction === 'REISSUE') {
        const res = await reissueCardApi(card.id, reason);
        const msg = `Đã thu hồi thẻ cũ ${res.oldCardNumber} và cấp thẻ mới ${res.newCard.cardNumber ?? res.newCard.cardId} (PIN mặc định 123456).`;
        notifyApiSuccess(msg);
        setPendingAction(null);
        onCardUpdated(msg);
        return;
      }
      if (pendingAction === 'RESET_PIN') {
        const res = await resetCardPinApi(card.id, reason);
        const msg = `Đã đặt lại mã PIN thẻ ${res.cardNumber} về mặc định ${res.defaultPin} (bắt buộc đổi PIN lần đầu).`;
        notifyApiSuccess(msg);
        setPendingAction(null);
        onCardUpdated(msg);
        return;
      }
      await updateCardStatusApi(card.id, pendingAction);
      const cfg = ACTION_CONFIG[pendingAction];
      const msg = `${cfg.successPrefix} ${card.cardNumber} (lý do: ${reason}).`;
      notifyApiSuccess(msg);
      setPendingAction(null);
      onCardUpdated(msg);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleRetryProvision() {
    setBusy(true);
    try {
      await retryProvisionCardApi(card.id);
      const msg = `Đã hoàn tất cấp phát lại thẻ ${card.cardNumber}.`;
      notifyApiSuccess(msg);
      onCardUpdated(msg);
    } catch (err) {
      notifyApiError(err);
    } finally {
      setBusy(false);
    }
  }

  const activeConfig = pendingAction ? ACTION_CONFIG[pendingAction] : null;
  const isLocked = card.status === 'SUSPENDED' || card.status === 'BLOCKED';

  return (
    <>
      <dl className="detail-grid">
        <dt>Sinh viên</dt>
        <dd>{owner ? `${owner.fullName} · ${owner.studentCode}` : (card.studentId ?? '—')}</dd>
        <dt>Loại thẻ</dt>
        <dd>{card.cardType}</dd>
        <dt>Applet AID</dt>
        <dd className="mono">{card.appletAid ?? DEFAULT_APPLET_AID}</dd>
        <dt>Trạng thái</dt>
        <dd>
          <Badge value={card.status} />
        </dd>
        <dt>Trạng thái PIN</dt>
        <dd>
          {card.pinBlocked
            ? 'Đã khóa PIN'
            : `Hoạt động (còn ${card.pinAttemptsRemaining ?? 3} lần thử)`}
        </dd>
        <dt>Đổi PIN lần đầu</dt>
        <dd>{card.mustChangePin ? 'Bắt buộc đổi PIN mặc định' : 'Đã đổi PIN'}</dd>
        <dt>Đồng bộ hồ sơ thẻ</dt>
        <dd>{card.profileSyncStatus === 'OUT_OF_SYNC' ? 'Lệch đồng bộ (OUT_OF_SYNC)' : 'Đã đồng bộ'}</dd>
        <dt>Counter giao dịch</dt>
        <dd className="mono">{card.lastCounter ?? 0}</dd>
        <dt>Simulator</dt>
        <dd className="mono">{card.simulatorStatus ?? '—'}</dd>
        <dt>Phát hành</dt>
        <dd>{formatDate(card.issuedAt)}</dd>
        <dt>Kích hoạt</dt>
        <dd>{card.activatedAt ? formatDate(card.activatedAt) : 'Chưa kích hoạt'}</dd>
        <dt>Thẻ hiện tại</dt>
        <dd>{card.isCurrent ? 'Có' : 'Không'}</dd>
      </dl>

      {mode === 'view' ? (
        (canEdit || canCreate) && onStartEdit && (
          <div className="detail-actions">
            <button className="primary-button" type="button" onClick={onStartEdit}>
              Sửa thẻ
            </button>
          </div>
        )
      ) : (
        <>
          {card.status === 'PENDING' && canCreate && (
            <div className="detail-actions">
              <button
                className="primary-button"
                type="button"
                disabled={busy}
                onClick={() => void handleRetryProvision()}
              >
                {busy ? 'Đang cấp phát lại…' : 'Thử cấp lại (Retry Provision)'}
              </button>
            </div>
          )}

          {canEdit && card.status === 'ACTIVE' && (
            <div className="detail-actions" style={{ flexWrap: 'wrap' }}>
              <button
                className="refresh"
                type="button"
                disabled={busy}
                onClick={() => openConfirm('BLOCKED')}
              >
                Khóa thẻ
              </button>
              <button
                className="refresh"
                type="button"
                disabled={busy}
                onClick={() => openConfirm('RESET_PIN')}
              >
                Đặt lại PIN
              </button>
              <button
                className="danger-button"
                type="button"
                disabled={busy}
                onClick={() => openConfirm('REVOKE')}
              >
                Thu hồi
              </button>
              {canCreate && (
                <button
                  className="primary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => openConfirm('REISSUE')}
                >
                  Cấp lại thẻ
                </button>
              )}
            </div>
          )}

          {canEdit && isLocked && (
            <div className="detail-actions" style={{ flexWrap: 'wrap' }}>
              <button
                className="primary-button"
                type="button"
                disabled={busy}
                onClick={() => openConfirm('REACTIVATE')}
              >
                Mở khóa thẻ
              </button>
              <button
                className="refresh"
                type="button"
                disabled={busy}
                onClick={() => openConfirm('RESET_PIN')}
              >
                Đặt lại PIN
              </button>
              <button
                className="danger-button"
                type="button"
                disabled={busy}
                onClick={() => openConfirm('REVOKE')}
              >
                Thu hồi
              </button>
              {canCreate && (
                <button
                  className="refresh"
                  type="button"
                  disabled={busy}
                  onClick={() => openConfirm('REISSUE')}
                >
                  Cấp lại thẻ
                </button>
              )}
            </div>
          )}

          {canCreate && card.status === 'REVOKED' && (
            <div className="detail-actions">
              <button
                className="primary-button"
                type="button"
                disabled={busy}
                onClick={() => openConfirm('REISSUE')}
              >
                Cấp lại thẻ mới cho sinh viên
              </button>
            </div>
          )}

          {activeConfig && (
            <div
              className="lifecycle-confirm"
              role="region"
              aria-label={activeConfig.title}
            >
              <strong>
                {activeConfig.title}: {card.cardNumber}
              </strong>
              <p className="form-note" style={{ marginTop: 6 }}>
                Đối tượng bị ảnh hưởng: {card.cardNumber}
                {owner ? ` (${owner.studentCode})` : ''}.
                {pendingAction === 'REVOKE'
                  ? ' Thao tác thu hồi vĩnh viễn không thể khôi phục lại.'
                  : ''}
              </p>
              <div className="student-form" style={{ marginTop: 10 }}>
                <label>
                  Lý do
                  <select value={reason} onChange={(event) => setReason(event.target.value)}>
                    {activeConfig.reasons.map((opt) => (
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
                  className={activeConfig.danger ? 'danger-button' : 'primary-button'}
                  disabled={busy}
                  onClick={() => void submitLifecycleAction()}
                >
                  {busy ? 'Đang xử lý…' : activeConfig.confirmLabel}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
