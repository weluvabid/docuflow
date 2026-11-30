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

/** Builds a deterministic multi-page PDF for virtualization and lifecycle stress tests. */
export function createMultipagePdfFixture(pageCount: number): Buffer {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new RangeError('PDF page count must be a positive integer.');
  }

  const objects: string[] = [];
  const pageObjectIds = Array.from({ length: pageCount }, (_, index) => 3 + index * 2);
  const contentObjectIds = pageObjectIds.map((id) => id + 1);

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`,
  );

  for (let index = 0; index < pageCount; index += 1) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents ${contentObjectIds[index]} 0 R >>`,
    );
    objects.push('<< /Length 0 >>\nstream\n\nendstream');
  }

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
