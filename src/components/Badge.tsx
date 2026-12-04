import { getStatusLabel } from '../utils/format';

export function Badge({ value }: { value: string }) {
  return <span className={`data-badge badge-${value.toLowerCase()}`}>{getStatusLabel(value)}</span>;
}
