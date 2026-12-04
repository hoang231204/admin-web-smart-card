import type { ReactNode } from 'react';

export function DataTable({
  headings,
  rows,
  rowKeys,
  selectedIds,
  selectable = false,
  empty,
}: {
  headings: ReactNode[];
  rows: ReactNode[][];
  rowKeys?: string[];
  selectedIds?: Set<string>;
  selectable?: boolean;
  empty: string;
}) {
  if (!rows.length) return <div className="table-empty">{empty}</div>;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {headings.map((heading, idx) => (
              <th key={idx} className={selectable && idx === 0 ? 'col-check' : undefined}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const key = rowKeys?.[index] ?? String(index);
            const isSelected = selectedIds?.has(key) ?? false;
            return (
              <tr key={key} className={isSelected ? 'row-selected' : undefined}>
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={selectable && cellIndex === 0 ? 'col-check' : undefined}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
