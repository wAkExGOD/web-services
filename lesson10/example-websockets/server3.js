// https://socket.io/docs/v4/tutorial/introduction - Docs


import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import EventEmitter from 'events';

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, { cors: { origin: '*' } });
const eventEmitter = new EventEmitter();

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

    eventEmitter.once('custom event', (data) => {
        console.log(`EventEmitter: ${data}`);
        io.emit('custom event', data);
    });

    eventEmitter.once('custom event input', (data) => {
        console.log(`Custom event input: ${data}`);
        io.emit('custom event', data);
    });

    socket.onAny((event, ...args) => {
        console.log(`Catch-all event ${event}`, args);
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected');
    });
});

setTimeout(() => {
    eventEmitter.emit('custom event', 'Message from EventEmitter');
}, 5000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Socket.IO server started at http://localhost:${PORT}`);
});