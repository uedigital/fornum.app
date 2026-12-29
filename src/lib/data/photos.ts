// Fotos do cardápio: o painel envia, o servidor reduz para 900 x 900 em WebP e guarda no banco. Só no servidor.

import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { ready } from "@/lib/db";

const g = globalThis as typeof globalThis & { __fornumPhotos?: Map<string, { mime: string; data: Buffer }> };
const mem = (g.__fornumPhotos ??= new Map());

export const MAX_UPLOAD = 4 * 1024 * 1024;

export class PhotoError extends Error {}

/** Reduz, corta quadrado e grava. Devolve o endereço público da foto. */
export async function savePhoto(storeSlug: string, input: Buffer, shape: "quadrada" | "capa" = "quadrada"): Promise<string> {
  let data: Buffer;
  try {
    data = await sharp(input, { failOn: "error" }).rotate().resize(shape === "capa" ? 1600 : 900, shape === "capa" ? 800 : 900, { fit: "cover", position: shape === "capa" ? "centre" : "attention" }).webp({ quality: 80 }).toBuffer();
  } catch {
    throw new PhotoError("Não consegui ler essa imagem. Envie JPG, PNG, WebP ou HEIC.");
  }
  const id = randomUUID();
  const sql = await ready();
  if (sql) await sql`insert into photos (id, store_slug, mime, data) values (${id}, ${storeSlug}, 'image/webp', ${data})`;
  else mem.set(id, { mime: "image/webp", data });
  return `/api/foto/${id}`;
}

export async function loadPhoto(id: string): Promise<{ mime: string; data: Buffer } | null> {
  if (!/^[a-z0-9-]{8,64}$/.test(id)) return null;
  const sql = await ready();
  if (!sql) return mem.get(id) ?? null;
  const [row] = await sql<{ mime: string; data: Buffer }[]>`select mime, data from photos where id = ${id}`;
  return row ?? null;
}
