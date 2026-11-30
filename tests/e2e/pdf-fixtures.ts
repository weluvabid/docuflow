/** Builds a small, deterministic one-page PDF without external fixture files. */
export function createPdfFixture(): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\n\nendstream',
  ];
  const chunks = ['%PDF-1.7\n'];
  const offsets = [0];
  let offset = Buffer.byteLength(chunks[0] ?? '', 'binary');

  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(offset);
    const object = `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;

    chunks.push(object);
    offset += Buffer.byteLength(object, 'binary');
  }

  const xrefOffset = offset;
  const entries = [
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((value) => `${String(value).padStart(10, '0')} 00000 n \n`),
  ];

  chunks.push(
    `xref\n0 ${objects.length + 1}\n${entries.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`,
  );

  return Buffer.from(chunks.join(''), 'binary');
}
