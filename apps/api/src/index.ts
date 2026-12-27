import http from 'node:http';
import { Server } from 'socket.io';
import { config } from './config';
import { store } from './db';
import { createApp } from './app';
import { seed } from './seed';
import { log } from './log';

await store.connect();
const users = await store.all('users');
if (!users.length) await seed(store);

const app = createApp(store);
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: config.clientOrigin.split(',').map((s) => s.trim()), credentials: true } });

io.on('connection', (socket) => {
  socket.on('tour:join', (room: string) => {
    void socket.join(room);
    socket.to(room).emit('tour:peer', { id: socket.id });
  });
  socket.on('tour:pose', (payload: { room: string; x: number; z: number; yaw: number; name: string }) => {
    socket.to(payload.room).emit('tour:pose', { id: socket.id, ...payload });
  });
  socket.on('disconnect', () => {
    io.emit('tour:leave', { id: socket.id });
  });
});

server.listen(config.port, () => {
  log.info({ port: config.port, groqConfigured: Boolean(config.groqKey?.trim()), groqModel: config.groqModel }, `API listening on http://localhost:${config.port}  docs http://localhost:${config.port}/api/docs`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
