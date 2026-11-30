import { createHash } from 'node:crypto';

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

/** Builds a one-page PDF with real text content for selectable-text layer tests. */
export function createTextPdfFixture(): Buffer {
  const content = 'BT /F1 24 Tf 72 720 Td (Selectable PDF text) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content, 'binary')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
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

/** Builds a deterministic PDF whose pages exercise distinct viewport geometries. */
export function createGeometryPdfFixture(
  pageSizes: ReadonlyArray<{ width: number; height: number }>,
): Buffer {
  if (
    pageSizes.length === 0 ||
    pageSizes.some(
      ({ width, height }) =>
        !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0,
    )
  ) {
    throw new RangeError('PDF page sizes must contain positive finite dimensions.');
  }

  const pageObjectIds = Array.from({ length: pageSizes.length }, (_, index) => 3 + index * 2);
  const contentObjectIds = pageObjectIds.map((id) => id + 1);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageSizes.length} >>`,
  ];

  for (let index = 0; index < pageSizes.length; index += 1) {
    const size = pageSizes[index];

    if (!size) {
      throw new Error(`Missing page dimensions at index ${index}.`);
    }

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.width} ${size.height}] /Resources << >> /Contents ${contentObjectIds[index]} 0 R >>`,
      '<< /Length 0 >>\nstream\n\nendstream',
    );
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

/** Builds a deterministic multi-page PDF for virtualization and lifecycle stress tests. */
export function createMultipagePdfFixture(pageCount: number): Buffer {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new RangeError('PDF page count must be a positive integer.');
  }

  return createGeometryPdfFixture(
    Array.from({ length: pageCount }, () => ({ width: 612, height: 792 })),
  );
}

/** Builds a minimal RC4-encrypted PDF for password-flow regression tests. */
export function createPasswordProtectedPdfFixture(password: string): Buffer {
  const passwordPadding = Buffer.from([
    0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
    0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
  ]);
  const fileId = Buffer.from('446f6375466c6f772d5064662d546573', 'hex');
  const userPassword = Buffer.from(password, 'binary').subarray(0, 32);
  const paddedUserPassword = Buffer.concat([
    userPassword,
    passwordPadding.subarray(0, 32 - userPassword.length),
  ]);
  const ownerPassword = Buffer.from('docuflow-owner-password', 'binary');
  const paddedOwnerPassword = Buffer.concat([
    ownerPassword.subarray(0, 32),
    passwordPadding.subarray(0, Math.max(0, 32 - ownerPassword.length)),
  ]);
  const ownerKey = createMd5(paddedOwnerPassword).subarray(0, 5);
  const ownerEntry = rc4(ownerKey, paddedUserPassword);
  const permissions = Buffer.alloc(4);

  permissions.writeInt32LE(-4);
  const fileKey = createMd5(
    Buffer.concat([paddedUserPassword, ownerEntry, permissions, fileId]),
  ).subarray(0, 5);
  const userEntry = rc4(fileKey, passwordPadding);

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\n\nendstream',
    `<< /Filter /Standard /V 1 /R 2 /Length 40 /O <${ownerEntry.toString('hex')}> /U <${userEntry.toString('hex')}> /P -4 >>`,
  ];
  const chunks = ['%PDF-1.4\n'];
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
    `xref\n0 ${objects.length + 1}\n${entries.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Encrypt 5 0 R /ID [<${fileId.toString('hex')}> <${fileId.toString('hex')}>] >>\nstartxref\n${xrefOffset}\n%%EOF`,
  );

  return Buffer.from(chunks.join(''), 'binary');
}

function createMd5(data: Buffer): Buffer {
  return createHash('md5').update(data).digest();
}

function rc4(key: Buffer, data: Buffer): Buffer {
  const state = Array.from({ length: 256 }, (_, index) => index);
  let keyIndex = 0;
  let stateIndex = 0;

  for (let index = 0; index < 256; index += 1) {
    const current = state[index] ?? 0;

    stateIndex = (stateIndex + current + (key[keyIndex] ?? 0)) & 0xff;
    state[index] = state[stateIndex] ?? 0;
    state[stateIndex] = current;
    keyIndex = (keyIndex + 1) % key.length;
  }

  let x = 0;
  let y = 0;
  const output = Buffer.alloc(data.length);

  for (let index = 0; index < data.length; index += 1) {
    x = (x + 1) & 0xff;
    y = (y + (state[x] ?? 0)) & 0xff;
    const current = state[x] ?? 0;

    state[x] = state[y] ?? 0;
    state[y] = current;
    output[index] = (data[index] ?? 0) ^ (state[((state[x] ?? 0) + (state[y] ?? 0)) & 0xff] ?? 0);
  }

  return output;
}
