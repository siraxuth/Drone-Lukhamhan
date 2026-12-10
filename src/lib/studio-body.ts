/** Bound memory before parsing JSON or multipart; works without Content-Length. */
export async function studioBody(request: Request, limit: number) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  if (reader)
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new Error('ข้อมูลใหญ่เกินกำหนด');
      }
      chunks.push(value);
    }
  return Buffer.concat(chunks);
}
