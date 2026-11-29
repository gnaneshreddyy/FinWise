// On-device OCR for UPI screenshots. The image never leaves the browser; only
// the transaction the user confirms is saved.
//
// tesseract.js is bundled but code-split, so it only downloads when someone
// scans a screenshot. Its WASM core and English language data are fetched from
// jsDelivr on first use (tesseract.js defaults, pinned to the installed version).
let workerPromise = null;

async function getWorker(onProgress) {
  if (!workerPromise) {
    workerPromise = import('tesseract.js')
      .then(({ createWorker }) =>
        createWorker('eng', 1, {
          logger: (message) => message.status === 'recognizing text' && onProgress?.(message.progress),
        })
      )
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
