import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import DB from "../DB";

interface LoginBody {
  username: string;
  password: string;
}

interface UpdateUserBody {
  username?: unknown;
  name?: unknown;
  password?: unknown;
}

const isFilledString = (value: unknown): value is string => {
  return typeof value === "string" && value.trim() !== "";
};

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

// Send the info of the logged in user
export const sendUserInfo = (req: Request, res: Response, next: NextFunction) => {
  DB.update();
  const user = DB.users.find((user) => user.id === req.userId);

  if (!user) {
    return next({ status: 401, message: "Unauthorized" });
  }

  res.status(200).json({ username: user.username, name: user.name });
};

// Update the username, name and, optionally, password of the logged in user
export const updateUser = (req: Request, res: Response, next: NextFunction) => {
  const { username, name, password }: UpdateUserBody = req.body;

  if (!isFilledString(username) || !isFilledString(name)) {
    return next({ status: 400, message: "Please specify both username and name." });
  }

  if (password !== undefined && typeof password !== "string") {
    return next({ status: 400, message: "The password must be a string." });
  }

  DB.update();
  const user = DB.users.find((user) => user.id === req.userId);

  if (!user) {
    return next({ status: 401, message: "Unauthorized" });
  }

  const isTaken = DB.users.some(
    (other) => other.id !== user.id && other.username === username
  );
  if (isTaken) {
    return next({ status: 409, message: "This username is already taken." });
  }

  user.username = username;
  user.name = name;

  // Only update the password if it is provided
  if (password) {
    user.password = password;
  }

  DB.save();

  res.status(200).json({
    username: user.username,
    name: user.name,
    password_status: password ? "updated" : "not updated",
  });
};
