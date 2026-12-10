import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
const client = () =>
  new S3Client({
    region: 'auto',
    endpoint: process.env.R2_ENDPOINT,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    },
  });
function bucket() {
  if (!process.env.STUDIO_ASSET_BUCKET)
    throw new Error('ต้องตั้ง STUDIO_ASSET_BUCKET เป็น bucket ส่วนตัวก่อนซิงก์โมเดล');
  return process.env.STUDIO_ASSET_BUCKET;
}
export async function putStudioAsset(key: string, bytes: Uint8Array) {
  await client().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: bytes,
      ContentType: 'application/octet-stream',
    }),
  );
}
export async function readStudioAsset(key: string) {
  return (
    await client().send(new GetObjectCommand({ Bucket: bucket(), Key: key }))
  ).Body?.transformToByteArray();
}
