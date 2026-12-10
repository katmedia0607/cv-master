import { fileURLToPath } from 'node:url';

// Tính từ vị trí file, không phụ thuộc thư mục đang mở trong terminal.
export const frontendRoot = fileURLToPath(new URL('../../../frontend/', import.meta.url));
export const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
