import type { ReactNode } from 'react';
import type { AdminDashboardData, AdminSection, AuditEvent, AuthUser } from '../types/admin';
import { hasPermission } from '../services/api';
import {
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
  mode = 'view',
  currentUser,
  onClose,
  onEdit,
  onSwitchToEdit,
  onCreateCard,
  onOpenCard,
  onUpdated,
}: {
  data: AdminDashboardData;
  section: AdminSection;
  id: string;
  mode?: 'view' | 'edit';
  currentUser: AuthUser | null;
  onClose: () => void;
  onEdit: (id: string) => void;
  onSwitchToEdit?: () => void;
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
    eyebrow = mode === 'edit' ? 'SỬA THẺ' : 'CHI TIẾT THẺ';
    title = card.cardNumber;
    content = (
      <CardDetail
        card={card}
        owner={owner}
        mode={mode}
        canCreate={hasPermission(currentUser, 'card_create')}
        canEdit={hasPermission(currentUser, 'card_edit')}
        canDelete={hasPermission(currentUser, 'card_delete')}
        onStartEdit={onSwitchToEdit}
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

    content = (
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
        <dt>Loại</dt>
        <dd>{getStatusLabel(tx.type)}</dd>
        <dt>Trạng thái</dt>
        <dd>
          <Badge value={tx.status} />
        </dd>
        <dt>Số dư ví hiện tại</dt>
        <dd>{txWallet ? formatMoney(txWallet.balance) : '—'}</dd>
        <dt>Mã giao dịch</dt>
        <dd className="mono">{tx.id}</dd>
      </dl>
    );
  } else if (section === 'security' && auditEvent) {
    eyebrow = 'CHI TIẾT NHẬT KÝ AUDIT';
    title = auditEvent.action;
    const actor = data.users.find((u) => u.id === auditEvent.actorUserId);
    const relatedCard = data.cards.find((c) => c.id === auditEvent.cardId);
    const severity = auditEvent.severity ?? getAuditSeverity(auditEvent.action);
    content = (
      <dl className="detail-grid">
        <dt>Thao tác</dt>
        <dd className="mono">{auditEvent.action}</dd>
        <dt>Kết quả</dt>
        <dd>
          <Badge value={auditEvent.result ?? 'SUCCESS'} />
        </dd>
        <dt>Mức độ</dt>
        <dd>
          <Badge value={severity} />
        </dd>
        <dt>Người thực hiện</dt>
        <dd>
          {actor
            ? `${actor.fullName} (${actor.role})`
            : auditEvent.actorRole
              ? `${auditEvent.actorUserId} (${auditEvent.actorRole})`
              : auditEvent.actorUserId}
        </dd>
        <dt>Sinh viên</dt>
        <dd>{owner ? `${owner.fullName} · ${owner.studentCode}` : auditEvent.studentId || '—'}</dd>
        <dt>Thẻ liên quan</dt>
        <dd>{relatedCard?.cardNumber ?? (auditEvent.cardId || '—')}</dd>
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
