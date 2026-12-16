import type { RequestHandler } from "express";
import DB from "../DB";

// Find the token among all the cookies, e.g. "theme=dark; token=abc123"
const getToken = (cookieHeader = ""): string | undefined => {
  const prefix = "token=";
  return cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
};

// Only let the request through if it belongs to a logged in user
export const authenticate: RequestHandler = (req, res, next) => {
  const token = getToken(req.headers.cookie);

  DB.update();
  const session = DB.sessions.find((session) => session.token === token);

  if (!session) {
    return next({ status: 401, message: "Unauthorized" });
  }

  req.userId = session.userId;
  req.token = session.token;
  next();
};
