import { getStatusLabel } from '../utils/format';

export function Badge({ value, label }: { value: string; label?: string }) {
  return (
    <span className={`data-badge badge-${value.toLowerCase()}`}>
      {label ?? getStatusLabel(value)}
    </span>
  );
}
