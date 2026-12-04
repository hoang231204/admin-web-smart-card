export function Pager({
  page,
  pages,
  total,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (value: number) => void;
}) {
  return (
    <div className="pager">
      <span>
        {total} kết quả · Trang {page}/{pages}
      </span>
      <div>
        <button type="button" disabled={page === 1} onClick={() => onPage(page - 1)}>
          Trước
        </button>
        <button type="button" disabled={page === pages} onClick={() => onPage(page + 1)}>
          Sau
        </button>
      </div>
    </div>
  );
}
