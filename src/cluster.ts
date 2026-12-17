import cluster from "node:cluster";
import os from "node:os";
import JobQueue from "../lib/JobQueue";
import type { ResizeMessage } from "../lib/JobQueue";

if (cluster.isPrimary) {
  // The only queue in the whole cluster, so the jobs still run one by one
  const jobs = new JobQueue();
  const startedWorkers = new Set<number>();

  const coreCount = os.availableParallelism();
  for (let i = 0; i < coreCount; i++) {
    cluster.fork();
  }

  cluster.on("listening", (worker) => {
    startedWorkers.add(worker.id);
  });

  cluster.on("message", (worker, message: Partial<ResizeMessage>) => {
    if (message.messageType === "new-resize" && message.data) {
      jobs.enqueue(message.data);
    }
  });

  cluster.on("exit", (worker, code, signal) => {
    const reason = signal ?? code;

    // A worker that could not even start would fail again and again
    if (!startedWorkers.delete(worker.id)) {
      console.error(`Worker ${worker.process.pid} failed to start (${reason}).`);
      return;
    }

    console.log(`Worker ${worker.process.pid} died (${reason}). Restarting...`);
    cluster.fork();
  });
} else {
  require("./index");
}
