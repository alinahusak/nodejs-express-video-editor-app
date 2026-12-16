import type { Express } from "express";
import * as User from "./controllers/user";
import { authenticate } from "./middleware";

export default (server: Express): void => {
  // ------ User routes ------ //

  // Log a user in and give them a token
  server.post("/api/login", User.logUserIn);

  // Log a user out
  server.delete("/api/logout", authenticate, User.logUserOut);
};
