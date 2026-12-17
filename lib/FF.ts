import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import ffprobe from "ffprobe-static";
import type { Dimensions } from "../src/types";

// Run a program and resolve with everything it printed to stdout
const run = (command: string, args: string[]): Promise<string> => {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });

    let output = "";
    let errorOutput = "";

    child.stdout.on("data", (data: Buffer) => {
      output += data.toString("utf8");
    });

    child.stderr.on("data", (data: Buffer) => {
      errorOutput += data.toString("utf8");
    });

    child.on("error", reject);

    child.on("close", (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(new Error(`${command} exited with code ${code}: ${errorOutput}`));
      }
    });
  });
};

const runFFmpeg = async (args: string[]): Promise<void> => {
  if (!ffmpegPath) {
    throw new Error("FFmpeg is not available for this platform.");
  }

  // Only print errors and overwrite the target file if it exists
  await run(ffmpegPath, ["-loglevel", "error", "-y", ...args]);
};

// Save one representative frame from the beginning of the video as an image
export const makeThumbnail = (
  fullPath: string,
  thumbnailPath: string
): Promise<void> => {
  // ffmpeg -i video.mp4 -vf thumbnail -frames:v 1 thumbnail.jpg
  return runFFmpeg([
    "-i",
    fullPath,
    "-vf",
    "thumbnail",
    "-frames:v",
    "1",
    thumbnailPath,
  ]);
};

export const getDimensions = async (fullPath: string): Promise<Dimensions> => {
  // ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 video.mp4
  const output = await run(ffprobe.path, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    fullPath,
  ]);

  const [width, height] = output.trim().split(",").map(Number);

  if (!width || !height) {
    throw new Error(`Could not detect the dimensions of ${fullPath}`);
  }

  return { width, height };
};

export const extractAudio = (
  originalVideoPath: string,
  targetAudioPath: string
): Promise<void> => {
  // ffmpeg -i video.mp4 -vn -c:a copy audio.aac
  return runFFmpeg([
    "-i",
    originalVideoPath,
    "-vn",
    "-c:a",
    "copy",
    targetAudioPath,
  ]);
};

export const resize = (
  originalVideoPath: string,
  targetVideoPath: string,
  width: number,
  height: number
): Promise<void> => {
  // ffmpeg -i video.mp4 -vf scale=320:240 -c:a copy -threads 2 320x240.mp4
  return runFFmpeg([
    "-i",
    originalVideoPath,
    "-vf",
    `scale=${width}:${height}`,
    "-c:a",
    "copy",
    "-threads",
    "2",
    targetVideoPath,
  ]);
};
