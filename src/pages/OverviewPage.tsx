import type { AdminDashboardData, Student } from '../types/admin';
import { formatDate, formatMoney, getStatusLabel, safeBigInt } from '../utils/format';
import { CardIcon, StudentsIcon, TransactionsIcon, WalletIcon } from '../components/Icons';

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
}: {
  data: AdminDashboardData;
  studentsById: Map<string, Student>;
}) {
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

  const totalBalance = data.wallets
    .reduce((sum, wallet) => sum + safeBigInt(wallet.balance), BigInt(0))
    .toString();

  // 7-day area chart data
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

  // Donut chart segments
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

      <div className="charts-grid">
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
                          strokeDasharray={`${Math.max(0, seg.dash - 2)} ${circumference}`}
                          strokeDashoffset={seg.offset}
                          transform="rotate(-90 90 90)"
                        >
                          <title>
                            {seg.label}: {seg.value}
                          </title>
                        </circle>
                      ),
                  )}
              </svg>
              <div className="donut-center">
                <strong>{donutTotal}</strong>
                <span>Tổng thẻ</span>
              </div>
            </div>
            <div className="donut-legend">
              {donutSegments.map((seg) => (
                <span key={seg.key} className="donut-legend-item">
                  <i style={{ background: seg.color }} />
                  {seg.label} ({seg.value})
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="bottom-grid">
        <section className="sb-card">
          <div className="sb-card-header">
            <h2>Giao dịch gần đây</h2>
          </div>
          <div className="sb-card-body">
            {data.transactions.length === 0 ? (
              <p className="muted">Chưa có giao dịch nào.</p>
            ) : (
              data.transactions.slice(0, 6).map((item) => (
                <div className="activity-row" key={item.id}>
                  <div>
                    <strong>
                      {getStatusLabel(item.type)} · {studentsById.get(item.studentId)?.fullName}
                    </strong>
                    <small>
                      {item.description} · {formatDate(item.createdAt)}
                    </small>
                  </div>
                  <span className={item.direction === 'CREDIT' ? 'text-success' : 'text-danger'}>
                    {item.direction === 'CREDIT' ? '+' : '−'}
                    {formatMoney(item.amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="sb-card">
          <div className="sb-card-header">
            <h2>Chỉ số vận hành</h2>
          </div>
          <div className="sb-card-body">
            <div className="progress-item">
              <div className="progress-item-head">
                <span>Sinh viên đang hoạt động</span>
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
              <div className="progress-item-head">
                <span>Tỷ lệ thẻ đã kích hoạt</span>
                <strong>{activeCardRate}%</strong>
              </div>
              <div className="sb-progress lg">
                <div
                  className="sb-progress-bar bg-success"
                  style={{ width: `${activeCardRate}%` }}
                />
              </div>
            </div>

            <div className="progress-item" style={{ marginBottom: 0 }}>
              <div className="progress-item-head">
                <span>Tỷ lệ giao dịch thành công</span>
                <strong>{paymentSuccessRate}%</strong>
              </div>
              <div className="sb-progress lg">
                <div
                  className="sb-progress-bar bg-info"
                  style={{ width: `${paymentSuccessRate}%` }}
                />
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
