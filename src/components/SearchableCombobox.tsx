import { useEffect, useMemo, useRef, useState } from 'react';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  searchText?: string;
}

function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function SearchableCombobox({
  label,
  placeholder,
  emptySelectedText,
  options,
  value,
  onChange,
  allowClear = true,
  disabled = false,
  maxVisible = 10,
}: {
  label: string;
  placeholder: string;
  emptySelectedText?: string;
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  allowClear?: boolean;
  disabled?: boolean;
  maxVisible?: number;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const matchedOptions = useMemo(() => {
    const q = normalizeVietnamese(query);
    if (!q) return options;
    return options.filter((opt) => {
      const haystack = normalizeVietnamese(
        opt.searchText ?? `${opt.label} ${opt.sublabel ?? ''}`,
      );
      return haystack.includes(q);
    });
  }, [options, query]);

  const visibleOptions = matchedOptions.slice(0, maxVisible);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function selectOption(nextValue: string) {
    onChange(nextValue);
    setQuery('');
    setOpen(false);
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'grid', gap: 6 }}>
      <span
        style={{
          fontSize: 13,
          fontWeight: 600,
          color: 'var(--sb-text-muted, #64748b)',
        }}
      >
        {label}
      </span>

      {selectedOption && !open ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '8px 12px',
            border: '1px solid var(--sb-primary, #4e73df)',
            borderRadius: 8,
            background: '#eff6ff',
            minHeight: 40,
          }}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen(true)}
            style={{
              flex: 1,
              textAlign: 'left',
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: disabled ? 'default' : 'pointer',
              display: 'flex',
              alignItems: 'baseline',
              gap: 8,
              color: '#1e293b',
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            <span>{selectedOption.label}</span>
            {selectedOption.sublabel && (
              <span style={{ fontSize: 12.5, color: '#475569', fontWeight: 500 }}>
                {selectedOption.sublabel}
              </span>
            )}
          </button>
          {allowClear && !disabled && (
            <button
              type="button"
              onClick={() => selectOption('')}
              title="Bỏ chọn"
              aria-label="Bỏ chọn"
              style={{
                border: 'none',
                background: '#dbeafe',
                color: '#1d4ed8',
                borderRadius: 999,
                width: 24,
                height: 24,
                cursor: 'pointer',
                fontWeight: 700,
                lineHeight: '22px',
                textAlign: 'center',
                flexShrink: 0,
              }}
            >
              ×
            </button>
          )}
        </div>
      ) : (
        <input
          type="text"
          disabled={disabled}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            } else if (e.key === 'Enter' && open && visibleOptions.length > 0) {
              e.preventDefault();
              selectOption(visibleOptions[0].value);
            }
          }}
          placeholder={
            selectedOption
              ? `${selectedOption.label} (gõ để tìm lại…)`
              : placeholder
          }
          autoComplete="off"
        />
      )}

      {!selectedOption && !open && emptySelectedText && (
        <span style={{ fontSize: 12, color: '#64748b', marginTop: -2 }}>
          Đang chọn: <strong>{emptySelectedText}</strong>
        </span>
      )}

      {open && !disabled && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            marginTop: 4,
            background: '#ffffff',
            border: '1px solid var(--sb-border, #e2e8f0)',
            borderRadius: 10,
            boxShadow: '0 10px 24px rgba(15, 23, 42, 0.14)',
            maxHeight: 240,
            overflowY: 'auto',
            zIndex: 50,
          }}
        >
          {allowClear && emptySelectedText && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                selectOption('');
              }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '9px 12px',
                border: 'none',
                borderBottom: '1px solid #f1f5f9',
                background: value === '' ? '#f8fafc' : '#ffffff',
                cursor: 'pointer',
                fontSize: 13.5,
                color: '#475569',
                fontStyle: 'italic',
              }}
            >
              {emptySelectedText}
            </button>
          )}

          {visibleOptions.length === 0 ? (
            <div style={{ padding: '12px', fontSize: 13, color: '#64748b', textAlign: 'center' }}>
              Không tìm thấy kết quả phù hợp.
            </div>
          ) : (
            visibleOptions.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectOption(opt.value);
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '9px 12px',
                    border: 'none',
                    borderBottom: '1px solid #f8fafc',
                    background: isSelected ? '#eff6ff' : '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13.5,
                  }}
                >
                  <span style={{ fontWeight: isSelected ? 700 : 500, color: '#1e293b' }}>
                    {opt.label}
                  </span>
                  {opt.sublabel && (
                    <span className="mono" style={{ fontSize: 12, color: '#64748b' }}>
                      {opt.sublabel}
                    </span>
                  )}
                </button>
              );
            })
          )}

          {matchedOptions.length > maxVisible && (
            <div
              style={{
                padding: '7px 12px',
                fontSize: 12,
                color: '#64748b',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                textAlign: 'center',
              }}
            >
              Hiển thị {maxVisible} / {matchedOptions.length} kết quả — gõ thêm để lọc chính xác hơn
            </div>
          )}
        </div>
      )}
    </div>
  );
}
