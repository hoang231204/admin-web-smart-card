import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Card, FacultyItem, Student } from '../types/admin';
import {
  createStudentApi,
  issueCardApi,
  listFacultiesApi,
  notifyApiError,
  notifyApiSuccess,
  resetStudentPasswordApi,
  updateStudentApi,
} from '../services/api';
import { compressStudentPhotoToJpeg, MAX_CARD_PHOTO_BYTES } from '../utils/image-compress';

type Fields = Pick<
  Student,
  | 'studentCode'
  | 'fullName'
  | 'dateOfBirth'
  | 'email'
  | 'phone'
  | 'hometown'
  | 'permanentAddress'
  | 'fatherName'
  | 'fatherPhone'
  | 'motherName'
  | 'motherPhone'
  | 'faculty'
  | 'major'
  | 'className'
  | 'academicYear'
>;

const initial: Fields = {
  studentCode: '',
  fullName: '',
  dateOfBirth: '',
  email: '',
  phone: '',
  hometown: '',
  permanentAddress: '',
  fatherName: '',
  fatherPhone: '',
  motherName: '',
  motherPhone: '',
  faculty: '',
  major: '',
  className: '',
  academicYear: '2026-2030',
};

const TEXT_FIELDS: {
  key: keyof Fields;
  label: string;
  type?: string;
  required?: boolean;
  maxLength?: number;
}[] = [
    { key: 'fullName', label: 'Họ và tên', required: true },
    { key: 'dateOfBirth', label: 'Ngày sinh', type: 'date', required: true },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'phone', label: 'Số điện thoại', type: 'tel', maxLength: 20 },
    { key: 'hometown', label: 'Quê quán', maxLength: 200 },
    { key: 'permanentAddress', label: 'Nơi thường trú', maxLength: 255 },
    { key: 'fatherName', label: 'Họ tên bố' },
    { key: 'fatherPhone', label: 'Số điện thoại bố', type: 'tel', maxLength: 20 },
    { key: 'motherName', label: 'Họ tên mẹ' },
    { key: 'motherPhone', label: 'Số điện thoại mẹ', type: 'tel', maxLength: 20 },
  ];

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function StudentForm({
  student,
  onClose,
  onSaved,
}: {
  student?: Student;
  currentCard?: Card;
  onClose: () => void;
  onSaved: (notice?: string) => void;
}) {
  const [fields, setFields] = useState<Fields>(() =>
    student
      ? (Object.fromEntries(
        Object.keys(initial).map((key) => [key, student[key as keyof Fields] ?? '']),
      ) as Fields)
      : initial,
  );
  const [faculties, setFaculties] = useState<FacultyItem[]>([]);
  const [photoBase64, setPhotoBase64] = useState<string | null>(student?.photoBase64 ?? null);
  const [photoBytes, setPhotoBytes] = useState<number>(() =>
    student?.photoBase64 ? estimateBase64Bytes(student.photoBase64) : 0,
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [issueImmediately, setIssueImmediately] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof Fields, string>>>({});

  function clearFieldError(...keys: (keyof Fields)[]) {
    setFieldErrors((prev) => {
      if (!keys.some((k) => prev[k])) return prev;
      const next = { ...prev };
      for (const k of keys) delete next[k];
      return next;
    });
  }

  function validateForm(): boolean {
    const nextErrors: Partial<Record<keyof Fields, string>> = {};
    const fullName = fields.fullName.trim();
    if (!fullName) {
      nextErrors.fullName = '* Không được để trống';
    } else if (fullName.length < 2) {
      nextErrors.fullName = '* Tối thiểu 2 ký tự';
    }

    if (!fields.dateOfBirth.trim()) {
      nextErrors.dateOfBirth = '* Không được để trống';
    }

    const email = fields.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.email = '* Email không đúng định dạng';
    }

    const phone = fields.phone.trim();
    if (phone && !/^[0-9+\-\s().]{8,20}$/.test(phone)) {
      nextErrors.phone = '* Số điện thoại không đúng định dạng';
    }

    const selectMissingMsg = faculties.length > 0 ? '* Chưa được chọn' : '* Không được để trống';
    if (!fields.faculty.trim()) {
      nextErrors.faculty = selectMissingMsg;
    }
    if (!fields.major.trim()) {
      nextErrors.major = selectMissingMsg;
    }
    if (!fields.className.trim()) {
      nextErrors.className = selectMissingMsg;
    }
    if (!fields.academicYear.trim()) {
      nextErrors.academicYear = '* Không được để trống';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  // Reset student login password modal
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!student || pwdSaving) return;
    const trimmed = newPassword.trim();
    if (trimmed.length < 6) {
      setPwdError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (trimmed !== confirmPassword.trim()) {
      setPwdError('Mật khẩu nhập lại không khớp.');
      return;
    }
    setPwdSaving(true);
    setPwdError('');
    try {
      await resetStudentPasswordApi(student.studentCode, trimmed);
      notifyApiSuccess(`Đã đổi mật khẩu đăng nhập app cho sinh viên ${student.fullName}.`);
      setPwdModalOpen(false);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      notifyApiError(err);
    } finally {
      setPwdSaving(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    listFacultiesApi({ status: 'ACTIVE' }, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setFaculties(list);
        }
      })
      .catch(() => {
        // ignore if faculties endpoint unavailable
      });
    return () => controller.abort();
  }, []);

  const selectedFaculty = useMemo(
    () =>
      faculties.find(
        (f) => f.name === fields.faculty || f.code === fields.faculty.toUpperCase(),
      ) ?? null,
    [faculties, fields.faculty],
  );

  const majorOptions = useMemo(() => selectedFaculty?.majors ?? [], [selectedFaculty]);

  const selectedMajor = useMemo(
    () => majorOptions.find((m) => m.name === fields.major) ?? null,
    [majorOptions, fields.major],
  );

  const classOptions = useMemo(() => selectedMajor?.classes ?? [], [selectedMajor]);

  const shouldIssueCard = !student && issueImmediately;

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    try {
      const compressed = await compressStudentPhotoToJpeg(file);
      setPhotoBase64(compressed.base64);
      setPhotoBytes(compressed.byteLength);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý ảnh thẻ.');
    } finally {
      setPhotoBusy(false);
      event.target.value = '';
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || photoBusy) return;
    if (!validateForm()) return;

    setSaving(true);
    setError('');
    try {
      const saved = student
        ? await updateStudentApi(student.studentCode, {
          ...fields,
          photoBase64,
        })
        : await createStudentApi({
          ...fields,
          studentCode: undefined,
          facultyCode: selectedFaculty?.code,
          photoBase64,
        });

      if (!shouldIssueCard) {
        const msg = student
          ? `Đã cập nhật sinh viên ${saved.studentId}.`
          : `Đã tạo sinh viên ${saved.studentId} & ví (0 ₫).`;
        notifyApiSuccess(msg);
        onSaved(msg);
        return;
      }

      try {
        const issued = await issueCardApi({
          studentId: saved.studentId,
        });
        const msg = `Đã tạo sinh viên ${saved.studentId} và phát hành thẻ ${issued.cardNumber ?? issued.cardId.slice(0, 8).toUpperCase()} (AID ${issued.appletAid}, PIN mặc định 123456).`;
        notifyApiSuccess(msg);
        onSaved(msg);
      } catch (issueErr) {
        notifyApiError(issueErr);
        onSaved();
      }
    } catch (reason) {
      notifyApiError(reason);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="detail-backdrop" onClick={onClose}>
      <section
        className="detail-panel form-panel"
        role="dialog"
        aria-modal="true"
        aria-label={student ? 'Sửa sinh viên' : 'Tạo sinh viên'}
        onClick={(event) => event.stopPropagation()}
      >
        <button className="close-detail" type="button" onClick={onClose} aria-label="Đóng biểu mẫu">
          ×
        </button>
        <span className="eyebrow">QUẢN LÝ SINH VIÊN</span>
        <h2>{student ? 'Sửa thông tin sinh viên' : 'Thêm sinh viên'}</h2>

        <form onSubmit={submit} className="student-form" noValidate>
          <div className="photo-upload-card">
            <label className="photo-preview-box" title="Nhấn để chọn ảnh thẻ sinh viên">
              <input
                type="file"
                className="sr-only-input"
                accept="image/jpeg,image/png,image/webp"
                disabled={photoBusy || saving}
                onChange={handlePhotoChange}
              />
              {photoBase64 ? (
                <img src={`data:image/jpeg;base64,${photoBase64}`} alt="Ảnh thẻ sinh viên" />
              ) : (
                <span className="photo-preview-empty">Chưa có ảnh</span>
              )}
            </label>
            <div className="photo-upload-info">
              <div className="photo-upload-title">
                <span>Ảnh thẻ sinh viên</span>
              </div>
              <div className="photo-upload-actions">
                <label className={`photo-file-btn ${photoBusy || saving ? 'disabled' : ''}`}>
                  <input
                    type="file"
                    className="sr-only-input"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={photoBusy || saving}
                    onChange={handlePhotoChange}
                  />
                  {photoBusy ? 'Đang xử lý…' : photoBase64 ? 'Đổi ảnh' : 'Chọn ảnh từ máy'}
                </label>
                {photoBase64 && (
                  <button
                    type="button"
                    className="photo-remove-btn"
                    disabled={photoBusy || saving}
                    onClick={() => {
                      setPhotoBase64(null);
                      setPhotoBytes(0);
                    }}
                  >
                    Xóa ảnh
                  </button>
                )}
              </div>
              <small
                className={`photo-upload-hint ${photoBase64 && !photoBusy ? 'compressed' : ''}`}
              >
                {photoBusy
                  ? 'Đang tự động nén ảnh…'
                  : photoBase64
                    ? `Đã nén thành công: ${(photoBytes / 1024).toFixed(1)} KB / ${(MAX_CARD_PHOTO_BYTES / 1024).toFixed(0)} KB`
                    : ''}
              </small>
            </div>
          </div>

          {student ? (
            <label>
              Mã sinh viên
              <input value={fields.studentCode} readOnly />
            </label>
          ) : (
            <p className="form-note" style={{ marginTop: 0 }}>
              Mã sinh viên được tạo tự động
            </p>
          )}

          {TEXT_FIELDS.map((item) => (
            <label key={item.key}>
              {item.label}
              <input
                type={item.type ?? 'text'}
                required={item.required}
                maxLength={item.maxLength ?? 100}
                value={fields[item.key]}
                style={fieldErrors[item.key] ? { borderColor: '#dc2626' } : undefined}
                onChange={(event) => {
                  setFields((previous) => ({ ...previous, [item.key]: event.target.value }));
                  clearFieldError(item.key);
                }}
              />
              {fieldErrors[item.key] && (
                <span
                  role="alert"
                  style={{ color: '#dc2626', fontSize: 12, fontWeight: 500, marginTop: 2 }}
                >
                  {fieldErrors[item.key]}
                </span>
              )}
            </label>
          ))}

          {/* Cascading Faculty -> Major -> Class selects */}
          <label>
            Khoa
            {faculties.length > 0 ? (
              <select
                value={fields.faculty}
                style={fieldErrors.faculty ? { borderColor: '#dc2626' } : undefined}
                onChange={(event) => {
                  const nextFaculty = event.target.value;
                  setFields((previous) => ({
                    ...previous,
                    faculty: nextFaculty,
                    major: '',
                    className: '',
                  }));
                  clearFieldError('faculty', 'major', 'className');
                }}
              >
                <option value="">-- Chọn khoa --</option>
                {fields.faculty && !faculties.some((f) => f.name === fields.faculty) && (
                  <option value={fields.faculty}>{fields.faculty}</option>
                )}
                {faculties.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name} ({f.code})
                  </option>
                ))}
              </select>
            ) : (
              <input
                maxLength={100}
                value={fields.faculty}
                style={fieldErrors.faculty ? { borderColor: '#dc2626' } : undefined}
                onChange={(event) => {
                  setFields((previous) => ({ ...previous, faculty: event.target.value }));
                  clearFieldError('faculty');
                }}
              />
            )}
            {fieldErrors.faculty && (
              <span
                role="alert"
                style={{ color: '#dc2626', fontSize: 12, fontWeight: 500, marginTop: 2 }}
              >
                {fieldErrors.faculty}
              </span>
            )}
          </label>

          <label>
            Ngành
            {faculties.length > 0 ? (
              <select
                value={fields.major}
                disabled={!selectedFaculty && !fields.major}
                style={fieldErrors.major ? { borderColor: '#dc2626' } : undefined}
                onChange={(event) => {
                  const nextMajor = event.target.value;
                  setFields((previous) => ({
                    ...previous,
                    major: nextMajor,
                    className: '',
                  }));
                  clearFieldError('major', 'className');
                }}
              >
                <option value="">
                  {selectedFaculty ? '-- Chọn ngành --' : '-- Vui lòng chọn khoa trước --'}
                </option>
                {fields.major && !majorOptions.some((m) => m.name === fields.major) && (
                  <option value={fields.major}>{fields.major}</option>
                )}
                {majorOptions.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                maxLength={100}
                value={fields.major}
                style={fieldErrors.major ? { borderColor: '#dc2626' } : undefined}
                onChange={(event) => {
                  setFields((previous) => ({ ...previous, major: event.target.value }));
                  clearFieldError('major');
                }}
              />
            )}
            {fieldErrors.major && (
              <span
                role="alert"
                style={{ color: '#dc2626', fontSize: 12, fontWeight: 500, marginTop: 2 }}
              >
                {fieldErrors.major}
              </span>
            )}
          </label>

          <label>
            Lớp
            {faculties.length > 0 ? (
              <select
                value={fields.className}
                disabled={!selectedMajor && !fields.className}
                style={fieldErrors.className ? { borderColor: '#dc2626' } : undefined}
                onChange={(event) => {
                  setFields((previous) => ({ ...previous, className: event.target.value }));
                  clearFieldError('className');
                }}
              >
                <option value="">
                  {selectedMajor ? '-- Chọn lớp --' : '-- Vui lòng chọn ngành trước --'}
                </option>
                {fields.className && !classOptions.some((c) => c.name === fields.className) && (
                  <option value={fields.className}>{fields.className}</option>
                )}
                {classOptions.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                maxLength={100}
                value={fields.className}
                style={fieldErrors.className ? { borderColor: '#dc2626' } : undefined}
                onChange={(event) => {
                  setFields((previous) => ({ ...previous, className: event.target.value }));
                  clearFieldError('className');
                }}
              />
            )}
            {fieldErrors.className && (
              <span
                role="alert"
                style={{ color: '#dc2626', fontSize: 12, fontWeight: 500, marginTop: 2 }}
              >
                {fieldErrors.className}
              </span>
            )}
          </label>

          <label>
            Niên khóa
            <input
              type="text"
              maxLength={32}
              value={fields.academicYear}
              style={fieldErrors.academicYear ? { borderColor: '#dc2626' } : undefined}
              onChange={(event) => {
                setFields((previous) => ({ ...previous, academicYear: event.target.value }));
                clearFieldError('academicYear');
              }}
              placeholder="VD: 2026-2030"
            />
            {fieldErrors.academicYear && (
              <span
                role="alert"
                style={{ color: '#dc2626', fontSize: 12, fontWeight: 500, marginTop: 2 }}
              >
                {fieldErrors.academicYear}
              </span>
            )}
          </label>

          {!student && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={issueImmediately}
                onChange={(event) => setIssueImmediately(event.target.checked)}
              />
              <span>Phát hành thẻ</span>
            </label>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            {student && (
              <button
                type="button"
                className="refresh"
                style={{ marginRight: 'auto', color: '#1d4ed8', borderColor: '#bfdbfe' }}
                onClick={() => {
                  setNewPassword('');
                  setConfirmPassword('');
                  setPwdError('');
                  setPwdModalOpen(true);
                }}
              >
                Đổi mật khẩu
              </button>
            )}
            <button type="button" className="refresh" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="primary-button" disabled={saving || photoBusy}>
              {saving
                ? 'Đang lưu…'
                : shouldIssueCard
                  ? 'Tạo SV & Phát hành thẻ'
                  : student
                    ? 'Lưu thay đổi'
                    : 'Tạo sinh viên'}
            </button>
          </div>
        </form>
      </section>

      {pwdModalOpen && student && (
        <div
          className="detail-backdrop"
          style={{ zIndex: 1100 }}
          onClick={() => !pwdSaving && setPwdModalOpen(false)}
        >
          <section
            className="detail-panel form-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Đổi mật khẩu sinh viên"
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close-detail"
              type="button"
              disabled={pwdSaving}
              onClick={() => setPwdModalOpen(false)}
              aria-label="Đóng"
            >
              ×
            </button>
            <span className="eyebrow">TÀI KHOẢN ĐĂNG NHẬP APP</span>
            <h2>Đổi mật khẩu sinh viên</h2>
            <p className="muted" style={{ marginTop: 0, marginBottom: 14, fontSize: 13.5 }}>
              Đặt lại mật khẩu đăng nhập ứng dụng cho{' '}
              <strong>
                {student.fullName} ({student.studentCode})
              </strong>
              .
            </p>
            <form onSubmit={handleResetPassword} className="student-form">
              <label>
                Mật khẩu mới
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={100}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (pwdError) setPwdError('');
                  }}
                  placeholder="Tối thiểu 6 ký tự"
                  autoFocus
                />
              </label>
              <label>
                Nhập lại mật khẩu mới
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={100}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (pwdError) setPwdError('');
                  }}
                  placeholder="Nhập lại mật khẩu mới"
                />
              </label>
              {pwdError && (
                <p className="form-error" role="alert">
                  {pwdError}
                </p>
              )}
              <div className="form-actions">
                <button
                  type="button"
                  className="refresh"
                  disabled={pwdSaving}
                  onClick={() => setPwdModalOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={pwdSaving}>
                  {pwdSaving ? 'Đang đổi…' : 'Xác nhận đổi mật khẩu'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
