import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

/**
 * Site images live in Neon object storage (S3-compatible), not in the repo.
 *
 * The bucket cannot be made public: this endpoint answers NotImplemented for both ACLs and
 * bucket policies, so an anonymous GET is a 403. Instead of handing the browser expiring
 * signed URLs, the API streams each object with a long cache header, which keeps the keys
 * server-side and keeps the image URLs stable. When the storage variables are absent the
 * route stands down and Express serves the files from public/uploads as before, which is
 * what happens in a local checkout that still has them.
 */
const bucket = process.env['S3_BUCKET'] || 'uploads';
const endpoint = process.env['AWS_ENDPOINT_URL_S3'] || '';
const accessKeyId = process.env['AWS_ACCESS_KEY_ID'] || '';
const secretAccessKey = process.env['AWS_SECRET_ACCESS_KEY'] || '';
const region = process.env['AWS_REGION'] || 'us-east-1';

export const storageConfigured = Boolean(endpoint && accessKeyId && secretAccessKey);

let client: S3Client | null = null;

function getClient(): S3Client {
  if (!client) {
    client = new S3Client({
      endpoint,
      region,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  return client;
}

export type StoredObject = {
  body: NodeJS.ReadableStream;
  contentType: string;
  contentLength?: number;
};

export async function getStoredObject(key: string): Promise<StoredObject | null> {
  if (!storageConfigured) return null;
  try {
    const out = await getClient().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!out.Body) return null;
    return {
      body: out.Body as unknown as NodeJS.ReadableStream,
      contentType: out.ContentType || 'application/octet-stream',
      contentLength: out.ContentLength,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NoSuchKey' || name === 'NotFound') return null;
    console.error('Object storage read failed:', error);
    return null;
  }
}

/**
 * Writes an uploaded image into object storage. Returns false when storage is not
 * configured, so the caller decides what to do instead of silently dropping the file.
 */
export async function putStoredObject(key: string, body: Buffer, contentType: string): Promise<boolean> {
  if (!storageConfigured) return false;
  try {
    await getClient().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    return true;
  } catch (error) {
    console.error('Object storage write failed:', error);
    return false;
  }
}
