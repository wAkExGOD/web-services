const socket = io.connect('http://localhost:3000');

console.log({ socket })

function sendMessage() {
    const message = document.getElementById('message').value;
    socket.emit('message1', message);

    socket.emit('message1 ack', message, (response) => {
        console.log(response);
    });

    socket.emit('volatile event', { type: 'custom event input', message: message });

    document.getElementById('message').value = '';
}

socket.on('message', function (message) {
    const newMessage = document.createElement('li');
    newMessage.textContent = message;
    document.getElementById('messages').appendChild(newMessage);
});

socket.once('custom event', function (message) {
    const customEventMessage = document.createElement('li');
    customEventMessage.textContent = `Custom Event: ${message}`;
    document.getElementById('messages').appendChild(customEventMessage);
});

socket.on('custom event input', function (message) {
    const customEventMessage = document.createElement('li');
    customEventMessage.textContent = `Custom Event Input: ${message}`;
    document.getElementById('messages').appendChild(customEventMessage);
});

socket.on('connect_error', (err) => {
    console.error('Error connection:', err.message);
});