let worker: Worker | undefined;
let serial = 0;
export function infer<T>(input: object): Promise<T> {
  return new Promise((resolve, reject) => {
    const w = worker ??= new Worker('/analyst.js', {type:'module'});
    const id = ++serial;
    function cleanup() {
      clearTimeout(timer);
      w.removeEventListener('message', receive);
      w.removeEventListener('error', fail);
    }
    function fail() {
      cleanup();
      w.terminate();
      if (worker === w) worker = undefined;
      reject(new Error('On-device model unavailable. Check your network and retry.'));
    }
    function receive(event: MessageEvent) {
      if (event.data.id !== id) return;
      cleanup();
      if (event.data.error) reject(new Error('Model download or inference failed.'));
      else resolve(event.data.result);
    }
    const timer = window.setTimeout(fail, 150000);
    w.addEventListener('message', receive);
    w.addEventListener('error', fail);
    w.postMessage({...input,id});
  });
}
