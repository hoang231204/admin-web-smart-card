import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Card, FacultyItem, Student } from '../types/admin';
import {
  createStudentApi,
  issueCardApi,
  listFacultiesApi,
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
  { key: 'motherName', label: 'Họ tên mẹ' },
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

  const autoStudentCodePreview = useMemo(() => {
    const code = selectedFaculty?.code || 'SV';
    const yearMatch = fields.academicYear.match(/\b(20\d{2})\b/);
    const year2 = yearMatch ? yearMatch[1].slice(-2) : String(new Date().getFullYear()).slice(-2);
    return `${code}${year2}xxx`;
  }, [selectedFaculty, fields.academicYear]);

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

        <form onSubmit={submit} className="student-form">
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
              Mã sinh viên tự động sinh theo Khoa + Niên khóa:{' '}
              <strong className="mono">{autoStudentCodePreview}</strong>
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
                onChange={(event) =>
                  setFields((previous) => ({ ...previous, [item.key]: event.target.value }))
                }
              />
            </label>
          ))}

          {/* Cascading Faculty -> Major -> Class selects */}
          <label>
            Khoa
            {faculties.length > 0 ? (
              <select
                value={fields.faculty}
                onChange={(event) => {
                  const nextFaculty = event.target.value;
                  setFields((previous) => ({
                    ...previous,
                    faculty: nextFaculty,
                    major: '',
                    className: '',
                  }));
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
                onChange={(event) =>
                  setFields((previous) => ({ ...previous, faculty: event.target.value }))
                }
              />
            )}
          </label>

          <label>
            Ngành
            {faculties.length > 0 ? (
              <select
                value={fields.major}
                disabled={!selectedFaculty && !fields.major}
                onChange={(event) => {
                  const nextMajor = event.target.value;
                  setFields((previous) => ({
                    ...previous,
                    major: nextMajor,
                    className: '',
                  }));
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
                onChange={(event) =>
                  setFields((previous) => ({ ...previous, major: event.target.value }))
                }
              />
            )}
          </label>

          <label>
            Lớp
            {faculties.length > 0 ? (
              <select
                value={fields.className}
                disabled={!selectedMajor && !fields.className}
                onChange={(event) =>
                  setFields((previous) => ({ ...previous, className: event.target.value }))
                }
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
                onChange={(event) =>
                  setFields((previous) => ({ ...previous, className: event.target.value }))
                }
              />
            )}
          </label>

          <label>
            Niên khóa
            <input
              type="text"
              maxLength={32}
              value={fields.academicYear}
              onChange={(event) =>
                setFields((previous) => ({ ...previous, academicYear: event.target.value }))
              }
              placeholder="VD: 2026-2030"
            />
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
    </div>
  );
}
