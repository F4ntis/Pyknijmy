/**
 * Zegar gry. W karcie w tle przeglądarka spowalnia `setInterval` do ok. 1 raz na sekundę,
 * a w Web Workerze nie — dlatego Host liczy czas w workerze.
 */
export function startTicker(callback: () => void, ms: number): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = callback;
    return () => worker.terminate();
  } catch {
    // Testy i przeglądarki bez workerów.
    const id = setInterval(callback, ms);
    return () => clearInterval(id);
  }
}
