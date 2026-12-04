// https://socket.io/docs/v4/tutorial/introduction - Docs


import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, { cors: { origin: '*' } });

io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (token === socket.handshake.auth.token) {
        next();
    } else {
        next(new Error('Authentication error'));
    }
});

io.on('connection', (socket) => {
    console.log('Client connected');
    console.log({ socket });

    socket.on('error', (err) => {
        console.error('Error:', err.message);
    });

    socket.on('message1', (message) => {
        console.log('Message received:', message);

        io.emit('message', message);
    });

    socket.on('message1 ack', (message, callback) => {
        console.log('Confirmation message: ' + message);
        io.emit('message1', message);
        callback('Message delivered');
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected');
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Socket.IO server started at http://localhost:${PORT}`);
});