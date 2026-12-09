import { useState, type FormEvent } from 'react';
import type { Card, Student } from '../types/admin';
import {
  BackendApiError,
  DEFAULT_APPLET_AID,
  createStudentApi,
  issueCardApi,
  notifyApiError,
  notifyApiSuccess,
  updateStudentApi,
  validateJavaCardAid,
} from '../services/api';

type Fields = Pick<
  Student,
  'studentCode' | 'fullName' | 'email' | 'faculty' | 'major' | 'className' | 'academicYear'
>;

const initial: Fields = {
  studentCode: '',
  fullName: '',
  email: '',
  faculty: '',
  major: '',
  className: '',
  academicYear: '2026-2030',
};

const labels: Record<keyof Fields, string> = {
  studentCode: 'Mã sinh viên',
  fullName: 'Họ và tên',
  email: 'Email',
  faculty: 'Khoa',
  major: 'Ngành',
  className: 'Lớp',
  academicYear: 'Niên khóa',
};

export function StudentForm({
  student,
  currentCard,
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
          Object.keys(initial).map((key) => [key, student[key as keyof Fields]]),
        ) as Fields)
      : initial,
  );
  const [issueImmediately, setIssueImmediately] = useState(false);
  const [appletAid, setAppletAid] = useState<string>(
    currentCard?.appletAid ?? DEFAULT_APPLET_AID,
  );
  const [pin, setPin] = useState<string>('1234');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const aidCheck = validateJavaCardAid(appletAid);
  const shouldIssueCard = !student && issueImmediately;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    if (shouldIssueCard) {
      if (!aidCheck.valid) {
        setError(aidCheck.error ?? 'Applet AID không hợp lệ.');
        return;
      }
      if (pin.length < 4 || pin.length > 8) {
        setError('Mã PIN thẻ phải dài từ 4 đến 8 ký tự.');
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      const saved = student
        ? await updateStudentApi(student.studentCode, fields)
        : await createStudentApi(fields);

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
          initialPin: pin,
          appletAid: aidCheck.normalized,
        });
        const msg = `Đã tạo sinh viên ${saved.studentId} và phát hành thẻ ${issued.cardNumber ?? issued.cardId.slice(0, 8).toUpperCase()}.`;
        notifyApiSuccess(msg);
        onSaved(msg);
      } catch (issueErr) {
        notifyApiError(issueErr, `Đã tạo sinh viên ${saved.studentId}, nhưng phát hành thẻ thất bại.`);
        const reason =
          issueErr instanceof BackendApiError
            ? `[${issueErr.code}] ${issueErr.message}`
            : issueErr instanceof Error
              ? issueErr.message
              : 'Lỗi không xác định khi phát hành thẻ.';
        onSaved(
          `Đã tạo sinh viên ${saved.studentId}, nhưng phát hành thẻ qua Backend thất bại: ${reason}`,
        );
      }
    } catch (reason) {
      notifyApiError(reason, 'Không thể lưu sinh viên.');
      setError(reason instanceof Error ? reason.message : 'Không thể lưu sinh viên.');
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
        <p className="form-note">
          Hồ sơ sinh viên được mã hóa AES-256-GCM và lưu vào MySQL qua Backend API.
        </p>
        <form onSubmit={submit} className="student-form">
          {(Object.keys(initial) as (keyof Fields)[]).map((key) => (
            <label key={key}>
              {labels[key]}
              <input
                type={key === 'email' ? 'email' : 'text'}
                required={key === 'studentCode' || key === 'fullName'}
                maxLength={100}
                value={fields[key]}
                readOnly={!!student && key === 'studentCode'}
                placeholder={
                  key === 'studentCode'
                    ? 'SV002'
                    : key === 'email'
                      ? 'nguyenvana@university.edu.vn'
                      : undefined
                }
                onChange={(event) =>
                  setFields((previous) => ({ ...previous, [key]: event.target.value }))
                }
              />
            </label>
          ))}

          {!student && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={issueImmediately}
                onChange={(event) => setIssueImmediately(event.target.checked)}
              />
              <span>
                Phát hành thẻ Java Card ngay qua Backend (tự động cài Applet &amp; sinh khóa ECDSA)
              </span>
            </label>
          )}

          {shouldIssueCard && (
            <>
              <label>
                Applet AID
                <input
                  required
                  maxLength={32}
                  value={appletAid}
                  onChange={(event) => setAppletAid(event.target.value)}
                  placeholder="A00000000101"
                />
                {!aidCheck.valid && <small style={{ color: '#dc2626' }}>{aidCheck.error}</small>}
              </label>
              <label>
                Mã PIN khởi tạo thẻ (4–8 ký tự, mặc định 1234)
                <input
                  type="password"
                  required
                  minLength={4}
                  maxLength={8}
                  value={pin}
                  onChange={(event) => setPin(event.target.value)}
                  placeholder="1234"
                />
              </label>
            </>
          )}

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="refresh" onClick={onClose}>
              Hủy
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={saving || (shouldIssueCard && !aidCheck.valid)}
            >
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
    </div>
  );
}
