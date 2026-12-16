import fs from "node:fs";
import type { Session, User, Video } from "./types";

const dataFolder = "./data";
const videosPath = `${dataFolder}/videos`;
const usersPath = `${dataFolder}/users`;
const sessionsPath = `${dataFolder}/sessions`;

// Demo account, written only when the users file does not exist yet
const defaultUsers: User[] = [
  { id: 1, name: "Liam Brown", username: "liam23", password: "string" },
];

// Create a data file with the initial content, existing files are left untouched
const createIfMissing = (filePath: string, content: unknown[]): void => {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(content));
  }
};

class DB {
  videos: Video[] = [];
  users: User[] = [];
  sessions: Session[] = [];

  constructor() {
    fs.mkdirSync(dataFolder, { recursive: true });
    createIfMissing(videosPath, []);
    createIfMissing(usersPath, defaultUsers);
    createIfMissing(sessionsPath, []);

    this.update();
  }

  // Read the latest data from the files
  update(): void {
    this.videos = JSON.parse(fs.readFileSync(videosPath, "utf8"));
    this.users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
    this.sessions = JSON.parse(fs.readFileSync(sessionsPath, "utf8"));
  }

  // Write the current data to the files
  save(): void {
    fs.writeFileSync(videosPath, JSON.stringify(this.videos));
    fs.writeFileSync(usersPath, JSON.stringify(this.users));
    fs.writeFileSync(sessionsPath, JSON.stringify(this.sessions));
  }
}

const db = new DB();

export default db;
