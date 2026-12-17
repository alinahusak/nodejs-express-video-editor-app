import crypto from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { NextFunction, Request, Response } from "express";
import * as FF from "../../lib/FF";
import * as util from "../../lib/util";
import DB from "../DB";

const FORMATS_SUPPORTED = ["mov", "mp4"];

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
