import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, PaymentMethodSettings } from '../types/admin';
import {
  getPaymentMethodSettingsApi,
  hasPermission,
  notifyApiError,
  notifyApiSuccess,
  updatePaymentMethodSettingsApi,
} from '../services/api';

export function SettingsPage({ currentUser }: { currentUser: AuthUser | null }) {
  const canEdit = hasPermission(currentUser, 'setting_edit');
  const [settings, setSettings] = useState<PaymentMethodSettings>({
    smartCardWallet: true,
    vietqrSepay: true,
    cash: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getPaymentMethodSettingsApi(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setSettings(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) notifyApiError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    if (!settings.smartCardWallet && !settings.vietqrSepay && !settings.cash) {
      notifyApiError(new Error('Phải bật ít nhất một phương thức thanh toán.'));
      return;
    }
    setSaving(true);
    try {
      const updated = await updatePaymentMethodSettingsApi(settings);
      setSettings(updated);
      notifyApiSuccess('Đã lưu cấu hình phương thức thanh toán.');
    } catch (err) {
      notifyApiError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel" style={{ padding: '24px 26px', maxWidth: 720 }}>
      <span className="eyebrow">CẤU HÌNH HỆ THỐNG</span>
      <h2 style={{ margin: '6px 0 6px' }}>Phương thức thanh toán đơn hàng</h2>
      <p className="muted" style={{ marginTop: 0, marginBottom: 20, fontSize: 13.5 }}>
        Bật hoặc tắt các phương thức thanh toán được phép sử dụng khi nhân viên tạo mới hoặc đổi
        phương thức thanh toán trên đơn hàng.
      </p>

      {loading ? (
        <div className="load-state" role="status">
          Đang tải cấu hình…
        </div>
      ) : (
        <form onSubmit={handleSave} style={{ display: 'grid', gap: 14 }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
              padding: '14px 16px',
              borderRadius: 12,
              border: '1px solid var(--sb-border)',
              background: settings.smartCardWallet ? '#f0f7ff' : '#f8fafc',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={settings.smartCardWallet}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, smartCardWallet: e.target.checked }))
              }
              style={{ marginTop: 3, width: 18, height: 18 }}
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--sb-text-dark)' }}>
                Ví thẻ sinh viên
              </div>
              <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                Sinh viên mở ứng dụng Smart Student Card quét mã QR đơn hàng và nhập mã PIN để chip
                ký số ECDSA P-256 thanh toán bằng số dư ví.
              </div>
            </div>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
              padding: '14px 16px',
              borderRadius: 12,
              border: '1px solid var(--sb-border)',
              background: settings.vietqrSepay ? '#ecfdf5' : '#f8fafc',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={settings.vietqrSepay}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, vietqrSepay: e.target.checked }))
              }
              style={{ marginTop: 3, width: 18, height: 18 }}
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--sb-text-dark)' }}>
                Thanh toán trực tiếp VietQR + SePay (Không qua ví)
              </div>
              <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                Tạo mã QR chuyển khoản ngân hàng trực tiếp cho đơn hàng (phù hợp cho cả khách vãng
                lai chưa có thẻ). Hệ thống tự động gạch nợ ngay khi SePay báo tiền vào.
              </div>
            </div>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
              padding: '14px 16px',
              borderRadius: 12,
              border: '1px solid var(--sb-border)',
              background: settings.cash ? '#fffbeb' : '#f8fafc',
              cursor: canEdit ? 'pointer' : 'default',
            }}
          >
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={settings.cash}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, cash: e.target.checked }))
              }
              style={{ marginTop: 3, width: 18, height: 18 }}
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--sb-text-dark)' }}>
                Tiền mặt (Thu trực tiếp tại quầy)
              </div>
              <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                Nhân viên thu tiền mặt trực tiếp từ khách hàng và bấm nút xác nhận Đã thanh toán
                trong chi tiết đơn hàng.
              </div>
            </div>
          </label>

          {canEdit && (
            <div className="form-actions" style={{ justifyContent: 'flex-start', marginTop: 6 }}>
              <button type="submit" className="primary-button" disabled={saving}>
                {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
