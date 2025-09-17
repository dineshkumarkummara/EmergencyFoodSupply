let connection;
async function startConnection(token){
    if(connection && connection.state === 'Connected') return;
    connection = new signalR.HubConnectionBuilder()
        .withUrl('/hubs/inventory', { accessTokenFactory: () => token })
        .withAutomaticReconnect()
        .build();

    connection.on('inventoryUpdated', msg => {
        const log = document.getElementById('inventoryLog');
        const li = document.createElement('li');
        li.textContent = new Date().toLocaleTimeString() + ' -> ' + JSON.stringify(msg);
        log.prepend(li);
    });

    try {
        await connection.start();
        document.getElementById('status').textContent = 'Connected';
    } catch (e) {
        console.error(e);
        document.getElementById('status').textContent = 'Error';
        setTimeout(() => startConnection(token), 3000);
    }
}

async function joinLocation(){
    const locId = document.getElementById('locId').value;
    if(!connection || connection.state !== 'Connected') return alert('Connect first');
    await connection.invoke('JoinLocationGroup', parseInt(locId));
}

window.addEventListener('load', () => {
    startConnection();
});
