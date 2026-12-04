export const DEFAULT_APPLET_AID = 'A00000000101';

export interface AidValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Validate Java Card AID theo chuẩn ISO/IEC 7816-4 & 7816-5:
 * - Chuỗi HEX chẵn, 5-16 bytes (10-32 ký tự HEX)
 * - Nibble đầu của RID thuộc A, D, E hoặc F và không toàn 0
 */
export function validateJavaCardAid(aid: string): AidValidationResult {
  const normalized = aid.replace(/\s+/g, '').toUpperCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'Applet AID không được để trống.' };
  }
  if (!/^[0-9A-F]+$/.test(normalized) || normalized.length % 2 !== 0) {
    return {
      valid: false,
      normalized,
      error: 'Applet AID phải là chuỗi HEX hợp lệ có độ dài chẵn.',
    };
  }
  const byteLength = normalized.length / 2;
  if (byteLength < 5 || byteLength > 16) {
    return {
      valid: false,
      normalized,
      error: 'Applet AID chuẩn Java Card phải dài 5–16 bytes (10–32 ký tự HEX).',
    };
  }
  const ridCategory = normalized[0];
  if (!['A', 'D', 'E', 'F'].includes(ridCategory)) {
    return {
      valid: false,
      normalized,
      error: 'Byte đầu của RID phải bắt đầu bằng A, D, E hoặc F (ISO 7816-5).',
    };
  }
  if (normalized.startsWith('0000000000')) {
    return {
      valid: false,
      normalized,
      error: 'RID không được toàn số 0.',
    };
  }
  return { valid: true, normalized };
}
