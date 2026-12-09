import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { AdminDashboardData, AdminSection, AuthUser } from './types/admin';
import {
  BackendApiError,
  clearAuthSession,
  deleteCardApi,
  deleteStudentApi,
  deleteTransactionApi,
  deleteWalletApi,
  getAuthToken,
  getAuthUser,
  loadAdminDashboardData,
  notifyApiError,
  notifyApiSuccess,
  updateCardStatusApi,
  updateStudentStatusApi,
  updateWalletStatusApi,
} from './services/api';
import {
  formatDate,
  formatMoney,
  getAuditCategory,
  getAuditSeverity,
  getStatusLabel,
} from './utils/format';
import { queryRows } from './utils/query';
import { pushToast } from './utils/toast';
import { Badge } from './components/Badge';
import { BulkActionBar, type BulkAction } from './components/BulkActionBar';
import { CardForm } from './components/CardForm';
import { ConfirmModal, type ConfirmDialogState } from './components/ConfirmModal';
import { DataTable } from './components/DataTable';
import { DetailDrawer } from './components/DetailDrawer';
import { ToastContainer } from './components/ToastContainer';
import {
  CardIcon,
  ChevronLeftIcon,
  DashboardIcon,
  SearchIcon,
  ShieldIcon,
  StudentsIcon,
  TransactionsIcon,
  UserSolidIcon,
  WalletIcon,
} from './components/Icons';
import { Pager } from './components/Pager';
import { RowActions } from './components/RowActions';
import { StudentForm } from './components/StudentForm';
import { AccountsPage } from './pages/AccountsPage';
import { LoginPage } from './pages/LoginPage';
import { OrdersPage } from './pages/OrdersPage';
import { OverviewPage } from './pages/OverviewPage';
import { RolesPage } from './pages/RolesPage';

interface NavItem {
  id: AdminSection;
  label: string;
  group: 'main' | 'manage' | 'system';
  icon: (props: { className?: string }) => ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Dashboard', group: 'main', icon: (p) => <DashboardIcon {...p} /> },
  { id: 'students', label: 'Sinh viên', group: 'manage', icon: (p) => <StudentsIcon {...p} /> },
  { id: 'cards', label: 'Thẻ sinh viên', group: 'manage', icon: (p) => <CardIcon {...p} /> },
  { id: 'wallets', label: 'Ví sinh viên', group: 'manage', icon: (p) => <WalletIcon {...p} /> },
  { id: 'orders', label: 'Đơn hàng', group: 'manage', icon: (p) => <TransactionsIcon {...p} /> },
  {
    id: 'transactions',
    label: 'Giao dịch',
    group: 'manage',
    icon: (p) => <TransactionsIcon {...p} />,
  },
  { id: 'security', label: 'Logs', group: 'system', icon: (p) => <ShieldIcon {...p} /> },
  { id: 'accounts', label: 'Tài khoản', group: 'system', icon: (p) => <UserSolidIcon {...p} /> },
  { id: 'roles', label: 'Phân quyền', group: 'system', icon: (p) => <ShieldIcon {...p} /> },
];

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    const token = getAuthToken();
    const saved = getAuthUser();
    return token && saved ? saved : null;
  });
  const [section, setSection] = useState<AdminSection>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [topSearch, setTopSearch] = useState('');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(Boolean(authUser));
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [sort, setSort] = useState('default');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState('');
  const [formStudent, setFormStudent] = useState<string | null>(null);
  const [showCardForm, setShowCardForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction>('');
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    if (!authUser) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadAdminDashboardData(controller.signal)
      .then(setData)
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof BackendApiError && reason.status === 401) {
          setAuthUser(null);
          return;
        }
        setError(reason instanceof Error ? reason.message : 'Không tải được dữ liệu từ Backend.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [authUser, refresh]);

  const changeSection = (next: AdminSection) => {
    setSection(next);
    setQuery('');
    setFilter('ALL');
    setDepartmentFilter('ALL');
    setSort('default');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setDetail('');
    setSelectedIds(new Set());
    setBulkAction('');
  };

  function handleTopSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const keyword = topSearch.trim();
    if (!keyword) return;
    if (section === 'overview' || section === 'accounts' || section === 'roles' || section === 'orders') {
      setSection('students');
    }
    setQuery(keyword);
    setPage(1);
    setSelectedIds(new Set());
  }

  function handleLogout() {
    clearAuthSession();
    setAuthUser(null);
    setData(null);
    setDetail('');
    setSelectedIds(new Set());
    pushToast({ type: 'success', status: 200, message: 'Đã đăng xuất khỏi hệ thống.' });
  }

  function toggleRowSelection(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllSelection(ids: string[]) {
    setSelectedIds((prev) => {
      const allSelected = ids.length > 0 && ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  async function lockItemById(id: string, currentStatus?: string) {
    if (section === 'students') {
      const nextStatus = currentStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
      await updateStudentStatusApi(id, nextStatus);
      return nextStatus === 'SUSPENDED' ? 'Đã khóa sinh viên' : 'Đã mở khóa sinh viên';
    }
    if (section === 'cards') {
      const action = currentStatus === 'BLOCKED' ? 'REACTIVATE' : 'SUSPEND';
      await updateCardStatusApi(id, action);
      return action === 'SUSPEND' ? 'Đã khóa thẻ' : 'Đã mở khóa thẻ';
    }
    if (section === 'wallets') {
      const nextStatus = currentStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
      await updateWalletStatusApi(id, nextStatus);
      return nextStatus === 'SUSPENDED' ? 'Đã khóa ví' : 'Đã mở khóa ví';
    }
    throw new BackendApiError(400, 'UNSUPPORTED', 'Mục này không hỗ trợ thao tác khóa.');
  }

  async function deleteItemById(id: string) {
    if (section === 'students') {
      await deleteStudentApi(id);
      return;
    }
    if (section === 'cards') {
      await deleteCardApi(id);
      return;
    }
    if (section === 'wallets') {
      await deleteWalletApi(id);
      return;
    }
    if (section === 'transactions') {
      await deleteTransactionApi(id);
    }
  }

  function handleRowLock(id: string, labelText: string, currentStatus?: string) {
    if (actionBusy) return;
    const isLocked = currentStatus === 'SUSPENDED' || currentStatus === 'BLOCKED';
    setConfirmDialog({
      eyebrow: isLocked ? 'MỞ KHÓA MỤC' : 'KHÓA MỤC',
      title: isLocked ? 'Xác nhận mở khóa' : 'Xác nhận khóa',
      message: `Bạn có chắc chắn muốn ${isLocked ? 'mở khóa' : 'khóa'} ${labelText}?`,
      confirmLabel: isLocked ? 'Mở khóa' : 'Khóa',
      tone: isLocked ? 'primary' : 'danger',
      onConfirm: async () => {
        setActionBusy(true);
        try {
          const msg = await lockItemById(id, currentStatus);
          notifyApiSuccess(`${msg} ${labelText}.`);
          setRefresh((v) => v + 1);
          setConfirmDialog(null);
        } catch (err) {
          notifyApiError(err, 'Không thể cập nhật trạng thái.');
          setConfirmDialog(null);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  function handleRowDelete(id: string, labelText: string) {
    if (actionBusy) return;
    setConfirmDialog({
      eyebrow: 'XÓA DỮ LIỆU',
      title: 'Xác nhận xóa',
      message: `Bạn có chắc chắn muốn xóa ${labelText}? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xóa',
      tone: 'danger',
      onConfirm: async () => {
        setActionBusy(true);
        try {
          await deleteItemById(id);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
          notifyApiSuccess(`Đã xóa ${labelText}.`);
          setRefresh((v) => v + 1);
          setConfirmDialog(null);
        } catch (err) {
          notifyApiError(err, 'Không thể xóa mục đã chọn.');
          setConfirmDialog(null);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  function handleBulkApply() {
    const ids = Array.from(selectedIds);
    if (!bulkAction || ids.length === 0 || actionBusy) return;
    const isDelete = bulkAction === 'DELETE';
    const actionLabel = isDelete ? 'xóa' : 'khóa';
    setConfirmDialog({
      eyebrow: 'THAO TÁC HÀNG LOẠT',
      title: isDelete ? 'Xác nhận xóa nhiều mục' : 'Xác nhận khóa nhiều mục',
      message: `Bạn có chắc chắn muốn ${actionLabel} ${ids.length} mục đã chọn?`,
      confirmLabel: isDelete ? 'Xóa đã chọn' : 'Khóa đã chọn',
      tone: 'danger',
      onConfirm: async () => {
        setActionBusy(true);
        try {
          const results = await Promise.allSettled(
            ids.map((id) => (isDelete ? deleteItemById(id) : lockItemById(id))),
          );
          const ok = results.filter((r) => r.status === 'fulfilled').length;
          const fail = results.length - ok;
          const firstErr = results.find((r) => r.status === 'rejected');
          if (fail === 0) {
            notifyApiSuccess(`Đã ${actionLabel} thành công ${ok} mục.`);
          } else {
            const errObj = firstErr && firstErr.status === 'rejected' ? firstErr.reason : null;
            const errStatus = errObj instanceof BackendApiError ? errObj.status : undefined;
            const errReason =
              errObj instanceof Error ? errObj.message : 'Lỗi không xác định';
            pushToast({
              type: 'error',
              status: errStatus,
              message: `Đã ${actionLabel} ${ok}/${results.length} mục (${fail} thất bại: ${errReason}).`,
            });
          }
          setSelectedIds(new Set());
          setBulkAction('');
          if (ok > 0) setRefresh((v) => v + 1);
          setConfirmDialog(null);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  const title = NAV_ITEMS.find((item) => item.id === section)?.label ?? 'Dashboard';
  const studentsById = useMemo(
    () => new Map(data?.students.map((item) => [item.id, item]) ?? []),
    [data],
  );
  const departments = useMemo(
    () =>
      Array.from(new Set((data?.students ?? []).map((item) => item.faculty))).sort((a, b) =>
        a.localeCompare(b, 'vi'),
      ),
    [data],
  );
  const currentCards = data?.cards.filter((item) => item.isCurrent) ?? [];
  const currentCardByStudent = new Map(
    currentCards.filter((item) => item.studentId).map((item) => [item.studentId as string, item]),
  );

  if (!authUser) {
    return (
      <>
        <LoginPage
          onLoggedIn={(user) => {
            setAuthUser(user);
            setRefresh((v) => v + 1);
          }}
        />
        <ToastContainer />
      </>
    );
  }

  let rows: ReactNode[][] = [];
  let rowKeys: string[] = [];
  let headings: ReactNode[] = [];
  let count = 0;
  const size = 12;

  if (data && section !== 'overview' && section !== 'accounts') {
    if (section === 'students') {
      const result = queryRows(data.students, {
        query,
        filter,
        page,
        size,
        text: (item) =>
          `${item.studentCode} ${item.fullName} ${item.email} ${item.faculty} ${item.className}`,
        status: (item) => item.status,
        where: (item) => departmentFilter === 'ALL' || item.faculty === departmentFilter,
        compare:
          sort === 'name'
            ? (a, b) => a.fullName.localeCompare(b.fullName, 'vi')
            : sort === 'newest'
              ? (a, b) => b.createdAt.localeCompare(a.createdAt)
              : undefined,
      });
      count = result.total;
      rowKeys = result.items.map((item) => item.id);
      const allChecked = rowKeys.length > 0 && rowKeys.every((id) => selectedIds.has(id));
      headings = [
        <input
          key="chk-all"
          type="checkbox"
          className="row-checkbox"
          aria-label="Chọn tất cả"
          checked={allChecked}
          onChange={() => toggleAllSelection(rowKeys)}
        />,
        'Mã SV',
        'Họ tên',
        'Email',
        'Khoa',
        'Trạng thái',
        'Thẻ',
        'Ngày tạo',
        'Thao tác',
      ];
      rows = result.items.map((item) => [
        <input
          key="chk"
          type="checkbox"
          className="row-checkbox"
          aria-label={`Chọn ${item.studentCode}`}
          checked={selectedIds.has(item.id)}
          onChange={() => toggleRowSelection(item.id)}
        />,
        item.studentCode,
        item.fullName,
        item.email,
        item.faculty,
        <Badge key="s" value={item.status} />,
        <Badge key="c" value={currentCardByStudent.get(item.id)?.status ?? 'PENDING'} />,
        formatDate(item.createdAt),
        <RowActions
          key="act"
          isLocked={item.status === 'SUSPENDED'}
          disabled={actionBusy}
          onDetail={() => setDetail(item.id)}
          onLock={() => void handleRowLock(item.id, item.studentCode, item.status)}
          onEdit={() => setFormStudent(item.id)}
          onDelete={() => void handleRowDelete(item.id, item.studentCode)}
        />,
      ]);
    } else if (section === 'cards') {
      const result = queryRows(data.cards, {
        query,
        filter,
        page,
        size,
        text: (item) => {
          const owner = item.studentId ? studentsById.get(item.studentId) : undefined;
          return `${item.cardNumber} ${owner?.fullName ?? 'Chưa gán sinh viên'} ${owner?.studentCode ?? ''}`;
        },
        status: (item) => item.status,
        compare:
          sort === 'newest'
            ? (a, b) => b.issuedAt.localeCompare(a.issuedAt)
            : sort === 'name'
              ? (a, b) => a.cardNumber.localeCompare(b.cardNumber)
              : undefined,
      });
      count = result.total;
      rowKeys = result.items.map((item) => item.id);
      const allChecked = rowKeys.length > 0 && rowKeys.every((id) => selectedIds.has(id));
      headings = [
        <input
          key="chk-all"
          type="checkbox"
          className="row-checkbox"
          aria-label="Chọn tất cả"
          checked={allChecked}
          onChange={() => toggleAllSelection(rowKeys)}
        />,
        'Số thẻ',
        'Mã sinh viên',
        'Sinh viên',
        'Trạng thái',
        'Ngày cấp',
        'Thao tác',
      ];
      rows = result.items.map((item) => {
        const owner = item.studentId ? studentsById.get(item.studentId) : undefined;
        return [
          <input
            key="chk"
            type="checkbox"
            className="row-checkbox"
            aria-label={`Chọn ${item.cardNumber}`}
            checked={selectedIds.has(item.id)}
            onChange={() => toggleRowSelection(item.id)}
          />,
          item.cardNumber,
          owner?.studentCode ?? item.studentId ?? '—',
          owner ? owner.fullName : 'Chưa gán sinh viên',
          <Badge key="s" value={item.status} />,
          formatDate(item.issuedAt),
          <RowActions
            key="act"
            isLocked={item.status === 'BLOCKED'}
            disabled={actionBusy}
            disableLock={item.status === 'REVOKED'}
            onDetail={() => setDetail(item.id)}
            onLock={() => void handleRowLock(item.id, item.cardNumber, item.status)}
            onEdit={() => setDetail(item.id)}
            onDelete={() => void handleRowDelete(item.id, item.cardNumber)}
          />,
        ];
      });
    } else if (section === 'wallets') {
      const result = queryRows(data.wallets, {
        query,
        filter,
        page,
        size,
        text: (item) =>
          `${studentsById.get(item.studentId)?.fullName ?? ''} ${studentsById.get(item.studentId)?.studentCode ?? ''}`,
        status: (item) => item.status,
      });
      count = result.total;
      rowKeys = result.items.map((item) => item.id);
      const allChecked = rowKeys.length > 0 && rowKeys.every((id) => selectedIds.has(id));
      headings = [
        <input
          key="chk-all"
          type="checkbox"
          className="row-checkbox"
          aria-label="Chọn tất cả"
          checked={allChecked}
          onChange={() => toggleAllSelection(rowKeys)}
        />,
        'Sinh viên',
        'Mã SV',
        'Số dư',
        'Tiền tệ',
        'Trạng thái',
        'Thao tác',
      ];
      rows = result.items.map((item) => {
        const ownerCode = studentsById.get(item.studentId)?.studentCode ?? item.studentId;
        return [
          <input
            key="chk"
            type="checkbox"
            className="row-checkbox"
            aria-label={`Chọn ví ${ownerCode}`}
            checked={selectedIds.has(item.id)}
            onChange={() => toggleRowSelection(item.id)}
          />,
          studentsById.get(item.studentId)?.fullName,
          ownerCode,
          formatMoney(item.balance),
          item.currency,
          <Badge key="s" value={item.status} />,
          <RowActions
            key="act"
            isLocked={item.status === 'SUSPENDED'}
            disabled={actionBusy}
            onDetail={() => setDetail(item.id)}
            onLock={() => void handleRowLock(item.id, `ví ${ownerCode}`, item.status)}
            onEdit={() => setDetail(item.id)}
            onDelete={() => void handleRowDelete(item.id, `ví ${ownerCode}`)}
          />,
        ];
      });
    } else if (section === 'transactions') {
      const result = queryRows(data.transactions, {
        query,
        filter,
        page,
        size,
        text: (item) =>
          `${item.description} ${studentsById.get(item.studentId)?.fullName ?? ''} ${studentsById.get(item.studentId)?.studentCode ?? ''}`,
        status: (item) => item.type,
        where: (item) =>
          (!dateFrom || item.createdAt.slice(0, 10) >= dateFrom) &&
          (!dateTo || item.createdAt.slice(0, 10) <= dateTo),
        compare:
          sort === 'name'
            ? (a, b) => a.description.localeCompare(b.description, 'vi')
            : sort === 'newest'
              ? (a, b) => b.createdAt.localeCompare(a.createdAt)
              : undefined,
      });
      count = result.total;
      rowKeys = result.items.map((item) => item.id);
      const allChecked = rowKeys.length > 0 && rowKeys.every((id) => selectedIds.has(id));
      headings = [
        <input
          key="chk-all"
          type="checkbox"
          className="row-checkbox"
          aria-label="Chọn tất cả"
          checked={allChecked}
          onChange={() => toggleAllSelection(rowKeys)}
        />,
        'Ngày',
        'Sinh viên',
        'Loại',
        'Nội dung',
        'Số tiền',
        'Thao tác',
      ];
      rows = result.items.map((item) => [
        <input
          key="chk"
          type="checkbox"
          className="row-checkbox"
          aria-label={`Chọn giao dịch ${item.id}`}
          checked={selectedIds.has(item.id)}
          onChange={() => toggleRowSelection(item.id)}
        />,
        formatDate(item.createdAt),
        studentsById.get(item.studentId)?.fullName,
        <Badge key="t" value={item.type} />,
        item.description,
        `${item.direction === 'CREDIT' ? '+' : '−'}${formatMoney(item.amount)}`,
        <RowActions
          key="act"
          disabled={actionBusy}
          onDetail={() => setDetail(item.id)}
          onLock={() => void handleRowLock(item.id, `giao dịch ${item.id}`)}
          onEdit={() => setDetail(item.id)}
          onDelete={() => void handleRowDelete(item.id, `giao dịch ${item.id}`)}
        />,
      ]);
    } else {
      const result = queryRows(data.auditEvents, {
        query,
        filter,
        page,
        size,
        text: (item) =>
          `${item.action} ${item.description} ${studentsById.get(item.studentId)?.studentCode ?? ''}`,
        status: (item) => getAuditCategory(item.action),
        compare: sort === 'newest' ? (a, b) => b.createdAt.localeCompare(a.createdAt) : undefined,
      });
      count = result.total;
      rowKeys = result.items.map((item) => item.id);
      headings = ['Ngày', 'Mức độ', 'Sự kiện', 'Sinh viên', 'Mô tả'];
      rows = result.items.map((item) => [
        formatDate(item.createdAt),
        <Badge key="sev" value={getAuditSeverity(item.action)} />,
        <span className="mono" key="act-name">
          {item.action}
        </span>,
        studentsById.get(item.studentId)?.studentCode ?? '—',
        item.description,
      ]);
    }
  }

  const pages = Math.max(1, Math.ceil(count / size));
  const filterOptions =
    section === 'students'
      ? ['ALL', 'ACTIVE', 'SUSPENDED', 'GRADUATED']
      : section === 'cards'
        ? ['ALL', 'ACTIVE', 'PENDING', 'BLOCKED', 'REVOKED']
        : section === 'wallets'
          ? ['ALL', 'ACTIVE', 'SUSPENDED']
          : section === 'transactions'
            ? ['ALL', 'TOP_UP', 'PAYMENT']
            : section === 'security'
              ? ['ALL', 'SECURITY', 'CARD', 'STUDENT']
              : [];

  const filterOptionLabel = (item: string) => {
    if (item === 'ALL') return 'Tất cả';
    if (item === 'SECURITY') return 'Sự kiện bảo mật';
    if (item === 'CARD') return 'Vòng đời thẻ';
    if (item === 'STUDENT') return 'Hồ sơ sinh viên';
    return getStatusLabel(item);
  };

  const renderNavGroup = (group: NavItem['group']) =>
    NAV_ITEMS.filter((item) => item.group === group).map((item) => (
      <button
        key={item.id}
        type="button"
        title={item.label}
        className={`nav-item ${section === item.id ? 'selected' : ''}`}
        onClick={() => changeSection(item.id)}
        aria-current={section === item.id ? 'page' : undefined}
      >
        <span className="nav-icon" aria-hidden="true">
          {item.icon({ className: 'nav-svg' })}
        </span>
        <span className="nav-label">{item.label}</span>
      </button>
    ));

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar" aria-label="Điều hướng quản trị">
        <div className="brand">
          <div className="brand-text">
            <strong>SMART CARD</strong>
          </div>
        </div>

        <hr className="sidebar-divider" />
        <nav className="nav-list" aria-label="Trang quản trị">
          {renderNavGroup('main')}
          <hr className="sidebar-divider" />
          <div className="side-caption">QUẢN LÝ</div>
          {renderNavGroup('manage')}
          <hr className="sidebar-divider" />
          <div className="side-caption">HỆ THỐNG</div>
          {renderNavGroup('system')}
        </nav>

        <button
          type="button"
          className="sidebar-toggle"
          onClick={() => setSidebarCollapsed((prev) => !prev)}
          aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
        >
          <ChevronLeftIcon className={`toggle-icon ${sidebarCollapsed ? 'rotated' : ''}`} />
        </button>
      </aside>

      <div className="main-wrapper">
        <header className="topbar">
          <form className="topbar-search" onSubmit={handleTopSearch}>
            <input
              type="search"
              placeholder="Tìm kiếm sinh viên, thẻ, giao dịch..."
              aria-label="Tìm kiếm nhanh"
              value={topSearch}
              onChange={(e) => setTopSearch(e.target.value)}
            />
            <button type="submit" aria-label="Tìm kiếm">
              <SearchIcon className="topbar-search-icon" />
            </button>
          </form>

          <div className="top-right">
            <span className="topbar-user-name">{authUser.username}</span>
            <div className="avatar" aria-label="Quản trị viên">
              {(authUser.username[0] ?? 'A').toUpperCase()}
            </div>
            <button type="button" className="topbar-logout" onClick={handleLogout}>
              Đăng xuất
            </button>
          </div>
        </header>

        <main className="content">
          <div className="heading-row">
            <h1>{title}</h1>
          </div>

          {loading ? (
            <div className="panel load-state" role="status">
              Đang tải dữ liệu…
            </div>
          ) : error ? (
            <div className="panel load-state error-state" role="alert">
              {error}{' '}
              <button type="button" onClick={() => setRefresh((value) => value + 1)}>
                Thử lại
              </button>
            </div>
          ) : data && section === 'overview' ? (
            <OverviewPage data={data} studentsById={studentsById} />
          ) : data && section === 'orders' ? (
            <OrdersPage students={data.students} studentsById={studentsById} />
          ) : data && section === 'accounts' ? (
            <AccountsPage currentUser={authUser} />
          ) : data && section === 'roles' ? (
            <RolesPage />
          ) : data ? (
            <section className="panel table-panel">
              <div className="panel-head">
                <div>
                  <h2>Danh sách {title.toLocaleLowerCase('vi')}</h2>

                </div>
                <div className="panel-head-actions">
                  <span className="quiet-pill">{count} bản ghi</span>
                  {section === 'students' && (
                    <button
                      className="primary-button"
                      type="button"
                      onClick={() => setFormStudent('')}
                    >
                      + Thêm sinh viên
                    </button>
                  )}
                  {section === 'cards' && (
                    <button
                      className="primary-button"
                      type="button"
                      onClick={() => setShowCardForm(true)}
                    >
                      + Tạo thẻ
                    </button>
                  )}
                </div>
              </div>

              <div className="table-controls">
                <label className="search-label">
                  Tìm kiếm
                  <input
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setPage(1);
                    }}
                    placeholder="Tên, mã, nội dung…"
                  />
                </label>

                {section === 'students' && (
                  <label className="filter-label">
                    Khoa
                    <select
                      value={departmentFilter}
                      onChange={(event) => {
                        setDepartmentFilter(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="ALL">Tất cả khoa</option>
                      {departments.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {filterOptions.length > 0 && (
                  <label className="filter-label">
                    Bộ lọc
                    <select
                      value={filter}
                      onChange={(event) => {
                        setFilter(event.target.value);
                        setPage(1);
                      }}
                    >
                      {filterOptions.map((item) => (
                        <option key={item} value={item}>
                          {filterOptionLabel(item)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="filter-label">
                  Sắp xếp
                  <select
                    value={sort}
                    onChange={(event) => {
                      setSort(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="default">Mặc định</option>
                    <option value="newest">Mới nhất</option>
                    <option value="name">Tên / Nội dung A-Z</option>
                  </select>
                </label>

                {section === 'transactions' && (
                  <>
                    <label className="filter-label">
                      Từ ngày
                      <input
                        type="date"
                        value={dateFrom}
                        onChange={(event) => {
                          setDateFrom(event.target.value);
                          setPage(1);
                        }}
                      />
                    </label>
                    <label className="filter-label">
                      Đến ngày
                      <input
                        type="date"
                        value={dateTo}
                        onChange={(event) => {
                          setDateTo(event.target.value);
                          setPage(1);
                        }}
                      />
                    </label>
                  </>
                )}
              </div>

              {section !== 'security' && (
                <BulkActionBar
                  selectedCount={selectedIds.size}
                  action={bulkAction}
                  busy={actionBusy}
                  onActionChange={setBulkAction}
                  onApply={() => void handleBulkApply()}
                  onClear={() => setSelectedIds(new Set())}
                />
              )}

              <DataTable
                headings={headings}
                rows={rows}
                rowKeys={rowKeys}
                selectedIds={section !== 'security' ? selectedIds : undefined}
                selectable={section !== 'security'}
                empty="Không có bản ghi phù hợp với bộ lọc."
              />
              <Pager page={page} pages={pages} total={count} onPage={setPage} />
            </section>
          ) : null}

          <footer>Copyright © Smart Student Card Admin Portal</footer>
        </main>
      </div>

      {data && detail && (
        <DetailDrawer
          key={detail}
          data={data}
          section={section}
          id={detail}
          onClose={() => setDetail('')}
          onEdit={(id) => {
            setDetail('');
            setFormStudent(id);
          }}
          onCreateCard={() => {
            setDetail('');
            setShowCardForm(true);
          }}
          onOpenCard={(cardId) => {
            setSection('cards');
            setDetail(cardId);
          }}
          onUpdated={() => {
            setDetail('');
            setRefresh((value) => value + 1);
          }}
        />
      )}

      {data && formStudent !== null && (
        <StudentForm
          student={data.students.find((item) => item.id === formStudent)}
          currentCard={formStudent ? currentCardByStudent.get(formStudent) : undefined}
          onClose={() => setFormStudent(null)}
          onSaved={() => {
            setFormStudent(null);
            setRefresh((value) => value + 1);
          }}
        />
      )}

      {data && showCardForm && (
        <CardForm
          students={data.students}
          currentCardByStudent={currentCardByStudent}
          onClose={() => setShowCardForm(false)}
          onCreated={() => {
            setShowCardForm(false);
            setRefresh((value) => value + 1);
          }}
        />
      )}

      {confirmDialog && (
        <ConfirmModal
          eyebrow={confirmDialog.eyebrow}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          tone={confirmDialog.tone}
          busy={actionBusy}
          onConfirm={() => void confirmDialog.onConfirm()}
          onCancel={() => setConfirmDialog(null)}
        />
      )}

      <ToastContainer />
    </div>
  );
}
