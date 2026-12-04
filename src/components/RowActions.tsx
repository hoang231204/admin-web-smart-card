export function RowActions({
  isLocked = false,
  disabled = false,
  disableLock = false,
  disableDelete = false,
  onDetail,
  onLock,
  onEdit,
  onDelete,
}: {
  isLocked?: boolean;
  disabled?: boolean;
  disableLock?: boolean;
  disableDelete?: boolean;
  onDetail: () => void;
  onLock: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="row-actions">
      <button type="button" className="act-btn act-detail" disabled={disabled} onClick={onDetail}>
        Chi tiết
      </button>
      <button
        type="button"
        className="act-btn act-lock"
        disabled={disabled || disableLock}
        onClick={onLock}
      >
        {isLocked ? 'Mở khóa' : 'Khóa'}
      </button>
      <button type="button" className="act-btn act-edit" disabled={disabled} onClick={onEdit}>
        Sửa
      </button>
      <button
        type="button"
        className="act-btn act-delete"
        disabled={disabled || disableDelete}
        onClick={onDelete}
      >
        Xóa
      </button>
    </div>
  );
}
