import { basename, extname } from "node:path";
import { asc, eq } from "drizzle-orm";
import { storedFiles, type SharedSoundzDb } from "@shared-soundz/db";

const ALLOWED_CV_EXTENSIONS = new Set([".pdf", ".doc", ".docx"]);
const ALLOWED_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);
// Anyone can sign up to teach, and an SVG can carry scripts
const ALLOWED_PHOTO_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
// Vercel refuses requests over 4.5 MB before they reach this code
const MAX_BYTES = 4 * 1024 * 1024;

const PART_BYTES = 1024 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

export type Folder = "cvs" | "products";

export interface FileStore {
  save(folder: Folder, name: string, file: File): Promise<void>;
  /** The file as a response body, or null when there is none. Only its base name is used. */
  read(folder: Folder, name: string): Promise<Blob | null>;
}

/** Keeps uploads beside the other records, for hosts without a lasting disk. */
export function createDatabaseStore(db: SharedSoundzDb): FileStore {
  return {
    async save(folder, name, file) {
      const bytes = Buffer.from(await file.arrayBuffer());
      const path = `${folder}/${basename(name)}`;
      const contentType = CONTENT_TYPES[extname(name).toLowerCase()] ?? "application/octet-stream";
      const createdAt = new Date().toISOString();
      for (let part = 0; part * PART_BYTES < bytes.length; part++) {
        const data = bytes.subarray(part * PART_BYTES, (part + 1) * PART_BYTES);
        await db.insert(storedFiles).values({ path, part, contentType, data, createdAt });
      }
    },
    async read(folder, name) {
      const parts = await db
        .select()
        .from(storedFiles)
        .where(eq(storedFiles.path, `${folder}/${basename(name)}`))
        .orderBy(asc(storedFiles.part));
      if (!parts[0]) return null;
      return new Blob(
        parts.map((row) => new Uint8Array(row.data)),
        { type: parts[0].contentType },
      );
    },
  };
}

export async function saveUploadedFile(
  store: FileStore,
  file: File,
  kind: "cv" | "product" | "photo",
): Promise<{ relativeUrl: string; filename: string }> {
  if (file.size === 0 || file.size > MAX_BYTES) {
    throw new Error(
      kind === "cv"
        ? "CV file must be between 1 byte and 4 MB."
        : "Image file must be between 1 byte and 4 MB.",
    );
  }

  const ext = extname(file.name).toLowerCase();
  const allowed = {
    cv: ALLOWED_CV_EXTENSIONS,
    product: ALLOWED_IMAGE_EXTENSIONS,
    photo: ALLOWED_PHOTO_EXTENSIONS,
  }[kind];
  if (!allowed.has(ext)) {
    throw new Error(
      kind === "cv"
        ? "Only PDF, DOC, and DOCX CV files are accepted."
        : `Only PNG, JPG${kind === "photo" ? "" : ", SVG"} and WEBP images are accepted.`,
    );
  }

  const safeBase = file.name
    .replace(ext, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "file";

  const uniqueName = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}-${safeBase}${ext}`;
  const folder = kind === "cv" ? "cvs" : "products";
  await store.save(folder, uniqueName, file);

  return { relativeUrl: `/uploads/${folder}/${uniqueName}`, filename: file.name };
}
