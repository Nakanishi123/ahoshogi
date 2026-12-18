import { parentPort } from "node:worker_threads";
import { MikiriWorkerController } from "./sdk/worker.js";

if (!parentPort) throw new Error("麻雀WorkerはWorker Threadとして起動してください");
const channel = parentPort;
const controller = new MikiriWorkerController((message) => channel.postMessage(message));
channel.on("message", (message) => {
  void controller.handle(message);
});
