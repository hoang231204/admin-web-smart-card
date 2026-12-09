export function Pager({
  page,
  pages,
  total,
  from,
  to,
  perPage,
  perPageOptions = [10, 25, 50],
  onPage,
  onPerPageChange,
}: {
  page: number;
  pages: number;
  total: number;
  from?: number;
  to?: number;
  perPage?: number;
  perPageOptions?: number[];
  onPage: (value: number) => void;
  onPerPageChange?: (value: number) => void;
}) {
  const safePages = Math.max(1, pages);
  const summary =
    from !== undefined && to !== undefined && total > 0
      ? `Hiển thị ${from}–${to} / ${total} kết quả · Trang ${page}/${safePages}`
      : `${total} kết quả · Trang ${page}/${safePages}`;

  return (
    <div className="pager">
      <span>{summary}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {perPage !== undefined && onPerPageChange && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <span>Hiển thị</span>
            <select
              value={perPage}
              onChange={(e) => onPerPageChange(Number(e.target.value))}
              aria-label="Số dòng mỗi trang"
            >
              {perPageOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / trang
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Trước
        </button>
        <button type="button" disabled={page >= safePages} onClick={() => onPage(page + 1)}>
          Sau
        </button>
      </div>
    </div>
  );
}
