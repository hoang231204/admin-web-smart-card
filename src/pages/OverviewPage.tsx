import { useEffect, useState } from 'react';
import type {
  AdminDashboardData,
  AttendanceDashboardSummary,
  AuthUser,
  Student,
} from '../types/admin';
import { getAttendanceDashboardSummaryApi } from '../services/api';
import { formatDate, formatMoney, getStatusLabel, safeBigInt } from '../utils/format';
import { Badge } from '../components/Badge';
import {
  AttendanceIcon,
  CardIcon,
  StudentsIcon,
  TransactionsIcon,
  WalletIcon,
} from '../components/Icons';

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function OverviewPage({
  data,
  studentsById,
  currentUser,
}: {
  data: AdminDashboardData;
  studentsById: Map<string, Student>;
  currentUser: AuthUser | null;
}) {
  const role = (currentUser?.role ?? 'ADMIN').toUpperCase();
  const isAdmin = role === 'ADMIN';
  const isOperator = role === 'OPERATOR';
  const isTeacher = role === 'TEACHER';

  const shouldLoadAttendance = isAdmin || isTeacher;
  const [attendanceSummary, setAttendanceSummary] = useState<AttendanceDashboardSummary | null>(
    null,
  );
  const [attendanceLoading, setAttendanceLoading] = useState(shouldLoadAttendance);

  useEffect(() => {
    if (!shouldLoadAttendance) {
      setAttendanceLoading(false);
      return;
    }
    const controller = new AbortController();
    setAttendanceLoading(true);
    getAttendanceDashboardSummaryApi(undefined, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setAttendanceSummary(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAttendanceSummary(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setAttendanceLoading(false);
      });
    return () => controller.abort();
  }, [shouldLoadAttendance, data.syncedAt]);

  // ==================== METRICS ====================
  const currentCards = data.cards.filter((item) => item.isCurrent);
  const activeCards = currentCards.filter((item) => item.status === 'ACTIVE').length;
  const pendingCards = data.cards.filter((item) => item.status === 'PENDING').length;
  const suspendedCards = data.cards.filter((item) => item.status === 'SUSPENDED').length;
  const blockedCards = data.cards.filter((item) => item.status === 'BLOCKED').length;
  const revokedCards = data.cards.filter((item) => item.status === 'REVOKED').length;
  const activeCardRate =
    data.cards.length > 0 ? Math.round((activeCards / data.cards.length) * 100) : 0;

  const activeStudents = data.students.filter((s) => s.status === 'ACTIVE').length;
  const activeStudentRate =
    data.students.length > 0 ? Math.round((activeStudents / data.students.length) * 100) : 0;

  const completedTransactions = data.transactions.filter(
    (item) => item.status === 'COMPLETED',
  ).length;
  const paymentSuccessRate =
    data.transactions.length > 0
      ? Math.round((completedTransactions / data.transactions.length) * 100)
      : 100;

  const topUpTxs = data.transactions.filter((t) => t.type === 'TOP_UP');
  const paymentTxs = data.transactions.filter((t) => t.type === 'PAYMENT');
  const totalTopUpAmount = topUpTxs
    .reduce((sum, t) => sum + safeBigInt(t.amount), 0n)
    .toString();
  const totalPaymentAmount = paymentTxs
    .reduce((sum, t) => sum + safeBigInt(t.amount), 0n)
    .toString();

  const totalBalance = data.wallets
    .reduce((sum, wallet) => sum + safeBigInt(wallet.balance), 0n)
    .toString();

  // 7-day transaction area chart
  const dayBuckets = Array.from({ length: 7 }, (_, index) => {
    const dt = new Date(Date.parse(data.syncedAt) - (6 - index) * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const day = iso.slice(8, 10);
    const month = iso.slice(5, 7);
    return {
      iso,
      label: `${day}/${month}`,
      count: data.transactions.filter((item) => item.createdAt.slice(0, 10) === iso).length,
    };
  });

  const maxBucket = Math.max(4, ...dayBuckets.map((b) => b.count));
  const yStep = Math.ceil(maxBucket / 4);
  const yMax = yStep * 4;

  const chartW = 580;
  const chartH = 220;
  const padL = 40;
  const padR = 18;
  const padT = 16;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const points = dayBuckets.map((bucket, idx) => ({
    x: padL + (idx / (dayBuckets.length - 1)) * plotW,
    y: padT + plotH - (bucket.count / yMax) * plotH,
    ...bucket,
  }));

  const linePath = buildSmoothPath(points);
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${padT + plotH} L ${points[0].x} ${padT + plotH} Z`
      : '';

  // Donut chart segments (ADMIN)
  const donutSegments = [
    { key: 'ACTIVE', label: 'Hoạt động', value: activeCards, color: '#4e73df' },
    { key: 'PENDING', label: 'Chờ cấp', value: pendingCards, color: '#1cc88a' },
    { key: 'SUSPENDED', label: 'Tạm dừng', value: suspendedCards, color: '#e74a3b' },
    { key: 'BLOCKED', label: 'Đã khóa', value: blockedCards, color: '#36b9cc' },
    { key: 'REVOKED', label: 'Thu hồi', value: revokedCards, color: '#f6c23e' },
  ];
  const donutTotal = donutSegments.reduce((sum, s) => sum + s.value, 0);
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const donutArcs = donutSegments.reduce<
    {
      key: string;
      label: string;
      value: number;
      color: string;
      dash: number;
      offset: number;
    }[]
  >((acc, seg) => {
    const prevSum = acc.reduce((sum, item) => sum + item.value, 0);
    const ratio = donutTotal > 0 ? seg.value / donutTotal : 0;
    const dash = ratio * circumference;
    const offset = -(prevSum / (donutTotal || 1)) * circumference;
    acc.push({ ...seg, dash, offset });
    return acc;
  }, []);

  // Attendance KPI block (used by TEACHER and ADMIN)
  const att = attendanceSummary;
  const todayTotal = att?.todayStats.total ?? 0;
  const todayOnTimeRate =
    todayTotal > 0 ? Math.round(((att?.todayStats.onTime ?? 0) / todayTotal) * 100) : 0;
  const todayLateRate =
    todayTotal > 0 ? Math.round(((att?.todayStats.late ?? 0) / todayTotal) * 100) : 0;
  const todayAbsentRate =
    todayTotal > 0 ? Math.round(((att?.todayStats.absent ?? 0) / todayTotal) * 100) : 0;

  const renderAttendanceKpis = () => (
    <div
      className="kpi-grid"
      style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
    >
      <article className="kpi-card border-primary">
        <div className="kpi-body">
          <span className="kpi-label text-primary">
            {isTeacher ? 'TỔNG LỚP CỦA TÔI' : 'TỔNG SỐ LỚP HỌC'}
          </span>
          <strong className="kpi-value">{attendanceLoading ? '…' : (att?.totalClassrooms ?? 0)}</strong>
          <small className="kpi-sub">
            {att?.activeClassrooms ?? 0} đang mở · {att?.totalStudentsInClasses ?? 0} lượt SV đăng ký
          </small>
        </div>
        <StudentsIcon className="kpi-icon" aria-hidden="true" />
      </article>

      <article className="kpi-card border-info">
        <div className="kpi-body">
          <span className="kpi-label text-info">CA HỌC TRONG NGÀY</span>
          <strong className="kpi-value">
            {attendanceLoading ? '…' : (att?.todaySessionsCount ?? 0)}
          </strong>
          <small className="kpi-sub">
            Tổng {att?.totalSessions ?? 0} ca học · Ngày {att?.date ?? 'hôm nay'}
          </small>
        </div>
        <AttendanceIcon className="kpi-icon" aria-hidden="true" />
      </article>
    </div>
  );

  const renderAttendancePanels = () => (
    <div className="bottom-grid" style={{ marginBottom: isAdmin ? 24 : 0 }}>
      <section className="sb-card">
        <div className="sb-card-header">
          <h2>Ca học trong ngày ({att?.todaySessionsCount ?? 0})</h2>
          <span className="sb-header-meta">{att?.date ?? ''}</span>
        </div>
        <div className="sb-card-body">
          {attendanceLoading ? (
            <p className="muted">Đang tải ca học trong ngày…</p>
          ) : !att || att.todaySessions.length === 0 ? (
            <p className="muted">Hôm nay chưa có ca học nào được tạo.</p>
          ) : (
            att.todaySessions.map((sess) => (
              <div className="recent-tx-row" key={sess.id}>
                <div>
                  <strong>
                    {sess.classroomName} · {sess.title}
                  </strong>
                  <small className="muted">
                    {sess.room} · {sess.startTime}–{sess.endTime} · Đúng: {sess.stats.onTime} · Muộn:{' '}
                    {sess.stats.late} · Vắng: {sess.stats.absent}
                  </small>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Badge value={sess.status} />
                  <span className="mono" style={{ fontSize: 12 }}>
                    {sess.stats.completed}/{sess.stats.total}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="sb-card">
        <div className="sb-card-header">
          <h2>Tỷ lệ điểm danh hôm nay</h2>
        </div>
        <div className="sb-card-body">
          <div className="progress-item">
            <div className="progress-head">
              <span>Đúng giờ ({att?.todayStats.onTime ?? 0} SV)</span>
              <strong>{todayOnTimeRate}%</strong>
            </div>
            <div className="sb-progress lg">
              <div className="sb-progress-bar bg-success" style={{ width: `${todayOnTimeRate}%` }} />
            </div>
          </div>

          <div className="progress-item">
            <div className="progress-head">
              <span>Muộn giờ ({att?.todayStats.late ?? 0} SV)</span>
              <strong>{todayLateRate}%</strong>
            </div>
            <div className="sb-progress lg">
              <div className="sb-progress-bar bg-warning" style={{ width: `${todayLateRate}%` }} />
            </div>
          </div>

          <div className="progress-item">
            <div className="progress-head">
              <span>Vắng mặt ({att?.todayStats.absent ?? 0} SV)</span>
              <strong>{todayAbsentRate}%</strong>
            </div>
            <div className="sb-progress lg">
              <div
                className="sb-progress-bar"
                style={{ width: `${todayAbsentRate}%`, background: '#e74a3b' }}
              />
            </div>
          </div>

          {att && att.recentSessions.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <small className="muted" style={{ fontWeight: 700, display: 'block', marginBottom: 8 }}>
                CA HỌC GẦN ĐÂY
              </small>
              {att.recentSessions.slice(0, 4).map((s) => (
                <div className="recent-tx-row" key={`rec-${s.id}`}>
                  <div>
                    <strong>
                      {s.classroomName} · {s.title}
                    </strong>
                    <small className="muted">
                      {s.date} · {s.room} · {s.startTime}–{s.endTime}
                    </small>
                  </div>
                  <span className="mono" style={{ fontSize: 12 }}>
                    {s.stats.onTime + s.stats.late}/{s.stats.total} có mặt
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );

  const renderTransactionAreaChart = () => (
    <section className="sb-card">
      <div className="sb-card-header">
        <h2>Tổng quan giao dịch (7 ngày gần nhất)</h2>
        <span className="sb-header-meta">Cập nhật {formatDate(data.syncedAt)}</span>
      </div>
      <div className="sb-card-body">
        <svg
          className="area-chart-svg"
          viewBox={`0 0 ${chartW} ${chartH}`}
          role="img"
          aria-label="Biểu đồ số lượng giao dịch 7 ngày gần nhất"
        >
          <defs>
            <linearGradient id="sbAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4e73df" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#4e73df" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((tick) => {
            const val = yStep * tick;
            const y = padT + plotH - (val / yMax) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={chartW - padR}
                  y2={y}
                  stroke="#e3e6f0"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text x={padL - 8} y={y + 4} textAnchor="end" className="chart-axis-text">
                  {val}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#sbAreaGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#4e73df"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          )}

          {points.map((pt) => (
            <g key={pt.iso}>
              <circle cx={pt.x} cy={pt.y} r="4.5" fill="#4e73df" stroke="#fff" strokeWidth="2">
                <title>
                  {pt.label}: {pt.count} giao dịch
                </title>
              </circle>
              <text
                x={pt.x}
                y={chartH - 8}
                textAnchor="middle"
                className="chart-axis-text"
              >
                {pt.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </section>
  );

  const renderRecentTransactionsCard = () => (
    <section className="sb-card">
      <div className="sb-card-header">
        <h2>Giao dịch gần đây</h2>
        <span className="sb-header-meta">{data.transactions.length} giao dịch</span>
      </div>
      <div className="sb-card-body">
        {data.transactions.length === 0 ? (
          <p className="muted">Chưa có giao dịch nào.</p>
        ) : (
          data.transactions.slice(0, 6).map((tx) => (
            <div className="recent-tx-row" key={tx.id}>
              <div>
                <strong>{studentsById.get(tx.studentId)?.fullName ?? tx.studentId}</strong>
                <small className="muted">
                  {getStatusLabel(tx.type)} · {tx.description} · {formatDate(tx.createdAt)}
                </small>
              </div>
              <strong className={tx.direction === 'CREDIT' ? 'text-success' : 'text-danger'}>
                {tx.direction === 'CREDIT' ? '+' : '−'}
                {formatMoney(tx.amount)}
              </strong>
            </div>
          ))
        )}
      </div>
    </section>
  );

  // ==================== 1. TEACHER DASHBOARD (Chỉ thông tin điểm danh) ====================
  if (isTeacher) {
    return (
      <>
        {renderAttendanceKpis()}
        {renderAttendancePanels()}
      </>
    );
  }

  // ==================== 2. OPERATOR DASHBOARD (Chỉ thông tin giao dịch) ====================
  if (isOperator) {
    return (
      <>
        <div className="kpi-grid">
          <article className="kpi-card border-primary">
            <div className="kpi-body">
              <span className="kpi-label text-primary">TỔNG GIAO DỊCH</span>
              <strong className="kpi-value">{data.transactions.length}</strong>
              <small className="kpi-sub">
                {topUpTxs.length} nạp ví · {paymentTxs.length} thanh toán
              </small>
            </div>
            <TransactionsIcon className="kpi-icon" aria-hidden="true" />
          </article>

          <article className="kpi-card border-success">
            <div className="kpi-body">
              <span className="kpi-label text-success">TỔNG TIỀN NẠP VÍ</span>
              <strong className="kpi-value">{formatMoney(totalTopUpAmount)}</strong>
              <small className="kpi-sub">{topUpTxs.length} lượt nạp thành công</small>
            </div>
            <WalletIcon className="kpi-icon" aria-hidden="true" />
          </article>

          <article className="kpi-card border-info">
            <div className="kpi-body">
              <span className="kpi-label text-info">TỔNG THANH TOÁN</span>
              <strong className="kpi-value">{formatMoney(totalPaymentAmount)}</strong>
              <small className="kpi-sub">{paymentTxs.length} đơn đã thanh toán</small>
            </div>
            <TransactionsIcon className="kpi-icon" aria-hidden="true" />
          </article>

          <article className="kpi-card border-warning">
            <div className="kpi-body">
              <span className="kpi-label text-warning">TỶ LỆ THÀNH CÔNG</span>
              <div className="kpi-progress-row">
                <strong className="kpi-value">{paymentSuccessRate}%</strong>
                <div className="sb-progress">
                  <div
                    className="sb-progress-bar bg-warning"
                    style={{ width: `${paymentSuccessRate}%` }}
                  />
                </div>
              </div>
              <small className="kpi-sub">
                {completedTransactions}/{data.transactions.length} giao dịch đạt
              </small>
            </div>
            <TransactionsIcon className="kpi-icon" aria-hidden="true" />
          </article>
        </div>

        <div className="bottom-grid">
          {renderTransactionAreaChart()}
          {renderRecentTransactionsCard()}
        </div>
      </>
    );
  }

  // ==================== 3. ADMIN DASHBOARD (Xem đầy đủ toàn hệ thống) ====================
  return (
    <>
      <div className="kpi-grid">
        <article className="kpi-card border-primary">
          <div className="kpi-body">
            <span className="kpi-label text-primary">TỔNG SINH VIÊN</span>
            <strong className="kpi-value">{data.students.length}</strong>
            <small className="kpi-sub">{activeStudents} đang hoạt động</small>
          </div>
          <StudentsIcon className="kpi-icon" aria-hidden="true" />
        </article>

        <article className="kpi-card border-success">
          <div className="kpi-body">
            <span className="kpi-label text-success">TỔNG SỐ DƯ VÍ</span>
            <strong className="kpi-value">{formatMoney(totalBalance)}</strong>
            <small className="kpi-sub">{data.wallets.length} ví sinh viên</small>
          </div>
          <WalletIcon className="kpi-icon" aria-hidden="true" />
        </article>

        <article className="kpi-card border-info">
          <div className="kpi-body">
            <span className="kpi-label text-info">THẺ ĐANG HOẠT ĐỘNG</span>
            <div className="kpi-progress-row">
              <strong className="kpi-value">{activeCardRate}%</strong>
              <div className="sb-progress">
                <div className="sb-progress-bar bg-info" style={{ width: `${activeCardRate}%` }} />
              </div>
            </div>
            <small className="kpi-sub">
              {activeCards}/{data.cards.length} thẻ đã phát hành
            </small>
          </div>
          <CardIcon className="kpi-icon" aria-hidden="true" />
        </article>

        <article className="kpi-card border-warning">
          <div className="kpi-body">
            <span className="kpi-label text-warning">TỔNG GIAO DỊCH</span>
            <strong className="kpi-value">{data.transactions.length}</strong>
            <small className="kpi-sub">{pendingCards} thẻ chờ cấp · {paymentSuccessRate}% đạt</small>
          </div>
          <TransactionsIcon className="kpi-icon" aria-hidden="true" />
        </article>
      </div>

      {renderAttendanceKpis()}

      <div className="charts-grid">
        {renderTransactionAreaChart()}

        <section className="sb-card">
          <div className="sb-card-header">
            <h2>Phân bổ trạng thái thẻ</h2>
          </div>
          <div className="sb-card-body donut-wrap">
            <div className="donut-svg-box">
              <svg viewBox="0 0 180 180" className="donut-svg" role="img" aria-label="Phân bổ thẻ">
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke="#eaecf4"
                  strokeWidth="16"
                />
                {donutTotal > 0 &&
                  donutArcs.map(
                    (seg) =>
                      seg.value > 0 && (
                        <circle
                          key={seg.key}
                          cx="90"
                          cy="90"
                          r={radius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="16"
                          strokeDasharray={`${seg.dash} ${circumference}`}
                          strokeDashoffset={seg.offset}
                          transform="rotate(-90 90 90)"
                        />
                      ),
                  )}
                <text x="90" y="86" textAnchor="middle" className="donut-center-num">
                  {donutTotal}
                </text>
                <text x="90" y="105" textAnchor="middle" className="donut-center-sub">
                  tổng thẻ
                </text>
              </svg>
            </div>
            <ul className="donut-legend">
              {donutSegments.map((seg) => (
                <li key={seg.key}>
                  <span className="legend-dot" style={{ background: seg.color }} />
                  <span>{seg.label}</span>
                  <strong>{seg.value}</strong>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {renderAttendancePanels()}

      <div className="bottom-grid">
        <section className="sb-card">
          <div className="sb-card-header">
            <h2>Chỉ số vận hành</h2>
          </div>
          <div className="sb-card-body">
            <div className="progress-item">
              <div className="progress-head">
                <span>Sinh viên hoạt động</span>
                <strong>{activeStudentRate}%</strong>
              </div>
              <div className="sb-progress lg">
                <div
                  className="sb-progress-bar bg-primary"
                  style={{ width: `${activeStudentRate}%` }}
                />
              </div>
            </div>

            <div className="progress-item">
              <div className="progress-head">
                <span>Thẻ đang hoạt động</span>
                <strong>{activeCardRate}%</strong>
              </div>
              <div className="sb-progress lg">
                <div
                  className="sb-progress-bar bg-info"
                  style={{ width: `${activeCardRate}%` }}
                />
              </div>
            </div>

            <div className="progress-item">
              <div className="progress-head">
                <span>Tỷ lệ giao dịch thành công</span>
                <strong>{paymentSuccessRate}%</strong>
              </div>
              <div className="sb-progress lg">
                <div
                  className="sb-progress-bar bg-success"
                  style={{ width: `${paymentSuccessRate}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {renderRecentTransactionsCard()}
      </div>
    </>
  );
}
