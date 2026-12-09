export type ToastType = 'success' | 'error';

export interface ToastItem {
  id: number;
  type: ToastType;
  status?: number | string;
  message: string;
}

type ToastListener = (toasts: ToastItem[]) => void;

let nextToastId = 1;
let toasts: ToastItem[] = [];
const listeners = new Set<ToastListener>();
const timers = new Map<number, number>();

function emit() {
  const snapshot = [...toasts];
  listeners.forEach((listener) => listener(snapshot));
}

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    timers.delete(id);
  }
  toasts = toasts.filter((item) => item.id !== id);
  emit();
}

export function pushToast(input: {
  type: ToastType;
  status?: number | string;
  message: string;
  durationMs?: number;
}): number {
  const id = nextToastId++;
  const item: ToastItem = {
    id,
    type: input.type,
    status: input.status,
    message: input.message,
  };

  toasts = [item, ...toasts].slice(0, 5);
  emit();

  const duration = input.durationMs ?? (input.type === 'error' ? 5500 : 4000);
  if (duration > 0) {
    const timer = window.setTimeout(() => {
      dismissToast(id);
    }, duration);
    timers.set(id, timer);
  }

  return id;
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener);
  listener([...toasts]);
  return () => {
    listeners.delete(listener);
  };
}
