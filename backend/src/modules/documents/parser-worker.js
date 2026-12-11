import { parentPort, workerData } from 'node:worker_threads';
import { extractText } from './extract.js';

try {
  parentPort.postMessage({ type: 'extracted', text: await extractText(Buffer.from(workerData.bytes), workerData.ext) });
} catch (error) {
  parentPort.postMessage({ type: 'extracted', error: error.message });
}
