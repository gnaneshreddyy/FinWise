// On-device OCR for UPI screenshots. The image never leaves the browser; only
// the transaction the user confirms is saved.
//
// tesseract.js (WASM) is loaded on first use from a pinned CDN build so it stays
// out of the main bundle. To bundle it instead: npm install tesseract.js and
// replace the dynamic import with `import('tesseract.js')`.
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js';

let workerPromise = null;

async function getWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = import(/* @vite-ignore */ TESSERACT_URL)
      .then((module) => (module.createWorker || module.default.createWorker)('eng', 1, {
        logger: (message) => message.status === 'recognizing text' && onProgress?.(message.progress),
      }))
      .catch((error) => {
        workerPromise = null;
        throw new Error(`Could not load the text reader (${error.message}). Check your connection and try again.`);
      });
  }
  return workerPromise;
}

export async function readImageText(file, onProgress) {
  const worker = await getWorker(onProgress);
  const { data } = await worker.recognize(file);
  return data.text || '';
}
