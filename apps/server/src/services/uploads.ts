import { existsSync, mkdirSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { storedFiles, type SharedSoundzDb } from "@shared-soundz/db";

const ALLOWED_CV_EXTENSIONS = new Set([".pdf", ".doc", ".docx"]);
const ALLOWED_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);
// Vercel refuses requests over 4.5 MB before they reach this code
const MAX_BYTES = 4 * 1024 * 1024;

type Folder = "cvs" | "products";

export interface FileStore {
  save(folder: Folder, name: string, file: File): Promise<void>;
  /** The file as a response body, or null when there is none. Only its base name is used. */
  read(folder: Folder, name: string): Promise<Blob | null>;
}

export function createDiskStore(root = resolve(process.env.UPLOAD_DIR ?? "./uploads")): FileStore {
  for (const folder of ["cvs", "products"]) mkdirSync(join(root, folder), { recursive: true });
  return {
    async save(folder, name, file) {
      await Bun.write(join(root, folder, basename(name)), file);
    },
    async read(folder, name) {
      const path = join(root, folder, basename(name));
      return existsSync(path) ? Bun.file(path) : null;
    },
  };
}

/** Keeps uploads beside the other records, for hosts without a lasting disk. */
export function createDatabaseStore(db: SharedSoundzDb): FileStore {
  return {
    async save(folder, name, file) {
      await db.insert(storedFiles).values({
        path: `${folder}/${basename(name)}`,
        contentType: Bun.file(name).type,
        data: Buffer.from(await file.arrayBuffer()),
        createdAt: new Date().toISOString(),
      });
    },
    async read(folder, name) {
      const [row] = await db
        .select()
        .from(storedFiles)
        .where(eq(storedFiles.path, `${folder}/${basename(name)}`))
        .limit(1);
      return row ? new Blob([new Uint8Array(row.data)], { type: row.contentType }) : null;
    },
  };
}

export async function saveUploadedFile(
  store: FileStore,
  file: File,
  kind: "cv" | "product",
): Promise<{ relativeUrl: string; filename: string }> {
  if (file.size === 0 || file.size > MAX_BYTES) {
    throw new Error(
      kind === "cv"
        ? "CV file must be between 1 byte and 4 MB."
        : "Image file must be between 1 byte and 4 MB.",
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
  const folder = kind === "cv" ? "cvs" : "products";
  await store.save(folder, uniqueName, file);

  return { relativeUrl: `/uploads/${folder}/${uniqueName}`, filename: file.name };
}
