import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, { cors: { origin: '*' } });

io.on('connection', (socket) => { 
    console.log('a user connected');

    socket.on('join room', (room) => {
        socket.join(room);
        console.log(`User joined room: ${room}`);
        socket.to(room).emit('message', `User joined room: ${room}`);
    });

    socket.on('leave room', (room) => {
        socket.leave(room);
        console.log(`User left room: ${room}`);
        socket.to(room).emit('message', `User left room: ${room}`);
    });

    socket.on('message', (data) => {
        console.log(`Message from ${data.room}: ${data.message}`);
        io.to(data.room).emit('message', data.message);
    });

    socket.on('disconnect', () => {
        console.log('user disconnected');
    });
});

const PORT = process.env.PORT || 3000;
server.listen(3000, () => {
    console.log(`Socket.IO server started at http://localhost:${PORT}`);
});