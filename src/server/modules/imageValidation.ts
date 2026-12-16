/**
 * Content sniffing for uploaded images.
 *
 * The browser's `Content-Type` header is whatever the client chooses to send, so a file
 * that claims to be a PNG can be anything at all. These helpers read the leading bytes and
 * decide from the content itself; the declared type is only used to reject early.
 */

export type SniffedImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function sniffImageType(buffer: Buffer | Uint8Array): SniffedImageType | null {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export const IMAGE_EXTENSIONS: Record<SniffedImageType, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

/**
 * True when the declared MIME type and the actual content agree. A mismatch is refused
 * rather than silently corrected, because the two disagreeing is itself a signal.
 */
export function declaredTypeMatchesContent(declared: string, content: SniffedImageType | null): boolean {
  if (!content) return false;
  return declared.trim().toLowerCase() === content;
}
