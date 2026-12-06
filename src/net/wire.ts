// Packing game states for the room: numbers rounded, then compressed where the browser can, so
// a busy airport is a few kilobytes instead of a hundred.

const round = (_k: string, v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);

type Zip = { new (format: string): TransformStream<Uint8Array, Uint8Array> };
const C = (globalThis as unknown as { CompressionStream?: Zip }).CompressionStream;
const D = (globalThis as unknown as { DecompressionStream?: Zip }).DecompressionStream;

/** Can this browser read packed states? (Told to the host, which then packs or not.) */
export const canUnzip = !!D;

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function through(bytes: Uint8Array, t: TransformStream<Uint8Array, Uint8Array>): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(t);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A packed value: { z } (compressed) or { j } (plain JSON text). */
export type Packed = { z: string } | { j: string };

/** The value as text, taken now (packing it afterwards can wait). */
export const serialize = (value: unknown) => JSON.stringify(value, round);

export const pack = (value: unknown, zip: boolean): Promise<Packed> => packText(serialize(value), zip);

export async function packText(text: string, zip: boolean): Promise<Packed> {
  if (!zip || !C) return { j: text };
  try {
    return { z: toB64(await through(new TextEncoder().encode(text), new C("deflate-raw"))) };
  } catch {
    return { j: text };
  }
}

export async function unpack<T>(p: Packed): Promise<T | null> {
  try {
    if ("j" in p && typeof p.j === "string") return JSON.parse(p.j) as T;
    if ("z" in p && typeof p.z === "string" && D) return JSON.parse(new TextDecoder().decode(await through(fromB64(p.z), new D("deflate-raw")))) as T;
  } catch {
    // A broken message: ignore it, the next state comes soon.
  }
  return null;
}
