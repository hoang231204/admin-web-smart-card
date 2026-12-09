export function RowActions({
  isLocked = false,
  disabled = false,
  disableLock = false,
  disableDelete = false,
  showLock = true,
  showEdit = true,
  showDelete = true,
  onDetail,
  onLock,
  onEdit,
  onDelete,
}: {
  isLocked?: boolean;
  disabled?: boolean;
  disableLock?: boolean;
  disableDelete?: boolean;
  showLock?: boolean;
  showEdit?: boolean;
  showDelete?: boolean;
  onDetail: () => void;
  onLock?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="row-actions">
      <button type="button" className="act-btn act-detail" disabled={disabled} onClick={onDetail}>
        Chi tiết
      </button>
      {showLock && onLock && (
        <button
          type="button"
          className="act-btn act-lock"
          disabled={disabled || disableLock}
          onClick={onLock}
        >
          {isLocked ? 'Mở khóa' : 'Khóa'}
        </button>
      )}
      {showEdit && onEdit && (
        <button type="button" className="act-btn act-edit" disabled={disabled} onClick={onEdit}>
          Sửa
        </button>
      )}
      {showDelete && onDelete && (
        <button
          type="button"
          className="act-btn act-delete"
          disabled={disabled || disableDelete}
          onClick={onDelete}
        >
          Xóa
        </button>
      )}
    </div>
  );
}
