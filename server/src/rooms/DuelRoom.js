
import { Room } from "colyseus";

export class DuelRoom extends Room {
  onCreate() {
    this.maxClients = 2;
    this.players = new Map();
    this.started = false;

    // Player ready
    this.onMessage("player:ready", (client, data = {}) => {
      const player = this.players.get(client.sessionId);
      if (!player) return;

      player.ready = true;

      if (typeof data.name === "string") {
        player.name = data.name.slice(0, 18);
      }

      this.broadcast("room:players", this.getPlayers());

      if (
        this.clients.length === 2 &&
        [...this.players.values()].every(p => p.ready)
      ) {
        this.started = true;

        this.broadcast("match:start", {
          started: true
        });
      }
    });

    // Live kite movement and controls
    this.onMessage("player:input", (client, input = {}) => {
      if (!this.started) return;
      if (!this.players.has(client.sessionId)) return;

      const safeInput = {
        x: Number.isFinite(input.x)
          ? Math.max(0, Math.min(1, input.x))
          : 0.5,

        y: Number.isFinite(input.y)
          ? Math.max(0, Math.min(1, input.y))
          : 0.5,

        pull: input.pull === true
      };

      this.broadcast(
        "player:input",
        {
          sessionId: client.sessionId,
          input: safeInput
        },
        { except: client }
      );
    });

    // Player requests rematch
    this.onMessage("match:rematch", client => {
      const player = this.players.get(client.sessionId);
      if (!player) return;

      player.ready = true;

      if (
        this.clients.length === 2 &&
        [...this.players.values()].every(p => p.ready)
      ) {
        this.started = true;
        this.broadcast("match:start", {
          started: true
        });
      }
    });
  }

  onJoin(client, options = {}) {
    this.players.set(client.sessionId, {
      name: typeof options.name === "string"
        ? options.name.slice(0, 18)
        : "Player",
      ready: false
    });

    this.broadcast("room:players", this.getPlayers());
  }

  onLeave(client) {
    this.players.delete(client.sessionId);
    this.started = false;

    this.broadcast("room:players", this.getPlayers());

    this.broadcast("match:opponent-left", {
      sessionId: client.sessionId
    });
  }

  getPlayers() {
    return [...this.players.entries()].map(
      ([sessionId, player]) => ({
        sessionId,
        name: player.name,
        ready: player.ready
      })
    );
  }
}
