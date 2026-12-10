import { useState } from 'react';
import type { Card, Student } from '../types/admin';
import {
  BackendApiError,
  DEFAULT_APPLET_AID,
  getCardPinStatusApi,
  notifyApiError,
  notifyApiSuccess,
  readCardOnChipApi,
  reissueCardApi,
  resetCardApi,
  retryProvisionCardApi,
  scanCardApi,
  syncCardPhotoApi,
  syncCardProfileApi,
  terminateCardSessionApi,
  updateCardStatusApi,
} from '../services/api';
import { formatDate } from '../utils/format';
import { Badge } from './Badge';

type LifecycleAction = 'SUSPEND' | 'REACTIVATE' | 'BLOCKED' | 'REVOKE' | 'REISSUE';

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
  SUSPEND: {
    title: 'Xác nhận tạm dừng thẻ',
    confirmLabel: 'Tạm dừng thẻ',
    reasons: [
      { value: 'LOST_CARD', label: 'LOST_CARD · Sinh viên báo mất thẻ' },
      { value: 'ADMIN_REQUEST', label: 'ADMIN_REQUEST · Tạm dừng theo yêu cầu quản trị' },
    ],
    successPrefix: 'Đã tạm dừng thẻ',
  },
  BLOCKED: {
    title: 'Xác nhận khóa thẻ (BLOCKED)',
    confirmLabel: 'Khóa thẻ',
    danger: true,
    reasons: [
      { value: 'SECURITY_RISK', label: 'SECURITY_RISK · Nghi ngờ rủi ro bảo mật' },
      { value: 'PIN_POLICY', label: 'PIN_POLICY · Khóa theo chính sách bảo mật PIN' },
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
    title: 'Xác nhận cấp lại thẻ mới (UC12)',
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
  canCreate = true,
  canEdit = true,
  canDelete = true,
  onCardUpdated,
}: {
  card: Card;
  owner?: Student;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onCardUpdated: (notice: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pendingAction, setPendingAction] = useState<LifecycleAction | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [simResult, setSimResult] = useState<string>('');
  const [onChipData, setOnChipData] = useState<{
    fullName: string;
    studentCode: string;
    dateOfBirth: string;
    faculty: string;
    major: string;
    className: string;
    photoBase64: string | null;
    photoBytes: number;
  } | null>(null);
  const [syncPin, setSyncPin] = useState('');

  function openConfirm(action: LifecycleAction) {
    setPendingAction(action);
    setReason(ACTION_CONFIG[action].reasons[0].value);
    setNote('');
    setError('');
  }

  async function submitLifecycleAction() {
    if (!pendingAction) return;
    setBusy(true);
    setError('');
    try {
      if (pendingAction === 'REISSUE') {
        const res = await reissueCardApi(card.id, reason);
        const msg = `Đã thu hồi thẻ cũ ${res.oldCardNumber} và cấp thẻ mới ${res.newCard.cardNumber ?? res.newCard.cardId} (PIN mặc định 123456).`;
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

  async function handleRetryProvision() {
    setBusy(true);
    setError('');
    try {
      await retryProvisionCardApi(card.id);
      const msg = `Đã hoàn tất cấp phát lại thẻ ${card.cardNumber}.`;
      notifyApiSuccess(msg);
      onCardUpdated(msg);
    } catch (err) {
      notifyApiError(err, 'Thử cấp lại thẻ thất bại.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Thử cấp lại thẻ thất bại.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleScanCard() {
    setBusy(true);
    setError('');
    try {
      const res = await scanCardApi(card.id);
      const text = `Quét thẻ OK · Session: ${res.sessionId} · PIN validated: ${res.cardStatus.pinValidated ? 'Có' : 'Chưa'} · PIN còn: ${res.cardStatus.attemptsRemaining} lần · Key: ${res.cardStatus.keyInitialized ? 'Có' : 'Chưa'} · Profile: ${res.cardStatus.profileInitialized ? 'Có' : 'Chưa'}`;
      setSimResult(text);
      notifyApiSuccess(`Đã quét thẻ ${card.cardNumber} thành công.`);
    } catch (err) {
      notifyApiError(err, 'Quét thẻ thất bại.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Quét thẻ thất bại.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePinStatus() {
    setBusy(true);
    setError('');
    try {
      const res = await getCardPinStatusApi(card.id);
      const text = `Trạng thái PIN · Đã khởi tạo: ${res.pinInitialized ? 'Có' : 'Chưa'} · Đã xác thực: ${res.pinValidated ? 'Có' : 'Chưa'} · Đã khóa PIN: ${res.pinBlocked ? 'Có' : 'Không'} · Còn lại: ${res.attemptsRemaining} lần`;
      setSimResult(text);
      notifyApiSuccess(`Đã kiểm tra trạng thái PIN của thẻ ${card.cardNumber}.`);
    } catch (err) {
      notifyApiError(err, 'Không kiểm tra được trạng thái PIN.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Không kiểm tra được trạng thái PIN.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleResetCard() {
    if (!window.confirm(`Xác nhận reset phiên làm việc thẻ ${card.cardNumber}?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await resetCardApi(card.id, 'RESET_CARD');
      setSimResult(`Đã reset thẻ · Mode: ${res.resetMode} · Trạng thái Simulator: ${res.simulatorStatus}`);
      notifyApiSuccess(`Đã reset phiên làm việc thẻ ${card.cardNumber}.`);
    } catch (err) {
      notifyApiError(err, 'Reset thẻ thất bại.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Reset thẻ thất bại.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleTerminateSession() {
    if (!window.confirm(`Xác nhận hủy session Simulator của thẻ ${card.cardNumber}?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await terminateCardSessionApi(card.id);
      setSimResult(`Đã hủy session ${res.sessionId} · Trạng thái Simulator: ${res.simulatorStatus}`);
      notifyApiSuccess(`Đã hủy session Simulator của thẻ ${card.cardNumber}.`);
    } catch (err) {
      notifyApiError(err, 'Hủy session thất bại.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Hủy session thất bại.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleReadOnChip() {
    setBusy(true);
    setError('');
    try {
      const res = await readCardOnChipApi(card.id);
      setOnChipData({
        fullName: res.profile.fullName,
        studentCode: res.profile.studentCode,
        dateOfBirth: res.profile.dateOfBirth ?? '',
        faculty: res.profile.faculty,
        major: res.profile.major,
        className: res.profile.className,
        photoBase64: res.photoBase64,
        photoBytes: res.photoBytes,
      });
      notifyApiSuccess(`Đã đọc hồ sơ & ảnh trực tiếp từ thẻ ${card.cardNumber} (không cần PIN).`);
    } catch (err) {
      notifyApiError(err, 'Không đọc được dữ liệu trên thẻ.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Không đọc được dữ liệu trên thẻ.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncProfileToCard() {
    if (!owner) return;
    if (!/^[0-9A-Za-z]{4,8}$/.test(syncPin.trim())) {
      setError('Vui lòng nhập PIN thẻ (4–8 ký tự) để đồng bộ hồ sơ xuống thẻ.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await syncCardProfileApi(card.id, syncPin.trim(), {
        fullName: owner.fullName,
        dateOfBirth: owner.dateOfBirth,
        email: owner.email,
        faculty: owner.faculty,
        major: owner.major,
        className: owner.className,
        academicYear: owner.academicYear,
      });
      if (owner.photoBase64) {
        await syncCardPhotoApi(card.id, syncPin.trim(), owner.photoBase64);
      }
      setSyncPin('');
      notifyApiSuccess(`Đã đồng bộ hồ sơ & ảnh từ DB xuống thẻ ${card.cardNumber}.`);
      onCardUpdated(`Đã đồng bộ hồ sơ xuống thẻ ${card.cardNumber}.`);
    } catch (err) {
      notifyApiError(err, 'Đồng bộ hồ sơ xuống thẻ thất bại.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Đồng bộ hồ sơ xuống thẻ thất bại.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleClearPhotoOnCard() {
    if (!/^[0-9A-Za-z]{4,8}$/.test(syncPin.trim())) {
      setError('Vui lòng nhập PIN thẻ (4–8 ký tự) để xóa ảnh trên thẻ.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await syncCardPhotoApi(card.id, syncPin.trim(), null);
      setSyncPin('');
      setOnChipData((prev) => (prev ? { ...prev, photoBase64: null, photoBytes: 0 } : null));
      notifyApiSuccess(`Đã xóa ảnh trên thẻ ${card.cardNumber} (CLEAR_PHOTO).`);
    } catch (err) {
      notifyApiError(err, 'Xóa ảnh trên thẻ thất bại.');
      setError(
        err instanceof BackendApiError
          ? `[${err.code}] ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Xóa ảnh trên thẻ thất bại.',
      );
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

      {error && (
        <p className="form-error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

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
            onClick={() => openConfirm('SUSPEND')}
          >
            Tạm dừng thẻ
          </button>
          <button
            className="refresh"
            type="button"
            disabled={busy}
            onClick={() => openConfirm('BLOCKED')}
          >
            Khóa cứng (BLOCKED)
          </button>
          <button
            className="danger-button"
            type="button"
            disabled={busy}
            onClick={() => openConfirm('REVOKE')}
          >
            Thu hồi vĩnh viễn
          </button>
          {canCreate && (
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={() => openConfirm('REISSUE')}
            >
              Cấp lại thẻ (UC12)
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
            className="danger-button"
            type="button"
            disabled={busy}
            onClick={() => openConfirm('REVOKE')}
          >
            Thu hồi vĩnh viễn
          </button>
          {canCreate && (
            <button
              className="refresh"
              type="button"
              disabled={busy}
              onClick={() => openConfirm('REISSUE')}
            >
              Cấp lại thẻ (UC12)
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
            Cấp lại thẻ mới cho sinh viên (UC12)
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

      {card.status !== 'REVOKED' && card.status !== 'PENDING' && (
        <div style={{ marginTop: 20 }}>
          <h3>Điều khiển &amp; kiểm tra thẻ (Simulator)</h3>
          <div className="detail-actions" style={{ flexWrap: 'wrap', marginTop: 10 }}>
            {canEdit && (
              <button
                type="button"
                className="refresh"
                disabled={busy}
                onClick={() => void handleScanCard()}
              >
                Quét thẻ
              </button>
            )}
            <button
              type="button"
              className="refresh"
              disabled={busy}
              onClick={() => void handleReadOnChip()}
            >
              Đọc dữ liệu trên thẻ (UC05)
            </button>
            <button
              type="button"
              className="refresh"
              disabled={busy}
              onClick={() => void handlePinStatus()}
            >
              Trạng thái PIN
            </button>
            {canEdit && (
              <button
                type="button"
                className="refresh"
                disabled={busy}
                onClick={() => void handleResetCard()}
              >
                Reset thẻ
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                className="refresh"
                disabled={busy}
                onClick={() => void handleTerminateSession()}
              >
                Hủy session
              </button>
            )}
          </div>
          {simResult && (
            <div className="notice" role="status" style={{ marginTop: 10 }}>
              {simResult}
            </div>
          )}
          {onChipData && (
            <div className="notice" role="status" style={{ marginTop: 10 }}>
              <strong>Dữ liệu đọc trực tiếp từ thẻ (APDU):</strong>
              <div style={{ display: 'flex', gap: 12, marginTop: 8, alignItems: 'center' }}>
                {onChipData.photoBase64 && (
                  <img
                    src={`data:image/jpeg;base64,${onChipData.photoBase64}`}
                    alt="Ảnh trên thẻ"
                    style={{ width: 54, height: 72, objectFit: 'cover', borderRadius: 6 }}
                  />
                )}
                <div>
                  <div>
                    {onChipData.fullName || '—'} ({onChipData.studentCode})
                    {onChipData.dateOfBirth ? ` · NS: ${onChipData.dateOfBirth}` : ''}
                  </div>
                  <div>
                    {onChipData.faculty || '—'} · {onChipData.major || '—'} · {onChipData.className || '—'}
                  </div>
                  <small>Ảnh trên thẻ: {onChipData.photoBytes} bytes</small>
                </div>
              </div>
            </div>
          )}
          {canEdit && card.status === 'ACTIVE' && owner && (
            <div className="student-form" style={{ marginTop: 14 }}>
              <label>
                Đồng bộ hồ sơ/ảnh xuống thẻ (UC08) — nhập PIN thẻ
                <input
                  type="password"
                  minLength={4}
                  maxLength={8}
                  value={syncPin}
                  onChange={(e) => setSyncPin(e.target.value)}
                  placeholder="Nhập PIN thẻ (4–8 ký tự)…"
                />
              </label>
              <div className="detail-actions" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={() => void handleSyncProfileToCard()}
                >
                  Đồng bộ hồ sơ &amp; ảnh xuống thẻ
                </button>
                <button
                  type="button"
                  className="refresh"
                  disabled={busy}
                  onClick={() => void handleClearPhotoOnCard()}
                >
                  Xóa ảnh trên thẻ
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
