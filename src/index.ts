import path from "node:path";
import express from "express";

const PORT = 8060;

const server = express();

// ------ Middlewares ------ //

// For serving static files
server.use(express.static(path.resolve("./public")));

// For parsing JSON body
server.use(express.json());

server.listen(PORT, () => {
  console.log(`Server has started on port ${PORT}`);
});
