import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { Card, Student } from '../types/admin';
import {
  BackendApiError,
  createStudentApi,
  issueCardApi,
  notifyApiError,
  notifyApiSuccess,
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
  | 'motherName'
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
  motherName: '',
  faculty: '',
  major: '',
  className: '',
  academicYear: '2026-2030',
};

const labels: Record<keyof Fields, string> = {
  studentCode: 'Mã sinh viên',
  fullName: 'Họ và tên',
  dateOfBirth: 'Ngày sinh',
  email: 'Email',
  phone: 'Số điện thoại',
  hometown: 'Quê quán',
  permanentAddress: 'Nơi thường trú',
  fatherName: 'Họ tên bố',
  motherName: 'Họ tên mẹ',
  faculty: 'Khoa',
  major: 'Ngành',
  className: 'Lớp',
  academicYear: 'Niên khóa',
};

const maxLengths: Partial<Record<keyof Fields, number>> = {
  phone: 20,
  hometown: 200,
  permanentAddress: 255,
};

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
  const [photoBase64, setPhotoBase64] = useState<string | null>(student?.photoBase64 ?? null);
  const [photoBytes, setPhotoBytes] = useState<number>(() =>
    student?.photoBase64 ? estimateBase64Bytes(student.photoBase64) : 0,
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [issueImmediately, setIssueImmediately] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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

    setSaving(true);
    setError('');
    try {
      const payload = {
        ...fields,
        photoBase64,
      };
      const saved = student
        ? await updateStudentApi(student.studentCode, payload)
        : await createStudentApi(payload);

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
        {/* <p className="form-note">
          Hồ sơ sinh viên được mã hóa AES-256-GCM; ảnh thẻ tự động nén JPEG ≤ 15 KB để ghi trực tiếp
          xuống Java Card khi phát hành thẻ.
        </p> */}
        <form onSubmit={submit} className="student-form">
          <div className="photo-upload-card">
            <label
              className="photo-preview-box"
              title="Nhấn để chọn ảnh thẻ sinh viên"
            >
              <input
                type="file"
                className="sr-only-input"
                accept="image/jpeg,image/png,image/webp"
                disabled={photoBusy || saving}
                onChange={handlePhotoChange}
              />
              {photoBase64 ? (
                <img
                  src={`data:image/jpeg;base64,${photoBase64}`}
                  alt="Ảnh thẻ sinh viên"
                />
              ) : (
                <span className="photo-preview-empty">Chưa có ảnh</span>
              )}
            </label>
            <div className="photo-upload-info">
              <div className="photo-upload-title">
                <span>Ảnh thẻ sinh viên</span>
                {/* <span className="photo-upload-badge">JPEG ≤ 15 KB</span> */}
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
              <small className={`photo-upload-hint ${photoBase64 && !photoBusy ? 'compressed' : ''}`}>
                {photoBusy
                  ? 'Đang tự động nén ảnh…'
                  : photoBase64
                    ? `Đã nén thành công: ${(photoBytes / 1024).toFixed(1)} KB / ${(MAX_CARD_PHOTO_BYTES / 1024).toFixed(0)} KB`
                    : ''}
              </small>
            </div>
          </div>

          {(Object.keys(initial) as (keyof Fields)[]).map((key) => (
            <label key={key}>
              {labels[key]}
              <input
                type={
                  key === 'email'
                    ? 'email'
                    : key === 'phone'
                      ? 'tel'
                      : key === 'dateOfBirth'
                        ? 'date'
                        : 'text'
                }
                required={key === 'studentCode' || key === 'fullName' || key === 'dateOfBirth'}
                maxLength={maxLengths[key] ?? 100}
                value={fields[key]}
                readOnly={!!student && key === 'studentCode'}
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
                Phát hành thẻ
              </span>
            </label>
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
              disabled={saving || photoBusy}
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
