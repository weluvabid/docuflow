import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const DEFAULT_COUNTS = [100, 500, 1000, 2000, 5000];
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;

function parseArguments(args) {
  const options = {
    counts: DEFAULT_COUNTS,
    outputDirectory: resolve('benchmark-fixtures'),
    seed: 1337,
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (argument === '--help') {
      return { ...options, help: true };
    }

    if (argument === '--counts') {
      const value = args[index + 1];

      if (!value) {
        throw new Error('--counts requires a comma-separated list of positive page counts.');
      }

      options.counts = value.split(',').map((entry) => Number(entry));
      index += 1;
      continue;
    }

    if (argument === '--out') {
      const value = args[index + 1];

      if (!value) {
        throw new Error('--out requires a directory path.');
      }

      options.outputDirectory = resolve(value);
      index += 1;
      continue;
    }

    if (argument === '--seed') {
      const value = Number(args[index + 1]);

      if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error('--seed requires a non-negative safe integer.');
      }

      options.seed = value;
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${argument}`);
  }

  if (
    options.counts.length === 0 ||
    options.counts.some((count) => !Number.isSafeInteger(count) || count < 1)
  ) {
    throw new Error('--counts must contain positive safe integers.');
  }

  options.counts = [...new Set(options.counts)].sort((left, right) => left - right);

  return options;
}

function pdfString(value) {
  return `(${String(value).replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)')})`;
}

function makeImage(width, height, seed) {
  const pixels = Buffer.allocUnsafe(width * height * 3);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3;
      const wave = (x * 13 + y * 7 + seed * 17) & 255;
      const band = ((x >> 3) ^ (y >> 2) ^ seed) & 31;

      pixels[offset] = (wave + band * 2) & 255;
      pixels[offset + 1] = (wave * 3 + y + seed) & 255;
      pixels[offset + 2] = (255 - wave + x * 2) & 255;
    }
  }

  return deflateSync(pixels, { level: 6 });
}

function createPdf(pageCount, seed) {
  const objects = [null];
  const addObject = (body) => {
    objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'binary'));

    return objects.length - 1;
  };
  const addStream = (dictionary, data) => {
    return addObject(
      Buffer.concat([
        Buffer.from(`<< ${dictionary} /Length ${data.length} >>\nstream\n`, 'binary'),
        data,
        Buffer.from('\nendstream', 'binary'),
      ]),
    );
  };

  const catalogId = addObject('');
  const pagesId = addObject('');
  const regularFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const boldFontId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const sharedImageId = addStream(
    '/Type /XObject /Subtype /Image /Width 128 /Height 80 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode',
    makeImage(128, 80, seed),
  );

  const pageIds = [];
  const pageTypes = { text: 0, vector: 0, table: 0, image: 0, mixed: 0 };
  let uniqueImages = 0;

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const pageNumber = pageIndex + 1;
    const typeIndex = pageIndex % 5;
    const type = ['text', 'vector', 'table', 'image', 'mixed'][typeIndex];

    pageTypes[type] += 1;

    const commands = [
      'q',
      '0.12 0.12 0.12 rg',
      `BT /F2 17 Tf 48 748 Td ${pdfString(`DocuFlow Benchmark - ${type.toUpperCase()}`)} Tj ET`,
      '0.35 0.35 0.35 rg',
      `BT /F1 9 Tf 48 730 Td ${pdfString(`Page ${pageNumber} of ${pageCount} | Seed ${seed}`)} Tj ET`,
      '0.82 0.82 0.82 RG 0.6 w 48 718 m 564 718 l S',
    ];

    const lineCount = type === 'text' || type === 'mixed' ? 22 : 9;

    for (let line = 0; line < lineCount; line += 1) {
      const label = `Document content ${pageNumber}.${line + 1} - deterministic benchmark text for layout, glyph and rasterization workloads.`;
      const y = 690 - line * 23;

      commands.push(`BT /F1 ${line % 6 === 0 ? 11 : 9} Tf 52 ${y} Td ${pdfString(label)} Tj ET`);
    }

    if (type === 'vector' || type === 'mixed') {
      for (let shape = 0; shape < 18; shape += 1) {
        const x = 60 + ((shape * 23 + pageNumber) % 440);
        const y = 150 + ((shape * 17 + pageNumber * 3) % 300);
        const width = 18 + (shape % 5) * 7;
        const height = 12 + (shape % 4) * 9;
        const red = ((shape * 19) % 100) / 100;
        const green = ((shape * 31) % 100) / 100;
        const blue = ((shape * 13) % 100) / 100;

        commands.push(
          `${red.toFixed(2)} ${green.toFixed(2)} ${blue.toFixed(2)} rg ${x} ${y} ${width} ${height} re f`,
        );
      }
    }

    if (type === 'table' || type === 'mixed') {
      const left = 52;
      const bottom = 210;
      const cellWidth = 170;
      const cellHeight = 25;

      for (let row = 0; row <= 5; row += 1) {
        const y = bottom + row * cellHeight;

        commands.push(`0.15 0.15 0.15 RG 0.8 w ${left} ${y} m ${left + cellWidth * 3} ${y} l S`);
      }

      for (let column = 0; column <= 3; column += 1) {
        const x = left + column * cellWidth;

        commands.push(
          `0.15 0.15 0.15 RG 0.8 w ${x} ${bottom} m ${x} ${bottom + cellHeight * 5} l S`,
        );
      }

      for (let row = 0; row < 5; row += 1) {
        for (let column = 0; column < 3; column += 1) {
          commands.push(
            `BT /F1 8 Tf ${left + column * cellWidth + 8} ${bottom + row * cellHeight + 9} Td ${pdfString(`R${row + 1} C${column + 1} - ${pageNumber}`)} Tj ET`,
          );
        }
      }
    }

    const resources = [`/Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >>`];

    if (type === 'image' || type === 'mixed') {
      let imageId = sharedImageId;
      let imageName = 'ImShared';

      if (pageIndex % 10 === 3) {
        const uniqueWidth = 72 + (pageNumber % 4) * 16;
        const uniqueHeight = 48 + (pageNumber % 3) * 16;

        imageId = addStream(
          `/Type /XObject /Subtype /Image /Width ${uniqueWidth} /Height ${uniqueHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`,
          makeImage(uniqueWidth, uniqueHeight, seed + pageNumber),
        );
        imageName = 'ImUnique';
        uniqueImages += 1;
      }

      resources.push(`/XObject << /${imageName} ${imageId} 0 R >>`);
      commands.push(`q 240 0 0 150 186 245 cm /${imageName} Do Q`);
    }

    commands.push('Q');

    const contentId = addStream('', Buffer.from(commands.join('\n'), 'binary'));
    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << ${resources.join(' ')} >> /Contents ${contentId} 0 R >>`,
    );

    pageIds.push(pageId);
  }

  objects[catalogId] = Buffer.from(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`, 'binary');
  objects[pagesId] = Buffer.from(
    `<< /Type /Pages /Count ${pageCount} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`,
    'binary',
  );

  const chunks = [Buffer.from('%PDF-1.7\n%âãÏÓ\n', 'binary')];
  const offsets = [0];
  let byteLength = chunks[0].length;

  for (let objectId = 1; objectId < objects.length; objectId += 1) {
    const object = objects[objectId];

    if (!object) {
      throw new Error(`PDF object ${objectId} was not initialized.`);
    }

    offsets.push(byteLength);
    const chunk = Buffer.concat([
      Buffer.from(`${objectId} 0 obj\n`, 'binary'),
      object,
      Buffer.from('\nendobj\n', 'binary'),
    ]);

    chunks.push(chunk);
    byteLength += chunk.length;
  }

  const xrefOffset = byteLength;
  const xref = [
    `xref\n0 ${objects.length}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  ].join('');

  chunks.push(Buffer.from(xref, 'binary'));

  return {
    data: Buffer.concat(chunks),
    pageTypes,
    uniqueImages,
    sharedImages: pageTypes.image + pageTypes.mixed - uniqueImages,
  };
}

async function generate(options) {
  await mkdir(options.outputDirectory, { recursive: true });

  const manifest = {
    generator: 'DocuFlow deterministic PDF fixture generator',
    seed: options.seed,
    generatedAt: 'deterministic',
    fixtures: [],
  };

  for (const pageCount of options.counts) {
    const fixture = createPdf(pageCount, options.seed);
    const fileName = `docuflow-${String(pageCount).padStart(5, '0')}-pages.pdf`;
    const filePath = resolve(options.outputDirectory, fileName);
    const digest = createHash('sha256').update(fixture.data).digest('hex');

    await writeFile(filePath, fixture.data);

    const record = {
      file: fileName,
      pages: pageCount,
      bytes: fixture.data.length,
      sha256: digest,
      pageTypes: fixture.pageTypes,
      uniqueImages: fixture.uniqueImages,
      sharedImagePlacements: fixture.sharedImages,
    };

    manifest.fixtures.push(record);
    process.stdout.write(`${fileName}\t${fixture.data.length} bytes\t${digest.slice(0, 12)}\n`);
  }

  await writeFile(
    resolve(options.outputDirectory, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}

const options = parseArguments(process.argv.slice(2));

if (options.help) {
  process.stdout.write(
    [
      'Generate deterministic DocuFlow PDF benchmark fixtures.',
      '',
      'Usage: node scripts/generate-fixtures.mjs [options]',
      '',
      '  --counts 100,500,1000,2000,5000  Page counts to generate',
      '  --out benchmark-fixtures         Output directory',
      '  --seed 1337                      Deterministic content seed',
      '  --help                           Show this help',
      '',
    ].join('\n'),
  );
} else {
  await generate(options);
}
