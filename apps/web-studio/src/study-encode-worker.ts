/// <reference lib="webworker" />
import { encodeProject, type MakeupProject } from '../../../packages/project-io/src/archive';

const worker = self as unknown as DedicatedWorkerGlobalScope;
worker.onmessage = async (event: MessageEvent<MakeupProject>) => {
  try {
    const bytes = await encodeProject(event.data);
    worker.postMessage({ bytes }, [bytes.buffer]);
  } catch (error) {
    worker.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
