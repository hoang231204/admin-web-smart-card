export type BulkAction = '' | 'DELETE' | 'LOCK';

export function BulkActionBar({
  selectedCount,
  action,
  busy,
  onActionChange,
  onApply,
  onClear,
}: {
  selectedCount: number;
  action: BulkAction;
  busy: boolean;
  onActionChange: (next: BulkAction) => void;
  onApply: () => void;
  onClear: () => void;
}) {
  return (
    <div className="bulk-bar">
      <div className="bulk-bar-left">
        <select
          aria-label="Thao tác hàng loạt"
          className="bulk-select"
          value={action}
          disabled={busy}
          onChange={(e) => onActionChange(e.target.value as BulkAction)}
        >
          <option value="">-- Thao tác --</option>
          <option value="DELETE">Xóa nhiều mục đã chọn</option>
          <option value="LOCK">Khóa nhiều mục đã chọn</option>
        </select>
        <button
          type="button"
          className={action === 'DELETE' ? 'danger-button' : 'primary-button'}
          disabled={busy || !action || selectedCount === 0}
          onClick={onApply}
        >
          {busy ? 'Đang xử lý…' : 'Áp dụng'}
        </button>
      </div>
      {selectedCount > 0 && (
        <div className="bulk-bar-right">
          <span className="bulk-count">Đã chọn {selectedCount} mục</span>
          <button type="button" className="row-action" onClick={onClear} disabled={busy}>
            Bỏ chọn
          </button>
        </div>
      )}
    </div>
  );
}
