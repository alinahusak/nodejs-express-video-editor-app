import DB from "../src/DB";
import * as FF from "./FF";
import * as util from "./util";

export interface ResizeJob {
  videoId: string;
  width: number;
  height: number;
}

// Sent by the cluster workers to the primary process, which owns the queue
export interface ResizeMessage {
  messageType: "new-resize";
  data: ResizeJob;
}

// Runs the resize jobs one by one, so FFmpeg does not take up all the CPU
export default class JobQueue {
  private jobs: ResizeJob[] = [];
  private isRunning = false;

  constructor() {
    this.restoreUnfinishedJobs();
  }

  enqueue(job: ResizeJob): void {
    this.jobs.push(job);
    void this.run();
  }

  // Put the jobs that were interrupted by a server restart back in the queue
  private restoreUnfinishedJobs(): void {
    DB.update();

    for (const { videoId, resizes } of DB.videos) {
      for (const [dimensions, { processing }] of Object.entries(resizes)) {
        if (processing) {
          const [width, height] = dimensions.split("x").map(Number);
          this.enqueue({ videoId, width, height });
        }
      }
    }
  }

  private async run(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;

    let job: ResizeJob | undefined;
    while ((job = this.jobs.shift())) {
      try {
        await this.execute(job);
        console.log(`Done resizing! Jobs remaining: ${this.jobs.length}`);
      } catch (e) {
        console.error("Failed to resize a video:", e);
      }
    }

    this.isRunning = false;
  }

  private async execute({ videoId, width, height }: ResizeJob): Promise<void> {
    const dimensions = `${width}x${height}`;

    DB.update();
    const video = DB.videos.find((video) => video.videoId === videoId);
    if (!video) return;

    const folder = `./storage/${videoId}`;
    const targetPath = `${folder}/${dimensions}.${video.extension}`;
    let isDone = false;

    try {
      await FF.resize(
        `${folder}/original.${video.extension}`,
        targetPath,
        width,
        height
      );
      isDone = true;
    } finally {
      if (!isDone) await util.deleteFile(targetPath);

      // The data could have changed while FFmpeg was running, so read it again
      DB.update();
      const updatedVideo = DB.videos.find((video) => video.videoId === videoId);
      if (updatedVideo) {
        if (isDone) {
          updatedVideo.resizes[dimensions] = { processing: false };
        } else {
          // Forget the failed resize, so the user can request it again
          delete updatedVideo.resizes[dimensions];
        }
        DB.save();
      }
    }
  }
}
