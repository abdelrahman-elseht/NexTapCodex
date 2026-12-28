// Gzip for what is kept but rarely read: a day's saved orders (order-records.ts), old days' sold items (order-history-store.ts)
// and old publications' snapshots (publication-archive.ts). D1 gives a BLOB back as an array of numbers.
type Packed = ArrayBuffer | Uint8Array | number[];
const through = async (data: Uint8Array, transform: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Response(data as Uint8Array<ArrayBuffer>).body!.pipeThrough(transform as unknown as TransformStream<Uint8Array, Uint8Array>)).arrayBuffer());

export const gzipText = (text: string): Promise<Uint8Array> => through(new TextEncoder().encode(text), new CompressionStream("gzip"));
export const gunzipText = async (data: Packed): Promise<string> =>
  new TextDecoder().decode(await through(data instanceof Uint8Array ? data : new Uint8Array(data), new DecompressionStream("gzip")));
