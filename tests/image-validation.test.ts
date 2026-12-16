import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IMAGE_EXTENSIONS,
  declaredTypeMatchesContent,
  sniffImageType,
} from '../src/server/modules/imageValidation.ts';

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(16, 0x01),
]);
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16, 0x02)]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0x00, 0x00, 0x00]), Buffer.from('WEBP'), Buffer.alloc(8)]);

test('the real image signatures are recognised', () => {
  assert.equal(sniffImageType(png), 'image/png');
  assert.equal(sniffImageType(jpeg), 'image/jpeg');
  assert.equal(sniffImageType(webp), 'image/webp');
});

test('a file that only claims to be an image is refused', () => {
  const html = Buffer.from('<html><script>alert(1)</script></html>');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  const gif = Buffer.from('GIF89a........');
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  const empty = Buffer.alloc(0);
  const truncated = Buffer.from([0xff, 0xd8]);
  for (const buffer of [html, svg, gif, zip, empty, truncated]) {
    assert.equal(sniffImageType(buffer), null, `expected ${buffer.subarray(0, 8).toString('hex')} to be refused`);
  }
});

test('a declared type must match the content', () => {
  assert.equal(declaredTypeMatchesContent('image/png', 'image/png'), true);
  assert.equal(declaredTypeMatchesContent('IMAGE/PNG', 'image/png'), true);
  assert.equal(declaredTypeMatchesContent('image/png', 'image/jpeg'), false);
  assert.equal(declaredTypeMatchesContent('image/jpeg', null), false);
});

test('the stored extension follows the sniffed type, never the header', () => {
  assert.equal(IMAGE_EXTENSIONS['image/jpeg'], '.jpg');
  assert.equal(IMAGE_EXTENSIONS['image/png'], '.png');
  assert.equal(IMAGE_EXTENSIONS['image/webp'], '.webp');
});
