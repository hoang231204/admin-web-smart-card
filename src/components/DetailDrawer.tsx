import type { ReactNode } from 'react';
import type { AdminDashboardData, AdminSection, AuditEvent, AuthUser } from '../types/admin';
import { hasPermission } from '../services/api';
import {
  formatDate,
  formatDateTime,
  formatMoney,
  getAuditSeverity,
  getRecommendedAction,
  getStatusLabel,
} from '../utils/format';
import { Badge } from './Badge';
import { CardDetail } from './CardDetail';
import { StudentDetail } from './StudentDetail';
import { WalletDetail } from './WalletDetail';

export function DetailDrawer({
  data,
  section,
  id,
  currentUser,
  onClose,
  onEdit,
  onCreateCard,
  onOpenCard,
  onUpdated,
}: {
  data: AdminDashboardData;
  section: AdminSection;
  id: string;
  currentUser: AuthUser | null;
  onClose: () => void;
  onEdit: (id: string) => void;
  onCreateCard: (id: string) => void;
  onOpenCard: (cardId: string) => void;
  onUpdated: (notice: string) => void;
}) {
  const student = data.students.find((item) => item.id === id);
  const card = data.cards.find((item) => item.id === id);
  const tx = data.transactions.find((item) => item.id === id);
  const wallet = data.wallets.find((item) => item.id === id);
  const auditEvent: AuditEvent | undefined = data.auditEvents.find((item) => item.id === id);

  const ownerId = card
    ? card.studentId
    : (tx?.studentId ?? wallet?.studentId ?? auditEvent?.studentId ?? null);
  const owner = ownerId ? data.students.find((item) => item.id === ownerId) : undefined;

  let eyebrow = 'CHI TIẾT';
  let title = 'Chi tiết';
  let content: ReactNode = null;

  if (section === 'students' && student) {
    eyebrow = 'CHI TIẾT SINH VIÊN';
    title = student.fullName;
    content = (
      <StudentDetail
        student={student}
        data={data}
        canEdit={hasPermission(currentUser, 'student_edit')}
        canCreateCard={hasPermission(currentUser, 'card_create')}
        onEdit={onEdit}
        onCreateCard={onCreateCard}
        onOpenCard={onOpenCard}
      />
    );
  } else if (section === 'cards' && card) {
    eyebrow = 'CHI TIẾT THẺ';
    title = card.cardNumber;
    content = (
      <CardDetail
        card={card}
        owner={owner}
        canCreate={hasPermission(currentUser, 'card_create')}
        canEdit={hasPermission(currentUser, 'card_edit')}
        canDelete={hasPermission(currentUser, 'card_delete')}
        onCardUpdated={onUpdated}
      />
    );
  } else if (section === 'wallets' && wallet) {
    eyebrow = 'CHI TIẾT VÍ SINH VIÊN';
    title = `Ví ${owner?.studentCode ?? wallet.studentId}`;
    const walletTxs = data.transactions.filter((item) => item.walletId === wallet.id);
    content = (
      <WalletDetail
        wallet={wallet}
        owner={owner}
        walletTxs={walletTxs}
        canTopUp={hasPermission(currentUser, 'wallet_topup')}
        onTopUpDone={onUpdated}
      />
    );
  } else if (section === 'transactions' && tx) {
    eyebrow = 'CHI TIẾT GIAO DỊCH';
    title = `${getStatusLabel(tx.type)} · ${formatMoney(tx.amount)}`;
    const txWallet = data.wallets.find((item) => item.id === tx.walletId);
    const txCard = tx.cardId ? data.cards.find((item) => item.id === tx.cardId) : undefined;
    const relatedAudits = tx.cardId
      ? data.auditEvents.filter((event) => event.cardId === tx.cardId).slice(0, 4)
      : [];

    content = (
      <>
        <dl className="detail-grid">
          <dt>Sinh viên</dt>
          <dd>
            {owner?.fullName} · {owner?.studentCode}
          </dd>
          <dt>Thẻ liên quan</dt>
          <dd>{txCard?.cardNumber ?? 'Không qua thẻ'}</dd>
          <dt>Nội dung</dt>
          <dd>{tx.description}</dd>
          <dt>Thời gian</dt>
          <dd>{formatDateTime(tx.createdAt)}</dd>
          <dt>Loại / Hướng</dt>
          <dd>
            {getStatusLabel(tx.type)} · {tx.direction === 'CREDIT' ? 'Ghi có' : 'Ghi nợ'}
          </dd>
          <dt>Trạng thái</dt>
          <dd>
            <Badge value={tx.status} />
          </dd>
          <dt>Số dư ví hiện tại</dt>
          <dd>{txWallet ? formatMoney(txWallet.balance) : '—'}</dd>
          <dt>Mã giao dịch</dt>
          <dd className="mono">{tx.id}</dd>
        </dl>

        {relatedAudits.length > 0 && (
          <>
            <h3>Sự kiện liên quan</h3>
            {relatedAudits.map((event) => (
              <div className="detail-row" key={event.id}>
                <span>
                  <strong className="mono">{event.action}</strong> · {event.description}
                </span>
                <small>{formatDate(event.createdAt)}</small>
              </div>
            ))}
          </>
        )}
      </>
    );
  } else if (section === 'security' && auditEvent) {
    eyebrow = 'CHI TIẾT SỰ KIỆN BẢO MẬT & KIỂM TOÁN';
    title = auditEvent.action;
    const actor = data.users.find((u) => u.id === auditEvent.actorUserId);
    const relatedCard = data.cards.find((c) => c.id === auditEvent.cardId);
    const severity = getAuditSeverity(auditEvent.action);
    content = (
      <dl className="detail-grid">
        <dt>Loại sự kiện</dt>
        <dd className="mono">{auditEvent.action}</dd>
        <dt>Mức độ</dt>
        <dd>
          <Badge value={severity} />
        </dd>
        <dt>Người thực hiện</dt>
        <dd>{actor ? `${actor.fullName} (${actor.role})` : auditEvent.actorUserId}</dd>
        <dt>Sinh viên</dt>
        <dd>{owner ? `${owner.fullName} · ${owner.studentCode}` : auditEvent.studentId}</dd>
        <dt>Thẻ liên quan</dt>
        <dd>{relatedCard?.cardNumber ?? auditEvent.cardId}</dd>
        <dt>Thời gian</dt>
        <dd>{formatDateTime(auditEvent.createdAt)}</dd>
        <dt>Mô tả</dt>
        <dd>{auditEvent.description}</dd>
        <dt>Khuyến nghị</dt>
        <dd>{getRecommendedAction(auditEvent.action)}</dd>
      </dl>
    );
  }

  return (
    <div className="detail-backdrop" onClick={onClose}>
      <aside
        className="detail-panel"
        onClick={(event) => event.stopPropagation()}
        aria-label={title}
      >
        <button className="close-detail" type="button" onClick={onClose} aria-label="Đóng chi tiết">
          ×
        </button>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {content}
      </aside>
    </div>
  );
}
