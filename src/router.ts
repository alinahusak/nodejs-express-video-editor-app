import type { Express } from "express";
import * as User from "./controllers/user";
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
};
