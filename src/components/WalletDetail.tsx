import { useState, type FormEvent } from 'react';
import type { Student, Transaction, Wallet } from '../types/admin';
import { BackendApiError, notifyApiError, notifyApiSuccess, topUpWalletApi } from '../services/api';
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
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function handleTopUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setErr('Số tiền nạp phải là số nguyên dương.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await topUpWalletApi(wallet.studentId, Math.floor(amount));
      const msg = `Đã nạp ${formatMoney(String(res.amount))} vào ví ${res.studentId}. Số dư mới: ${formatMoney(String(res.balanceAfter))}.`;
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
              onChange={(e) => setAmountInput(e.target.value)}
            />
          </label>
          {err && (
            <p className="form-error" role="alert">
              {err}
            </p>
          )}
          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? 'Đang nạp…' : 'Nạp ví qua Backend'}
            </button>
          </div>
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
