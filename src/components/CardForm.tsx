import { useState, type FormEvent } from 'react';
import type { Card, Student } from '../types/admin';
import {
  issueCardApi,
  notifyApiError,
  notifyApiSuccess,
} from '../services/api';
import { pushToast } from '../utils/toast';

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
  const [saving, setSaving] = useState(false);

  const selectedStudent = eligibleStudents.find((s) => s.id === studentId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!selectedStudent) {
      pushToast({
        type: 'error',
        message: 'Vui lòng chọn sinh viên cần phát hành thẻ.',
      });
      return;
    }

    setSaving(true);

    try {
      const issued = await issueCardApi({
        studentId: selectedStudent.studentCode,
      });
      const photoNote = issued.photoBytes ? `, ảnh ${(issued.photoBytes / 1024).toFixed(1)} KB` : '';
      const msg = `Đã phát hành thẻ ${issued.cardNumber ?? issued.cardId.slice(0, 8).toUpperCase()} (AID ${issued.appletAid}, PIN mặc định 123456${photoNote}) cho ${selectedStudent.studentCode}.`;
      notifyApiSuccess(msg);
      onCreated(msg);
    } catch (reason) {
      notifyApiError(reason, 'Phát hành thẻ thất bại.');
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
        <form onSubmit={submit} className="student-form">
          <label>
            Sinh viên nhận thẻ
            <select
              required
              disabled={saving}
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

          {selectedStudent && (
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: 14,
                background: '#f8fafc',
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#334155',
                  textTransform: 'uppercase',
                  marginBottom: 10,
                }}
              >
                Thông tin sẽ ghi xuống thẻ
              </div>
              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <div
                  style={{
                    width: 68,
                    height: 90,
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {selectedStudent.photoBase64 ? (
                    <img
                      src={`data:image/jpeg;base64,${selectedStudent.photoBase64}`}
                      alt={`Ảnh thẻ ${selectedStudent.fullName}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <span style={{ fontSize: 10.5, color: '#94a3b8', textAlign: 'center', padding: 4 }}>
                      Chưa có ảnh
                    </span>
                  )}
                </div>
                <dl className="detail-grid" style={{ margin: 0, flex: 1 }}>
                  <dt>Mã sinh viên</dt>
                  <dd className="mono">{selectedStudent.studentCode}</dd>
                  <dt>Họ và tên</dt>
                  <dd>{selectedStudent.fullName}</dd>
                  <dt>Ngày sinh</dt>
                  <dd>{selectedStudent.dateOfBirth || '—'}</dd>
                  <dt>Khoa</dt>
                  <dd>{selectedStudent.faculty || '—'}</dd>
                  <dt>Ngành</dt>
                  <dd>{selectedStudent.major || '—'}</dd>
                  <dt>Lớp</dt>
                  <dd>{selectedStudent.className || '—'}</dd>
                </dl>
              </div>
              <div style={{ marginTop: 10, fontSize: 12, color: '#64748b' }}>
                Applet AID: <strong>Sinh tự động</strong> · PIN mặc định:{' '}
                <code>123456</code>
              </div>
            </div>
          )}

          <div className="form-actions">
            <button type="button" className="refresh" onClick={onClose} disabled={saving}>
              Hủy
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={saving || !selectedStudent}
            >
              {saving ? 'Đang phát hành…' : 'Phát hành thẻ'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
