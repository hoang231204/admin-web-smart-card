import { useEffect, useState } from 'react';
import { dismissToast, subscribeToasts, type ToastItem } from '../utils/toast';

export function ToastContainer() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToasts(setItems), []);

  if (items.length === 0) return null;

  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {items.map((item) => {
        const isSuccess = item.type === 'success';
        return (
          <div
            key={item.id}
            className={`toast-popup ${isSuccess ? 'toast-success' : 'toast-error'}`}
            role={isSuccess ? 'status' : 'alert'}
          >
            <span className="toast-icon" aria-hidden="true">
              {isSuccess ? '✓' : '!'}
            </span>
            <div className="toast-body">
              <div className="toast-head">
                <strong className="toast-title">
                  {isSuccess ? 'Thành công' : 'Thất bại'}
                </strong>
              </div>
              <p className="toast-message">{item.message}</p>
            </div>
            <button
              type="button"
              className="toast-close"
              onClick={() => dismissToast(item.id)}
              aria-label="Đóng thông báo"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
