import { extractProjectZIP } from './zip';
const channel = self as unknown as {
  onmessage: (event: MessageEvent<Uint8Array>) => void;
  postMessage: (data: unknown, transfer?: Transferable[]) => void;
};
channel.onmessage = event => {
  try {
    const files = extractProjectZIP(event.data);
    channel.postMessage(
      { files },
      Object.values(files).map(bytes => bytes.buffer as ArrayBuffer),
    );
  } catch (error) {
    channel.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
