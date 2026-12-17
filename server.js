const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

// Route qui liste automatiquement tous tes fichiers .mp3 (à la racine et dans public/beats)
app.get('/api/beats', (req, res) => {
  const beats = [];
  const rootFiles = fs.readdirSync(__dirname);
  rootFiles.forEach(file => {
    if (file.toLowerCase().endsWith('.mp3')) {
      beats.push({ name: file.replace('.mp3', ''), url: '/' + encodeURIComponent(file) });
    }
  });
  const beatsDir = path.join(__dirname, 'public', 'beats');
  if (fs.existsSync(beatsDir)) {
    fs.readdirSync(beatsDir).forEach(file => {
      if (file.toLowerCase().endsWith('.mp3')) {
        beats.push({ name: file.replace('.mp3', ''), url: '/beats/' + encodeURIComponent(file) });
      }
    });
  }
  res.json(beats);
});

let waitingRapper = null;
let activeBattle = null;

io.on('connection', (socket) => {
  if (activeBattle) {
    socket.emit('battle-state', activeBattle);
  }

  socket.on('join-rapper', (data) => {
    if (activeBattle) {
      socket.emit('error-msg', 'Un battle est déjà en cours ! Vote en attendant.');
      return;
    }

    if (!waitingRapper) {
      waitingRapper = { id: socket.id, beat: data.beat, beatName: data.beatName, name: data.name || 'MC Street' };
      socket.emit('waiting', 'En attente d’un adversaire dans la rue...');
    } else if (waitingRapper.id !== socket.id) {
      activeBattle = {
        rapper1: waitingRapper,
        rapper2: { id: socket.id, name: data.name || 'MC Challenger' },
        beat: waitingRapper.beat,
        beatName: waitingRapper.beatName,
        votes: { r1: 0, r2: 0 }
      };
      waitingRapper = null;
      io.emit('battle-start', activeBattle);
    }
  });

  socket.on('watcher-join', () => {
    if (activeBattle) {
      io.to(activeBattle.rapper1.id).emit('watcher-request', socket.id);
      io.to(activeBattle.rapper2.id).emit('watcher-request', socket.id);
    }
  });

  socket.on('signal', (data) => {
    io.to(data.to).emit('signal', { from: socket.id, signal: data.signal, role: data.role });
  });

  socket.on('vote', (target) => {
    if (!activeBattle) return;
    if (target === 'r1') activeBattle.votes.r1++;
    if (target === 'r2') activeBattle.votes.r2++;
    io.emit('update-votes', activeBattle.votes);
  });

  socket.on('end-battle', () => {
    activeBattle = null;
    io.emit('battle-ended');
  });

  socket.on('disconnect', () => {
    if (waitingRapper && waitingRapper.id === socket.id) waitingRapper = null;
    if (activeBattle && (activeBattle.rapper1.id === socket.id || activeBattle.rapper2.id === socket.id)) {
      activeBattle = null;
      io.emit('battle-ended');
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Serveur lancé sur le port ${PORT}`));
