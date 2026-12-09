export function ForbiddenPage({
  sectionLabel,
  requiredPermission,
  onBack,
}: {
  sectionLabel: string;
  requiredPermission?: string;
  onBack: () => void;
}) {
  return (
    <section
      className="panel"
      role="alert"
      style={{
        maxWidth: 560,
        margin: '48px auto',
        padding: '40px 32px',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontSize: 56,
          fontWeight: 800,
          lineHeight: 1,
          color: '#e74a3b',
          letterSpacing: '-0.03em',
          marginBottom: 12,
        }}
      >
        403
      </div>
      <h2 style={{ margin: '0 0 8px', fontSize: 22 }}>403 Forbidden — Không có quyền truy cập</h2>
      <p style={{ color: '#64748b', margin: '0 0 18px', lineHeight: 1.6 }}>
        Tài khoản của bạn không được cấp quyền xem trang <strong>{sectionLabel}</strong>.
        {requiredPermission ? (
          <>
            {' '}
            Quyền yêu cầu: <code className="mono">{requiredPermission}</code>.
          </>
        ) : null}
      </p>
      <button type="button" className="primary-button" onClick={onBack}>
        Quay về Dashboard
      </button>
    </section>
  );
}
