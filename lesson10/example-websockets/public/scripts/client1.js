const socket = io.connect('http://localhost:3000');

console.log({ socket })

function sendMessage() {
    const message = document.getElementById('message').value;
    socket.emit('message1', message);
    document.getElementById('message').value = '';
}

socket.on('message', function (message) {
    const newMessage = document.createElement('li');
    newMessage.textContent = message;
    document.getElementById('messages').appendChild(newMessage);
});

socket.on('connect_error', (err) => {
    console.error('Error connection:', err.message);
});