
import http from "node:http";
import express from "express";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { DuelRoom } from "./rooms/DuelRoom.js";

const app = express();

app.get("/", (req, res) => {
  res.json({
    name: "Patang Baaz Multiplayer",
    status: "online"
  });
});

const httpServer = http.createServer(app);

const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer
  })
});

gameServer.define("duel", DuelRoom);

const port = Number(process.env.PORT || 2567);

gameServer.listen(port);

console.log("Patang Baaz server running on " + port);
