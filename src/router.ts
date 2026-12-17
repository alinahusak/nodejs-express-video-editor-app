import type { Express } from "express";
import * as User from "./controllers/user";
import * as Video from "./controllers/video";
import { authenticate, serveIndex } from "./middleware";

export default (server: Express): void => {
  // ------ Page routes ------ //

  // All the pages share the same index.html file
  server.get(["/", "/login", "/profile"], serveIndex);

  // ------ User routes ------ //

  // Log a user in and give them a token
  server.post("/api/login", User.logUserIn);

  // Log a user out
  server.delete("/api/logout", authenticate, User.logUserOut);

  // Send user info
  server.get("/api/user", authenticate, User.sendUserInfo);

  // Update a user info
  server.put("/api/user", authenticate, User.updateUser);

  // ------ Video routes ------ //

  // Return the list of all the videos that a logged in user has uploaded
  server.get("/api/videos", authenticate, Video.getVideos);

  // Upload a video file
  server.post("/api/upload-video", authenticate, Video.uploadVideo);

  // Extract the audio for a video file (can only be done once per video)
  server.patch("/api/video/extract-audio", authenticate, Video.extractAudio);

  // Resize a video file (creates a new video file)
  server.put("/api/video/resize", authenticate, Video.resizeVideo);

  // Return a video asset to the client
  server.get("/get-video-asset", authenticate, Video.getVideoAsset);
};
