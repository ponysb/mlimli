// Binary file bodies are streamed end-to-end; this is a byte limit, not a JSON limit.
export const SSH_UPLOAD_MAX_BYTES = 1024 ** 3;
export function validateSshUploadSize(size) {
  if (!Number.isSafeInteger(size) || size < 0) throw new Error('上传文件大小无效');
  if (size > SSH_UPLOAD_MAX_BYTES) throw new Error('单文件不能超过 1 GB');
  return size;
}
