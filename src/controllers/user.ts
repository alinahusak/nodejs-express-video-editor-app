import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import DB from "../DB";

interface LoginBody {
  username: string;
  password: string;
}

// Log a user in and give them a token
export const logUserIn = (req: Request, res: Response, next: NextFunction) => {
  const { username, password }: LoginBody = req.body;

  DB.update();
  const user = DB.users.find((user) => user.username === username);

  if (!user || user.password !== password) {
    return next({ status: 401, message: "Invalid username or password." });
  }

  // At this point, we know that the client is who they say they are
  const token = crypto.randomBytes(32).toString("hex");

  DB.sessions.push({ userId: user.id, token });
  DB.save();

  res.setHeader("Set-Cookie", `token=${token}; Path=/; HttpOnly`);
  res.status(200).json({ message: "Logged in successfully!" });
};

// Log a user out, other devices of the same user stay logged in
export const logUserOut = (req: Request, res: Response) => {
  DB.update();
  DB.sessions = DB.sessions.filter((session) => session.token !== req.token);
  DB.save();

  res.setHeader(
    "Set-Cookie",
    "token=deleted; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT"
  );
  res.status(200).json({ message: "Logged out successfully!" });
};
