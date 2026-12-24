import { mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const ALLOWED_CV_EXTENSIONS = new Set([".pdf", ".doc", ".docx"]);
const ALLOWED_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);

export function getUploadRoot(): string {
  const dir = resolve(process.env.UPLOAD_DIR ?? "./uploads");
  mkdirSync(join(dir, "cvs"), { recursive: true });
  mkdirSync(join(dir, "products"), { recursive: true });
  return dir;
}

export async function saveUploadedFile(
  file: File,
  kind: "cv" | "product",
): Promise<{ relativeUrl: string; filename: string; diskPath: string }> {
  const maxBytes = kind === "cv" ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
  if (file.size === 0 || file.size > maxBytes) {
    throw new Error(
      kind === "cv"
        ? "CV file must be between 1 byte and 10 MB."
        : "Image file must be between 1 byte and 5 MB.",
    );
  }

  const ext = extname(file.name).toLowerCase();
  const allowed = kind === "cv" ? ALLOWED_CV_EXTENSIONS : ALLOWED_IMAGE_EXTENSIONS;
  if (!allowed.has(ext)) {
    throw new Error(
      kind === "cv"
        ? "Only PDF, DOC, and DOCX CV files are accepted."
        : "Only PNG, JPG, JPEG, WEBP, and SVG images are accepted.",
    );
  }

  const safeBase = file.name
    .replace(ext, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "file";

  const uniqueName = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}-${safeBase}${ext}`;
  const subDir = kind === "cv" ? "cvs" : "products";
  const root = getUploadRoot();
  const diskPath = join(root, subDir, uniqueName);

  await Bun.write(diskPath, file);

  return {
    relativeUrl: `/uploads/${subDir}/${uniqueName}`,
    filename: file.name,
    diskPath,
  };
}
