// Lille webserver til update-test.ps1: en tom spilside, /health og filerne med den nye version.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const [dir, port] = process.argv.slice(2);
http
  .createServer((req, res) => {
    const name = path.basename(new URL(req.url, "http://x").pathname);
    const file = path.join(dir, name);
    if (name === "" || name === "health") return res.end("<title>OnlineRPG</title>ok");
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Length": fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  })
  .listen(Number(port), "127.0.0.1");
