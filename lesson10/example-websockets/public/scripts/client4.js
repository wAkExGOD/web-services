// https://socket.io/docs/v4/tutorial/introduction - Docs

document.addEventListener('DOMContentLoaded', () => {
    const socket = io.connect('http://localhost:3000');

    document.getElementById('room-join').addEventListener('click', () => {
        const room = document.getElementById('room-name').value;
        socket.emit('join room', room);
    });

    document.getElementById('room-leave').addEventListener('click', () => {
        const room = document.getElementById('room-name').value;
        const messages = document.getElementById('messages');
        messages.innerHTML = '';
        socket.emit('leave room', room);
    });

    document.getElementById('send-message').addEventListener('click', () => {
        const room = document.getElementById('room-name').value;
        const message = document.getElementById('message').value;
        socket.emit('message', { room, message });
    });

    socket.on('message', (msg) => {
        const messages = document.getElementById('messages');
        const messageElement = document.createElement('li');
        messageElement.textContent = msg;
        messages.appendChild(messageElement);
    });
})

