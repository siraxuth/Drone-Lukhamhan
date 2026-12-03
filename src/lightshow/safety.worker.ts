import { inspectShow, type ShowProject } from './project';

self.onmessage = async ({ data }: MessageEvent<ShowProject>) => {
  self.postMessage(await inspectShow(data));
};
