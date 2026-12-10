import { useEffect, useState, type FormEvent } from 'react';
import type { Student, Transaction, Wallet } from '../types/admin';
import {
  BackendApiError,
  createVnpayDepositApi,
  getVnpayDepositStatusApi,
  notifyApiError,
  notifyApiSuccess,
  topUpWalletApi,
} from '../services/api';
import { formatDate, formatMoney, getStatusLabel } from '../utils/format';
import { Badge } from './Badge';

export function WalletDetail({
  wallet,
  owner,
  walletTxs,
  canTopUp = true,
  onTopUpDone,
}: {
  wallet: Wallet;
  owner?: Student;
  walletTxs: Transaction[];
  canTopUp?: boolean;
  onTopUpDone: (notice: string) => void;
}) {
  const [amountInput, setAmountInput] = useState('50000');
  const [pinInput, setPinInput] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `topup-${Date.now()}`,
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pendingVnpTxnRef, setPendingVnpTxnRef] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingVnpTxnRef) return;
    const timer = window.setInterval(() => {
      getVnpayDepositStatusApi(pendingVnpTxnRef)
        .then((res) => {
          if (res.status === 'SUCCESS') {
            setPendingVnpTxnRef(null);
            const msg = `Nạp VNPay thành công ${formatMoney(String(res.amount))} (mã ${res.txnRef}).`;
            notifyApiSuccess(msg);
            onTopUpDone(msg);
          } else if (res.status === 'FAILED' || res.status === 'EXPIRED') {
            setPendingVnpTxnRef(null);
            notifyApiError(new Error(`Giao dịch VNPay ${res.txnRef}: ${res.status}`));
          }
        })
        .catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [pendingVnpTxnRef, onTopUpDone]);

  async function handleVnpayTopUp() {
    if (busy) return;
    const amount = Number(amountInput);
    if (!Number.isInteger(amount) || amount < 10000) {
      setErr('Số tiền nạp qua VNPay tối thiểu là 10.000 VNĐ.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await createVnpayDepositApi(wallet.studentId, Math.floor(amount));
      setPendingVnpTxnRef(res.txnRef);
      notifyApiSuccess(`Đã tạo lệnh nạp VNPay ${res.txnRef}. Đang mở cổng thanh toán...`);
      window.open(res.paymentUrl, '_blank', 'noopener,noreferrer');
    } catch (e) {
      notifyApiError(e, 'Không tạo được liên kết thanh toán VNPay.');
      setErr(
        e instanceof BackendApiError
          ? `[${e.code}] ${e.message}`
          : e instanceof Error
            ? e.message
            : 'Không tạo được liên kết thanh toán VNPay.',
      );
    } finally {
      setBusy(false);
    }
  }

  function regenerateKey() {
    setIdempotencyKey(
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `topup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    );
  }

  async function handleTopUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const amount = Number(amountInput);
    if (!Number.isInteger(amount) || amount <= 0) {
      setErr('Số tiền nạp phải là số nguyên dương (VNĐ).');
      return;
    }
    const pin = pinInput.trim();
    if (!/^[0-9A-Za-z]{4,8}$/.test(pin)) {
      setErr('Mã PIN thẻ sinh viên phải gồm 4–8 ký tự (chữ hoặc số).');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await topUpWalletApi(wallet.studentId, Math.floor(amount), pin, idempotencyKey);
      const msg = res.idempotentReplay
        ? `Yêu cầu đã được xử lý trước đó (${res.txCode}). Số dư: ${formatMoney(String(res.balanceAfter))}.`
        : `Đã nạp ${formatMoney(String(res.amount))} vào ví ${res.studentId}. Số dư mới: ${formatMoney(String(res.balanceAfter))}.`;
      setPinInput('');
      regenerateKey();
      notifyApiSuccess(msg);
      onTopUpDone(msg);
    } catch (e) {
      notifyApiError(e, 'Nạp tiền thất bại.');
      setErr(
        e instanceof BackendApiError
          ? `[${e.code}] ${e.message}`
          : e instanceof Error
            ? e.message
            : 'Nạp tiền thất bại.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <dl className="detail-grid">
        <dt>Sinh viên</dt>
        <dd>
          {owner?.fullName} · {owner?.studentCode ?? wallet.studentId}
        </dd>
        <dt>Tiền tệ</dt>
        <dd>{wallet.currency}</dd>
        <dt>Số dư hiện tại</dt>
        <dd>{formatMoney(wallet.balance)}</dd>
        <dt>Trạng thái</dt>
        <dd>
          <Badge value={wallet.status} />
        </dd>
        <dt>Mã ví</dt>
        <dd className="mono">{wallet.id}</dd>
      </dl>

      {canTopUp && (
        <form onSubmit={handleTopUp} className="student-form" style={{ marginTop: 14 }}>
          <label>
            Nạp tiền vào ví (VND)
            <input
              type="number"
              min={1000}
              step={1000}
              required
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                regenerateKey();
              }}
            />
          </label>
          <label>
            Mã PIN thẻ sinh viên (bắt buộc xác thực thẻ trước khi ghi sổ)
            <input
              type="password"
              required
              minLength={4}
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Nhập PIN thẻ (4–8 ký tự)…"
            />
          </label>
          {err && (
            <p className="form-error" role="alert">
              {err}
            </p>
          )}
          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? 'Đang xác thực PIN & nạp…' : 'Xác thực PIN & Nạp ví'}
            </button>
            <button
              type="button"
              className="refresh"
              disabled={busy}
              onClick={() => void handleVnpayTopUp()}
            >
              Nạp qua VNPay
            </button>
          </div>
          {pendingVnpTxnRef && (
            <div className="notice" role="status" style={{ marginTop: 10 }}>
              Đang chờ IPN từ VNPay xác nhận giao dịch <code className="mono">{pendingVnpTxnRef}</code>…
            </div>
          )}
        </form>
      )}

      <h3 style={{ marginTop: 18 }}>Giao dịch gần đây ({walletTxs.length})</h3>
      {walletTxs.length === 0 ? (
        <p className="muted">Chưa có giao dịch trên ví này.</p>
      ) : (
        walletTxs.slice(0, 8).map((item) => (
          <div className="detail-row" key={item.id}>
            <span>
              {getStatusLabel(item.type)} · {item.description}
              <br />
              <small>{formatDate(item.createdAt)}</small>
            </span>
            <span>
              {item.direction === 'CREDIT' ? '+' : '−'}
              {formatMoney(item.amount)}
            </span>
          </div>
        ))
      )}
    </>
  );
}
