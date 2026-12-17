import cluster from "node:cluster";
import crypto from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { NextFunction, Request, Response } from "express";
import * as FF from "../../lib/FF";
import JobQueue from "../../lib/JobQueue";
import type { ResizeJob, ResizeMessage } from "../../lib/JobQueue";
import * as util from "../../lib/util";
import DB from "../DB";

const FORMATS_SUPPORTED = ["mov", "mp4"];
const MAX_DIMENSION = 4096;

// In the cluster mode the queue lives in the primary process
const jobs = cluster.isPrimary ? new JobQueue() : undefined;

const enqueueResize = (job: ResizeJob): void => {
  if (jobs) {
    jobs.enqueue(job);
  } else {
    const message: ResizeMessage = { messageType: "new-resize", data: job };
    process.send?.(message);
  }
};

interface ResizeBody {
  videoId?: unknown;
  width?: unknown;
  height?: unknown;
}

// The video codec only supports even dimensions
const isValidDimension = (value: number): boolean => {
  return value > 0 && value <= MAX_DIMENSION && value % 2 === 0;
};

// Find a video that belongs to the given user
const findUserVideo = (videoId: unknown, userId?: number) => {
  DB.update();
  return DB.videos.find(
    (video) => video.videoId === videoId && video.userId === userId
  );
};

// Return the list of all the videos that a logged in user has uploaded
export const getVideos = (req: Request, res: Response) => {
  DB.update();
  const videos = DB.videos.filter((video) => video.userId === req.userId);

  res.status(200).json(videos);
};

// Upload a video file
export const uploadVideo = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const filenameHeader = req.headers.filename;

  if (typeof filenameHeader !== "string") {
    return next({
      status: 400,
      message: "Please specify the file name in the filename header.",
    });
  }

  // Node.js reads headers as latin1, convert to utf8 to support any language
  const filename = Buffer.from(filenameHeader, "latin1").toString("utf8");
  const { name, ext } = path.parse(filename);
  const extension = ext.substring(1).toLowerCase();

  if (!FORMATS_SUPPORTED.includes(extension)) {
    return next({
      status: 400,
      message: `Only these formats are allowed: ${FORMATS_SUPPORTED.join(", ")}`,
    });
  }

  const videoId = crypto.randomBytes(4).toString("hex");
  const folder = `./storage/${videoId}`;
  const originalPath = `${folder}/original.${extension}`;

  try {
    await fs.mkdir(folder, { recursive: true });

    // Stream the video straight to the disk, without keeping it in memory
    await pipeline(req, createWriteStream(originalPath));

    await FF.makeThumbnail(originalPath, `${folder}/thumbnail.jpg`);
    const dimensions = await FF.getDimensions(originalPath);

    DB.update();
    DB.videos.unshift({
      id: DB.videos.length,
      videoId,
      name,
      extension,
      dimensions,
      userId: req.userId!, // set by the authentication middleware
      extractedAudio: false,
      resizes: {},
    });
    DB.save();

    res.status(201).json({
      status: "success",
      message: "The file was uploaded successfully!",
    });
  } catch (e) {
    await util.deleteFolder(folder);

    // There is nobody to respond to if the client has cancelled the upload
    if ((e as NodeJS.ErrnoException).code !== "ECONNRESET") return next(e);
  }
};

// Extract the audio for a video file (can only be done once per video)
export const extractAudio = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { videoId } = req.query;

  if (typeof videoId !== "string") {
    return next({ status: 400, message: "Please specify a videoId." });
  }

  const video = findUserVideo(videoId, req.userId);

  if (!video) {
    return next({ status: 404, message: "Video not found!" });
  }

  if (video.extractedAudio) {
    return next({
      status: 400,
      message: "The audio has already been extracted for this video.",
    });
  }

  const folder = `./storage/${video.videoId}`;
  const audioPath = `${folder}/audio.aac`;

  try {
    await FF.extractAudio(`${folder}/original.${video.extension}`, audioPath);

    // The data could have changed while FFmpeg was running, so read it again
    const updatedVideo = findUserVideo(videoId, req.userId);
    if (updatedVideo) {
      updatedVideo.extractedAudio = true;
      DB.save();
    }

    res.status(200).json({
      status: "success",
      message: "The audio was extracted successfully!",
    });
  } catch (e) {
    await util.deleteFile(audioPath);
    return next(e);
  }
};

// Resize a video file (creates a new video file)
export const resizeVideo = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const body: ResizeBody = req.body;
  const width = Number(body.width);
  const height = Number(body.height);

  if (!isValidDimension(width) || !isValidDimension(height)) {
    return next({
      status: 400,
      message: `Width and height must be even numbers from 2 to ${MAX_DIMENSION}.`,
    });
  }

  const video = findUserVideo(body.videoId, req.userId);

  if (!video) {
    return next({ status: 404, message: "Video not found!" });
  }

  const dimensions = `${width}x${height}`;

  if (video.resizes[dimensions]) {
    return next({
      status: 400,
      message: "The video has already been resized to these dimensions.",
    });
  }

  video.resizes[dimensions] = { processing: true };
  DB.save();

  enqueueResize({ videoId: video.videoId, width, height });

  res.status(200).json({
    status: "success",
    message: "The video is now being processed!",
  });
};

// Return a video asset to the client
export const getVideoAsset = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const { videoId, type } = req.query;

  if (typeof videoId !== "string" || typeof type !== "string") {
    return next({
      status: 400,
      message: "Please specify both videoId and type.",
    });
  }

  const video = findUserVideo(videoId, req.userId);

  if (!video) {
    return next({ status: 404, message: "Video not found!" });
  }

  const options = { root: `./storage/${video.videoId}` };

  const onFinish = (error?: Error) => {
    // Once the headers are sent, the client has just cancelled the download
    if (error && !res.headersSent) {
      next({ status: 404, message: "Asset not found!" });
    }
  };

  switch (type) {
    case "thumbnail":
      return res.sendFile("thumbnail.jpg", options, onFinish);
    case "original":
      return res.download(
        `original.${video.extension}`,
        `${video.name}.${video.extension}`,
        options,
        onFinish
      );
    case "audio":
      return res.download(
        "audio.aac",
        `${video.name}-audio.aac`,
        options,
        onFinish
      );
    case "resize": {
      const { dimensions } = req.query;

      if (typeof dimensions !== "string") {
        return next({ status: 400, message: "Please specify the dimensions." });
      }

      // Only finished resizes can be downloaded
      if (video.resizes[dimensions]?.processing !== false) {
        return next({ status: 404, message: "Asset not found!" });
      }

      return res.download(
        `${dimensions}.${video.extension}`,
        `${video.name}-${dimensions}.${video.extension}`,
        options,
        onFinish
      );
    }
    default:
      return next({ status: 400, message: "Unknown asset type." });
  }
};
