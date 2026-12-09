export const MAX_CARD_PHOTO_BYTES = 15360; // 15 KB

export interface CompressedCardPhoto {
  base64: string;
  dataUrl: string;
  byteLength: number;
  width: number;
  height: number;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể đọc file ảnh. Vui lòng chọn file JPG/PNG hợp lệ.'));
    };
    img.src = objectUrl;
  });
}

function dataUrlToByteLength(dataUrl: string): { base64: string; byteLength: number } {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const byteLength = Math.floor((base64.length * 3) / 4) - padding;
  return { base64, byteLength };
}

/**
 * Resizes and compresses any browser-supported image into a JPEG <= 15,360 bytes (15 KB)
 * suitable for storing in MySQL and writing to Java Card Applet (WRITE_PHOTO).
 */
export async function compressStudentPhotoToJpeg(file: File): Promise<CompressedCardPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP).');
  }

  const img = await loadImageFromFile(file);
  const dimensionSteps: Array<[number, number]> = [
    [180, 240],
    [160, 200],
    [120, 160],
  ];
  const qualitySteps = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ Canvas để nén ảnh.');
  }

  for (const [maxW, maxH] of dimensionSteps) {
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    canvas.width = width;
    canvas.height = height;

    // White background so transparent PNGs become clean JPEG portraits
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of qualitySteps) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const { base64, byteLength } = dataUrlToByteLength(dataUrl);
      if (byteLength <= MAX_CARD_PHOTO_BYTES) {
        return { base64, dataUrl, byteLength, width, height };
      }
    }
  }

  throw new Error('Không thể nén ảnh xuống dưới 15 KB. Vui lòng chọn ảnh khác nhỏ hơn.');
}
