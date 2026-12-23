export type MovieImageKind = 'poster' | 'backdrop';

export interface ImageQualityBadge {
  width: number;
  height: number;
  level: 'hd' | 'medium' | 'low';
  label: string;
}

export interface EnhancedImageResult {
  file: File;
  wasUpscaled: boolean;
  origW: number;
  origH: number;
  newW: number;
  newH: number;
}

const TARGET_CONFIG: Record<MovieImageKind, { triggerMinW: number; targetW: number; sharpAmount: number }> = {
  poster: { triggerMinW: 850, targetW: 900, sharpAmount: 0.42 },
  backdrop: { triggerMinW: 1600, targetW: 1920, sharpAmount: 0.46 },
};

export function evaluateImageQuality(
  width: number,
  height: number,
  kind: MovieImageKind
): ImageQualityBadge {
  const dims = `${width}×${height} px`;
  if (kind === 'poster') {
    if (width >= 750 || height >= 1050) {
      return { width, height, level: 'hd', label: `${dims} • Chuẩn HD (Rất nét)` };
    }
    if (width >= 450) {
      return { width, height, level: 'medium', label: `${dims} • Trung bình (Nên nâng lên 900px)` };
    }
    return { width, height, level: 'low', label: `${dims} • Ảnh nhỏ dễ bể — nên nâng nét HD` };
  }

  // backdrop
  if (width >= 1400) {
    return { width, height, level: 'hd', label: `${dims} • Chuẩn Full HD (Sắc nét)` };
  }
  if (width >= 960) {
    return { width, height, level: 'medium', label: `${dims} • Trung bình (Khuyến nghị ≥ 1920px)` };
  }
  return { width, height, level: 'low', label: `${dims} • Ảnh nền quá nhỏ — dễ vỡ khi full màn hình` };
}

export function inspectImageFromUrl(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const trimmed = (url || '').trim();
    if (!trimmed) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0
        ? { width: img.naturalWidth, height: img.naturalHeight }
        : null);
    };
    img.onerror = () => resolve(null);
    img.src = trimmed;
  });
}

export async function enhanceImageFileForUpload(
  file: File,
  kind: MovieImageKind,
  autoUpscale = true
): Promise<EnhancedImageResult> {
  // Giữ nguyên ảnh GIF động
  if (file.type === 'image/gif' || !autoUpscale) {
    const dims = await loadFileImageDims(file);
    return {
      file,
      wasUpscaled: false,
      origW: dims?.width ?? 0,
      origH: dims?.height ?? 0,
      newW: dims?.width ?? 0,
      newH: dims?.height ?? 0,
    };
  }

  const bitmap = await loadImageFromBlob(file);
  if (!bitmap) {
    return { file, wasUpscaled: false, origW: 0, origH: 0, newW: 0, newH: 0 };
  }

  const origW = bitmap.naturalWidth;
  const origH = bitmap.naturalHeight;
  const cfg = TARGET_CONFIG[kind];

  if (origW <= 0 || origH <= 0 || origW >= cfg.triggerMinW) {
    return { file, wasUpscaled: false, origW, origH, newW: origW, newH: origH };
  }

  const enhancedBlob = await upscaleAndSharpenImage(bitmap, cfg.targetW, cfg.sharpAmount);
  if (!enhancedBlob) {
    return { file, wasUpscaled: false, origW, origH, newW: origW, newH: origH };
  }

  const baseName = file.name.replace(/\.[^.]+$/, '') || kind;
  const enhancedFile = new File([enhancedBlob], `${baseName}_hd.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });

  const newW = cfg.targetW;
  const newH = Math.round((origH / origW) * newW);

  return {
    file: enhancedFile,
    wasUpscaled: true,
    origW,
    origH,
    newW,
    newH,
  };
}

export async function enhanceImageUrlToFile(
  url: string,
  kind: MovieImageKind
): Promise<EnhancedImageResult | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const ext = blob.type.includes('png') ? 'png' : 'jpg';
    const tempFile = new File([blob], `${kind}_source.${ext}`, { type: blob.type || 'image/jpeg' });
    return await enhanceImageFileForUpload(tempFile, kind, true);
  } catch {
    return null;
  }
}

function loadFileImageDims(file: File): Promise<{ width: number; height: number } | null> {
  return loadImageFromBlob(file).then((img) =>
    img ? { width: img.naturalWidth, height: img.naturalHeight } : null
  );
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

async function upscaleAndSharpenImage(
  sourceImg: HTMLImageElement,
  targetW: number,
  sharpAmount: number
): Promise<Blob | null> {
  const origW = sourceImg.naturalWidth;
  const origH = sourceImg.naturalHeight;
  const aspect = origH / origW;
  const finalH = Math.round(targetW * aspect);

  // Bước 1: Phóng to nhiều chặng (tối đa 1.55x mỗi chặng) để giảm răng cưa & vỡ khối JPEG
  let currentCanvas = document.createElement('canvas');
  currentCanvas.width = origW;
  currentCanvas.height = origH;
  const initCtx = currentCanvas.getContext('2d');
  if (!initCtx) return null;
  initCtx.imageSmoothingEnabled = true;
  initCtx.imageSmoothingQuality = 'high';
  initCtx.drawImage(sourceImg, 0, 0, origW, origH);

  let curW = origW;
  while (curW * 1.55 < targetW) {
    const nextW = Math.round(curW * 1.55);
    const nextH = Math.round(nextW * aspect);
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const stepCtx = stepCanvas.getContext('2d');
    if (!stepCtx) break;
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = 'high';
    stepCtx.drawImage(currentCanvas, 0, 0, nextW, nextH);
    currentCanvas = stepCanvas;
    curW = nextW;
  }

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = targetW;
  finalCanvas.height = finalH;
  const finalCtx = finalCanvas.getContext('2d');
  if (!finalCtx) return null;
  finalCtx.imageSmoothingEnabled = true;
  finalCtx.imageSmoothingQuality = 'high';
  finalCtx.drawImage(currentCanvas, 0, 0, targetW, finalH);

  // Bước 2: Tăng nét viền (3x3 Unsharp Mask) + nâng nhẹ độ sáng & tương phản
  applyUnsharpAndTone(finalCtx, targetW, finalH, sharpAmount);

  return new Promise<Blob | null>((resolve) => {
    finalCanvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.94);
  });
}

function applyUnsharpAndTone(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  amount: number
): void {
  const imgData = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;

  const stride = w * 4;
  const contrast = 1.06;
  const brightness = 6; // +6/255 giúp ảnh sáng trong hơn

  for (let y = 1; y < h - 1; y++) {
    const row = y * stride;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x * 4;
      for (let c = 0; c < 3; c++) {
        const i = idx + c;
        const center = src[i];
        const avgNeighbors =
          (src[i - 4] + src[i + 4] + src[i - stride] + src[i + stride]) * 0.25;
        let val = center + (center - avgNeighbors) * amount;
        // Nâng nhẹ sáng & độ tương phản
        val = (val - 128) * contrast + 128 + brightness;
        dst[i] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}
