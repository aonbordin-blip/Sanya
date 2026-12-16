import type { BorrowerKycAttachment } from '../types/loan';

export async function compressImageFileToAttachment(
  file: File,
  options?: {
    label?: string;
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    maxDataUrlLength?: number;
  }
): Promise<BorrowerKycAttachment> {
  if (!file.type.startsWith('image/')) {
    throw new Error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG หรือ WebP) เท่านั้น');
  }

  const maxWidth = options?.maxWidth ?? 1280;
  const maxHeight = options?.maxHeight ?? 1280;
  const initialQuality = options?.quality ?? 0.8;
  const maxDataUrlLength = options?.maxDataUrlLength ?? 520_000;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('รูปแบบไฟล์รูปภาพไม่รองรับ กรุณาใช้ JPG หรือ PNG'));
    image.src = dataUrl;
  });

  const ratio = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
  let targetW = Math.max(1, Math.round(img.width * ratio));
  let targetH = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ');
  }

  let quality = initialQuality;
  let output = '';

  for (let attempt = 0; attempt < 5; attempt++) {
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    output = canvas.toDataURL('image/jpeg', quality);
    if (output.length <= maxDataUrlLength) {
      break;
    }
    quality = Math.max(0.45, quality - 0.12);
    if (attempt >= 2) {
      targetW = Math.max(640, Math.round(targetW * 0.8));
      targetH = Math.max(480, Math.round(targetH * 0.8));
    }
  }

  if (!output.startsWith('data:image/jpeg;base64,') && !output.startsWith('data:image/png;base64,')) {
    throw new Error('ไม่สามารถแปลงไฟล์รูปภาพได้ กรุณาลองใหม่อีกครั้ง');
  }

  return {
    ...(options?.label ? { label: options.label } : {}),
    dataUrl: output,
    fileName: file.name.slice(0, 120),
    uploadedAt: new Date().toISOString(),
  };
}
