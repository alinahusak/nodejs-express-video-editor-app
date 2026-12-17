# Node.js Express Video Editor App

A REST API where users keep their own video library. Upload a clip and the server creates a preview image, detects its size, pulls out the sound track and makes smaller or larger copies of it.

Written in TypeScript on top of Express. There is no external database and no separate FFmpeg installation: data is stored in JSON files, and FFmpeg comes with the npm packages.

## Quick start

You need Node.js 18.14 or newer.

```bash
npm install
npm run dev
```

The server listens on http://localhost:8060. On the first start it creates the `data/` folder with a demo account:

| Username | Password |
| --- | --- |
| `liam23` | `string` |

Run the commands from the project root, because all the data paths are relative to it.

## Try it out

The commands below are for Bash. Put any `clip.mp4` next to you and replace `VIDEO_ID` with the `videoId` from step 3.

```bash
# 1. Log in and remember the cookie
curl -c cookies.txt -X POST http://localhost:8060/api/login \
  -H "Content-Type: application/json" \
  -d '{"username":"liam23","password":"string"}'

# 2. Upload a video
curl -b cookies.txt -X POST http://localhost:8060/api/upload-video \
  -H "filename: clip.mp4" --data-binary @clip.mp4

# 3. Find its videoId
curl -b cookies.txt http://localhost:8060/api/videos

# 4. Order a 320x180 copy
curl -b cookies.txt -X PUT http://localhost:8060/api/video/resize \
  -H "Content-Type: application/json" \
  -d '{"videoId":"VIDEO_ID","width":320,"height":180}'

# 5. Download it when it is ready
curl -b cookies.txt -o small.mp4 \
  "http://localhost:8060/get-video-asset?videoId=VIDEO_ID&type=resize&dimensions=320x180"
```

## Endpoints

Everything except the login requires the `token` cookie, and users can only reach their own videos. Errors look like `{ "error": "message" }`.

### Account

| Request | What it does |
| --- | --- |
| `POST /api/login` | Starts a session. Body: `username`, `password` |
| `DELETE /api/logout` | Ends the current session, other devices stay logged in |
| `GET /api/user` | Returns the username and name |
| `PUT /api/user` | Changes the profile. Body: `username`, `name` and an optional `password` |

### Videos

| Request | What it does |
| --- | --- |
| `GET /api/videos` | Lists your videos with their dimensions and resizes |
| `POST /api/upload-video` | Uploads an `mp4` or `mov` file. The body is the file itself, its name goes to the `filename` header |
| `PATCH /api/video/extract-audio?videoId=` | Saves the sound track, once per video |
| `PUT /api/video/resize` | Queues a resize. Body: `videoId`, `width`, `height` (even numbers, up to 4096) |
| `GET /get-video-asset?videoId=&type=` | Returns a file, see the types below |

| `type` | File |
| --- | --- |
| `thumbnail` | Preview image |
| `original` | The uploaded video |
| `audio` | Extracted sound track |
| `resize` | Resized copy, also needs `&dimensions=320x180` |

## How it works

**Uploads** are streamed straight to the disk, so a large file does not fill the memory. If anything fails on the way, the unfinished folder is removed.

**Resizing** is slow, so the API answers immediately and the work goes to a queue that handles one video at a time. A resize is ready when its `processing` flag in `GET /api/videos` becomes `false`. Jobs interrupted by a restart are picked up again, failed ones are removed and can be requested once more.

**Cluster mode** starts one server process per CPU core. The workers answer the requests, while the primary process owns the only resize queue and replaces the workers that crash.

Files of each video live together:

```text
storage/<videoId>/
  original.mp4
  thumbnail.jpg
  audio.aac
  320x180.mp4
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with auto-restart |
| `npm run dev:cluster` | The same in cluster mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm run start:cluster` | Run the compiled server in cluster mode |
| `npm run typecheck` | Check the types without compiling |

## Where to look in the code

| Path | Responsibility |
| --- | --- |
| `src/index.ts` | Express setup and error handling |
| `src/cluster.ts` | Cluster mode entry point |
| `src/router.ts` | List of all the routes |
| `src/controllers/` | Request handlers for users and videos |
| `src/middleware/` | Session check and page serving |
| `src/DB.ts` | Reading and writing the JSON files |
| `lib/FF.ts` | FFmpeg and FFprobe commands |
| `lib/JobQueue.ts` | Resize queue |
| `public/` | Placeholder page for `/`, `/login` and `/profile` |

## Limitations

This is a learning project and is not ready for production:

- Passwords are stored as plain text and sessions never expire.
- JSON files have no locking, so simultaneous writes in cluster mode can overwrite each other.
- There is no upload size limit.
- There is no sign-up: new users are added to `data/users` by hand.
- Audio is copied without conversion, so extraction expects a video with an AAC sound track.
