// Prepares a photo for upload, in the browser.
//
// A phone camera produces 4-12 MB images, often stored sideways with an EXIF
// flag saying which way is up. Uploading them as they are is slow on mobile
// data, can hit the 10 MB limit, and keeps far more detail than a receipt
// needs. So a large photo is turned upright and re-encoded as a JPEG no wider
// than MAX_SIDE - still sharp enough to read every line, and what OCR would
// have scaled it to anyway.
//
// A small image, and any PDF, is returned untouched.

const MAX_SIDE = 2400;
const QUALITY = 0.88;
// Below this an image is left exactly as it was, whatever its dimensions.
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

export async function prepareImageForUpload(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // A format the browser cannot decode: let the upload checks deal with it.
    return file;
  }

  const longest = Math.max(bitmap.width, bitmap.height);
  if (file.size <= SHRINK_ABOVE_BYTES && longest <= MAX_SIDE) {
    bitmap.close();
    return file;
  }

  const scale = Math.min(1, MAX_SIDE / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    return file;
  }
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", QUALITY),
  );
  // Keep whichever is smaller: a re-encode must never make things worse.
  if (!blob || blob.size >= file.size) return file;

  const name = file.name.replace(/\.[^.]+$/, "") || "snimka";
  return new File([blob], `${name}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}
