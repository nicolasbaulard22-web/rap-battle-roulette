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

function getBattleBeats() {
  const beats = [];
  fs.readdirSync(__dirname).forEach(file => {
    if (file.toLowerCase().endsWith('.mp3') && file.toLowerCase() !== 'intro.mp3') {
      beats.push({ name: file.replace('.mp3', ''), url: '/' + encodeURIComponent(file) });
    }
  });
  const beatsDir = path.join(__dirname, 'public', 'beats');
  if (fs.existsSync(beatsDir)) {
    fs.readdirSync(beatsDir).forEach(file => {
      if (file.toLowerCase().endsWith('.mp3') && file.toLowerCase() !== 'intro.mp3') {
        beats.push({ name: file.replace('.mp3', ''), url: '/beats/' + encodeURIComponent(file) });
      }
    });
  }
  return beats;
}

app.get('/api/beats', (req, res) => {
  res.json(getBattleBeats());
});

const winsBySocket = {};
let waitingRapper = null;
let activeBattle = null;
let lastBeatUrl = null;
let battleTimer = null;

function pickRandomBeat() {
  const beats = getBattleBeats();
  if (beats.length === 0) return { name: 'Mystik 2', url: '/Mystik%202.mp3' };
  if (beats.length === 1) return beats[0];
  let chosen;
  do {
    chosen = beats[Math.floor(Math.random() * beats.length)];
  } while (chosen.url === lastBeatUrl);
  lastBeatUrl = chosen.url;
  return chosen;
}

function broadcastOnlineCount() {
  io.emit('online-count', io.engine.clientsCount);
}

function startBattleCountdown() {
  clearInterval(battleTimer);
  let timeLeft = 120; // 2 minutes (1 min par rappeur)
  io.emit('timer-tick', timeLeft);

  battleTimer = setInterval(() => {
    timeLeft--;
    io.emit('timer-tick', timeLeft);
    if (timeLeft <= 0) {
      clearInterval(battleTimer);
      io.emit('timer-end');
    }
  }, 1000);
}

io.on('connection', (socket) => {
  if (!winsBySocket[socket.id]) winsBySocket[socket.id] = 0;
  broadcastOnlineCount();

  if (activeBattle) {
    socket.emit('battle-state', activeBattle);
  }

  socket.on('join-rapper', (data) => {
    if (activeBattle) {
      socket.emit('error-msg', 'Un battle est deja en cours ! Vote en attendant la fin.');
      return;
    }

    const rapperInfo = {
      id: socket.id,
      name: data.name || 'MC Street',
      wins: winsBySocket[socket.id] || 0,
      filter: data.filter || ''
    };

    if (!waitingRapper) {
      waitingRapper = rapperInfo;
      socket.emit('waiting', 'En attente d’un adversaire dans la rue...');
    } else if (waitingRapper.id !== socket.id) {
      const randomBeat = pickRandomBeat();
      activeBattle = {
        rapper1: waitingRapper,
        rapper2: rapperInfo,
        beat: randomBeat.url,
        beatName: randomBeat.name,
        ready: { r1: false, r2: false },
        started: false,
        votes: { r1: 0, r2: 0 }
      };
      waitingRapper = null;
      io.emit('battle-matched', activeBattle);
    }
  });

  socket.on('accept-battle', () => {
    if (!activeBattle || activeBattle.started) return;

    if (socket.id === activeBattle.rapper1.id) {
      activeBattle.ready.r1 = true;
    } else if (socket.id === activeBattle.rapper2.id) {
      activeBattle.ready.r2 = true;
    }

    io.emit('ready-update', activeBattle.ready);

    if (activeBattle.ready.r1 && activeBattle.ready.r2) {
      activeBattle.started = true;
      io.emit('battle-go', activeBattle);
      startBattleCountdown();
    }
  });

  socket.on('change-filter', (filterClass) => {
    if (waitingRapper && waitingRapper.id === socket.id) {
      waitingRapper.filter = filterClass;
    }
    if (activeBattle) {
      if (activeBattle.rapper1.id === socket.id) {
        activeBattle.rapper1.filter = filterClass;
        io.emit('update-filter', { role: 'r1', filter: filterClass });
      } else if (activeBattle.rapper2.id === socket.id) {
        activeBattle.rapper2.filter = filterClass;
        io.emit('update-filter', { role: 'r2', filter: filterClass });
      }
    }
  });

  socket.on('leave-battle', () => {
    if (waitingRapper && waitingRapper.id === socket.id) {
      waitingRapper = null;
      socket.emit('left-queue');
      return;
    }

    if (activeBattle && (activeBattle.rapper1.id === socket.id || activeBattle.rapper2.id === socket.id)) {
      clearInterval(battleTimer);
      if (activeBattle.started) {
        if (activeBattle.votes.r1 > activeBattle.votes.r2) {
          winsBySocket[activeBattle.rapper1.id] = (winsBySocket[activeBattle.rapper1.id] || 0) + 1;
        } else if (activeBattle.votes.r2 > activeBattle.votes.r1) {
          winsBySocket[activeBattle.rapper2.id] = (winsBySocket[activeBattle.rapper2.id] || 0) + 1;
        }
      }
      activeBattle = null;
      io.emit('battle-ended', 'Un MC a quitte ! La prochaine instru sera tiree au sort.');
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
    if (!activeBattle || !activeBattle.started) return;
    if (target === 'r1') activeBattle.votes.r1++;
    if (target === 'r2') activeBattle.votes.r2++;
    io.emit('update-votes', activeBattle.votes);
  });

  socket.on('chat-message', (data) => {
    const cleanText = String(data.text || '').trim().slice(0, 80);
    const cleanUser = String(data.user || 'Public').trim().slice(0, 15);
    if (!cleanText) return;
    io.emit('chat-message', { user: cleanUser, text: cleanText });
  });

  socket.on('disconnect', () => {
    delete winsBySocket[socket.id];
    if (waitingRapper && waitingRapper.id === socket.id) {
      waitingRapper = null;
    }
    if (activeBattle && (activeBattle.rapper1.id === socket.id || activeBattle.rapper2.id === socket.id)) {
      clearInterval(battleTimer);
      activeBattle = null;
      io.emit('battle-ended', 'Un MC s est deconnecte.');
    }
    broadcastOnlineCount();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Serveur lance sur le port ${PORT}`));
