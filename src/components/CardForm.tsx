import { useState, type FormEvent } from 'react';
import type { Card, Student } from '../types/admin';
import {
  BackendApiError,
  DEFAULT_APPLET_AID,
  issueCardApi,
  notifyApiError,
  notifyApiSuccess,
  validateJavaCardAid,
} from '../services/api';

export function CardForm({
  students,
  currentCardByStudent,
  onClose,
  onCreated,
}: {
  students: Student[];
  currentCardByStudent: Map<string, Card>;
  onClose: () => void;
  onCreated: (notice: string) => void;
}) {
  const eligibleStudents = students.filter(
    (s) => s.status === 'ACTIVE' && !currentCardByStudent.has(s.id),
  );
  const [studentId, setStudentId] = useState(eligibleStudents[0]?.id ?? '');
  const [appletAid, setAppletAid] = useState(DEFAULT_APPLET_AID);
  const [pin, setPin] = useState('1234');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const aidCheck = validateJavaCardAid(appletAid);
  const selectedStudent = eligibleStudents.find((s) => s.id === studentId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!selectedStudent) {
      setError('Vui lòng chọn sinh viên cần phát hành thẻ.');
      return;
    }
    if (!aidCheck.valid) {
      setError(aidCheck.error ?? 'Applet AID không hợp lệ.');
      return;
    }
    if (pin.length < 4 || pin.length > 8) {
      setError('Mã PIN khởi tạo thẻ phải dài từ 4 đến 8 ký tự.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const issued = await issueCardApi({
        studentId: selectedStudent.studentCode,
        initialPin: pin,
        appletAid: aidCheck.normalized,
      });
      const msg = `Đã phát hành thẻ ${issued.cardNumber ?? issued.cardId.slice(0, 8).toUpperCase()} cho ${selectedStudent.studentCode}.`;
      notifyApiSuccess(msg);
      onCreated(msg);
    } catch (reason) {
      notifyApiError(reason, 'Không thể phát hành thẻ qua Backend.');
      const msg =
        reason instanceof BackendApiError
          ? `[${reason.code}] ${reason.message}`
          : reason instanceof Error
            ? reason.message
            : 'Không thể phát hành thẻ qua Backend.';
      setError(msg);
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
        aria-label="Phát hành thẻ mới"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="close-detail" type="button" onClick={onClose} aria-label="Đóng biểu mẫu">
          ×
        </button>
        <span className="eyebrow">QUẢN LÝ THẺ</span>
        <h2>Phát hành thẻ thông minh</h2>
        <p className="form-note">
          Backend sẽ khởi tạo thẻ, cài Applet, thiết lập PIN, sinh cặp khóa ECDSA P-256 và
          lưu khóa công khai vào hệ thống.
        </p>
        <form onSubmit={submit} className="student-form">
          <label>
            Sinh viên nhận thẻ
            <select
              required
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
            >
              <option value="">-- Chọn sinh viên chưa có thẻ --</option>
              {eligibleStudents.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.studentCode} · {student.fullName}
                </option>
              ))}
            </select>
          </label>

          <label>
            Applet AID (HEX chuẩn Java Card 5–16 bytes)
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
            Mã PIN khởi tạo thẻ (4–8 ký tự)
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
              disabled={saving || !aidCheck.valid || !selectedStudent}
            >
              {saving ? 'Đang phát hành…' : 'Phát hành thẻ'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
