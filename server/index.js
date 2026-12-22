import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { createEngine } from './engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const clientDist = path.resolve(__dirname, '../client/dist');

const app = express();
app.disable('x-powered-by');
app.get('/health', (_req, res) => res.json({ ok: true }));

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  maxHttpBufferSize: 16_384,
});

function dispatch(commands) {
  for (const cmd of commands) {
    if (cmd.type === 'emit_socket') {
      io.to(cmd.socketId).emit(cmd.event, cmd.payload);
    } else if (cmd.type === 'emit_player') {
      const targetSocketId = engine.getSocketIdForPlayer(cmd.playerId);
      if (targetSocketId) io.to(targetSocketId).emit(cmd.event, cmd.payload);
    } else if (cmd.type === 'emit_room') {
      const target = cmd.exceptSocketId ? io.to(cmd.roomId).except(cmd.exceptSocketId) : io.to(cmd.roomId);
      target.emit(cmd.event, cmd.payload);
    } else if (cmd.type === 'join_room') {
      io.sockets.sockets.get(cmd.socketId)?.join(cmd.roomId);
    } else if (cmd.type === 'leave_room') {
      io.sockets.sockets.get(cmd.socketId)?.leave(cmd.roomId);
    } else if (cmd.type === 'disconnect_socket') {
      io.sockets.sockets.get(cmd.socketId)?.disconnect(true);
    }
  }
}

const engine = createEngine({ onAsyncCommands: dispatch });

function safeHandle(socket, fn) {
  try {
    dispatch(fn());
  } catch (err) {
    console.error(`[socket ${socket.id}] handler error:`, err);
  }
}

io.on('connection', (socket) => {
  socket.on('time:ping', (ack) => {
    if (typeof ack !== 'function') return;
    if (!engine.allowPing(socket.id)) return;
    ack(Date.now());
  });

  socket.on('session:hello', (payload) => safeHandle(socket, () => engine.hello(socket.id, payload)));
  socket.on('invite:send', (payload) => safeHandle(socket, () => engine.inviteSend(socket.id, payload)));
  socket.on('invite:cancel', (payload) => safeHandle(socket, () => engine.inviteCancel(socket.id, payload)));
  socket.on('invite:respond', (payload) => safeHandle(socket, () => engine.inviteRespond(socket.id, payload)));
  socket.on('lobby:update', (payload) => safeHandle(socket, () => engine.lobbyUpdate(socket.id, payload)));
  socket.on('lobby:start', (payload) => safeHandle(socket, () => engine.lobbyStart(socket.id, payload)));
  socket.on('race:progress', (payload) => safeHandle(socket, () => engine.raceProgress(socket.id, payload)));
  socket.on('match:retry', (payload) => safeHandle(socket, () => engine.matchRetry(socket.id, payload)));
  socket.on('rematch:cancel', (payload) => safeHandle(socket, () => engine.rematchCancel(socket.id, payload)));
  socket.on('rematch:respond', (payload) => safeHandle(socket, () => engine.rematchRespond(socket.id, payload)));
  socket.on('match:exit', (payload) => safeHandle(socket, () => engine.matchExit(socket.id, payload)));
  socket.on('disconnect', () => safeHandle(socket, () => engine.disconnect(socket.id)));
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`TypeDuel server listening on http://0.0.0.0:${PORT}`);
});
