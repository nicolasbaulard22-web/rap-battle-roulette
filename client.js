// Gestion de l'écran d'accueil unique avec musique auto au premier toucher + CGU
const welcomeScreen = document.getElementById('welcome-screen');
const cguModal = document.getElementById('cgu-modal');
const acceptCgu = document.getElementById('accept-cgu');
const btnEnterSite = document.getElementById('btn-enter-site');
const introAudio = document.getElementById('intro-audio');
const btnIntroSound = document.getElementById('btn-intro-sound');

let introStarted = false;

function startIntro() {
  if (introStarted || welcomeScreen.classList.contains('hidden')) return;
  introAudio.volume = 0.6;
  introAudio.play().then(() => {
    introStarted = true;
    btnIntroSound.innerText = "🔊 SON : ON";
  }).catch(() => {});
}

// Démarre la musique dès le premier toucher n'importe où sur l'accueil
document.addEventListener('touchstart', startIntro, { once: true });
document.addEventListener('click', startIntro, { once: true });

btnIntroSound.onclick = (e) => {
  e.stopPropagation();
  if (introAudio.paused) {
    introAudio.play();
    introStarted = true;
    btnIntroSound.innerText = "🔊 SON : ON";
  } else {
    introAudio.pause();
    btnIntroSound.innerText = "🔇 SON : OFF";
  }
};

acceptCgu.onchange = () => {
  btnEnterSite.disabled = !acceptCgu.checked;
};

btnEnterSite.onclick = () => {
  introAudio.pause();
  introAudio.currentTime = 0;
  welcomeScreen.classList.add('hidden');
};

document.getElementById('btn-open-cgu').onclick = () => cguModal.classList.remove('hidden');
document.getElementById('btn-close-cgu').onclick = () => cguModal.classList.add('hidden');

// Tiroir Lobby ouvrable/fermable pour laisser un max de place aux caméras
const lobbyDrawer = document.getElementById('lobby-drawer');
document.getElementById('btn-toggle-lobby').onclick = () => {
  lobbyDrawer.classList.toggle('hidden');
};

const socket = io();
let localStream = null;
const peers = {};
let hasVoted = false;
let currentBattle = null;
let pendingChallengeFrom = null;

const config = {
  iceServers: [
    { urls: 'stun:google.com' },
    { urls: 'stun:google.com' }
  ]
};

const btnRap = document.getElementById('btn-rap');
const btnRandom = document.getElementById('btn-random');
const btnSoloTest = document.getElementById('btn-solo-test');
const btnPreviewBeat = document.getElementById('btn-preview-beat');
const btnNext = document.getElementById('btn-next');
const beatSelect = document.getElementById('beat-select');
const beatAudio = document.getElementById('beat-audio');
const statusMsg = document.getElementById('status-msg');
const rappersContainer = document.getElementById('rappers-container');
const voteBarFill = document.getElementById('vote-bar-fill');

// Charge les instrus MP3
fetch('/api/beats')
  .then(res => res.json())
  .then(beats => {
    const battleBeats = beats.filter(b => b.name.toLowerCase() !== 'intro');
    if (battleBeats.length > 0) {
      beatSelect.innerHTML = '';
      battleBeats.forEach(b => {
        const opt = document.createElement('option');
        opt.value = b.url;
        opt.textContent = b.name;
        beatSelect.appendChild(opt);
      });
      beatAudio.src = battleBeats[0].url;
    }
  })
  .catch(() => {});

beatSelect.onchange = () => {
  beatAudio.src = beatSelect.value;
  beatAudio.play().then(() => {
    btnPreviewBeat.innerText = "⏸";
  }).catch(() => {});
};

btnPreviewBeat.onclick = () => {
  if (!beatAudio.src || !beatAudio.src.includes(beatSelect.value)) {
    beatAudio.src = beatSelect.value;
  }
  if (beatAudio.paused) {
    beatAudio.volume = 0.6;
    beatAudio.play().then(() => {
      btnPreviewBeat.innerText = "⏸";
    }).catch(() => {});
  } else {
    beatAudio.pause();
    btnPreviewBeat.innerText = "▶";
  }
};

async function startCamera() {
  if (localStream) return;
  localStream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user" },
    audio: true
  });
  const v1 = document.getElementById('video-r1');
  v1.srcObject = localStream;
  v1.setAttribute('playsinline', '');
  v1.setAttribute('webkit-playsinline', '');
  v1.muted = true;
  await v1.play();
}

btnSoloTest.onclick = async () => {
  const name = document.getElementById('mc-name').value || 'MC TEST';
  try {
    await startCamera();
    document.getElementById('name-r1').innerText = name;
    beatAudio.src = beatSelect.value;
    beatAudio.volume = 0.5;
    await beatAudio.play();
    btnPreviewBeat.innerText = "⏸";
    lobbyDrawer.classList.add('hidden');
  } catch (err) {
    statusMsg.innerText = "❌ Camera bloquee : " + err.name;
  }
};

btnRap.onclick = async () => {
  const name = document.getElementById('mc-name').value || 'MC STREET';
  const beat = beatSelect.value;
  const beatName = beatSelect.options[beatSelect.selectedIndex]?.text || 'Instru';

  try {
    await startCamera();
    document.getElementById('name-r1').innerText = name;
    socket.emit('register-rapper', { name, beat, beatName });
    btnRap.innerText = "✅ EN LIGNE";
    statusMsg.innerText = "🔥 En ligne ! Defie un MC ou attends un defi.";
  } catch (err) {
    statusMsg.innerText = "❌ Camera bloquee : " + err.name;
  }
};

btnRandom.onclick = () => {
  socket.emit('random-match');
};

socket.on('lobby-update', (list) => {
  if (list.length === 0) {
    rappersContainer.innerHTML = '<span class="empty-lobby">Aucun MC dispo. Clique sur DISPO !</span>';
    return;
  }
  rappersContainer.innerHTML = '';
  list.forEach(mc => {
    const chip = document.createElement('div');
    chip.className = 'mc-chip';
    const isMe = mc.id === socket.id;
    chip.innerHTML = `<span>🏆${mc.wins} ${mc.name}</span>`;
    if (!isMe && mc.status === 'dispo') {
      const btn = document.createElement('button');
      btn.className = 'btn-defier';
      btn.innerText = '⚔️ DEFIER';
      btn.onclick = () => {
        socket.emit('challenge-rapper', { targetId: mc.id });
        statusMsg.innerText = "⏳ Defi envoye a " + mc.name + "...";
      };
      chip.appendChild(btn);
    } else if (isMe) {
      chip.innerHTML += '<span>(TOI)</span>';
    } else {
      chip.innerHTML += '<span>(DUEL)</span>';
    }
    rappersContainer.appendChild(chip);
  });
});

socket.on('incoming-challenge', (data) => {
  pendingChallengeFrom = data.fromId;
  document.getElementById('challenger-title').innerText = `⚔️ ${data.fromName} (🏆${data.fromWins}) TE DEFIE !`;
  document.getElementById('challenger-details').innerText = `INSTRU : ${data.beatName}`;
  document.getElementById('challenge-modal').classList.remove('hidden');
});

document.getElementById('btn-accept-duel').onclick = () => {
  document.getElementById('challenge-modal').classList.add('hidden');
  if (pendingChallengeFrom) {
    socket.emit('accept-challenge', { fromId: pendingChallengeFrom });
    pendingChallengeFrom = null;
  }
};

document.getElementById('btn-decline-duel').onclick = () => {
  document.getElementById('challenge-modal').classList.add('hidden');
  pendingChallengeFrom = null;
};

socket.on('error-msg', (msg) => { statusMsg.innerText = msg; });

function updateVoteBar(votes) {
  document.getElementById('votes-r1').innerText = votes.r1;
  document.getElementById('votes-r2').innerText = votes.r2;
  const total = votes.r1 + votes.r2;
  const percent = total === 0 ? 50 : Math.round((votes.r1 / total) * 100);
  voteBarFill.style.width = percent + '%';
}

function setupBattleUI(battle) {
  currentBattle = battle;
  hasVoted = false;
  lobbyDrawer.classList.add('hidden');

  document.getElementById('name-r1').innerText = `🏆${battle.rapper1.wins} ${battle.rapper1.name}`;
  document.getElementById('name-r2').innerText = `🏆${battle.rapper2.wins} ${battle.rapper2.name}`;
  updateVoteBar(battle.votes);

  beatAudio.src = battle.beat;
  beatAudio.volume = 0.45;
  beatAudio.play().then(() => {
    btnPreviewBeat.innerText = "⏸";
  }).catch(() => {});
}

function createPeer(targetId, role, isInitiator) {
  const pc = new RTCPeerConnection(config);
  peers[targetId] = pc;

  if (localStream) {
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
  }

  pc.ontrack = (event) => {
    const videoEl = document.getElementById(role === 'r1' ? 'video-r1' : 'video-r2');
    videoEl.srcObject = event.streams[0];
    videoEl.setAttribute('playsinline', '');
    videoEl.muted = false;
    videoEl.play().catch(() => {});
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('signal', { to: targetId, signal: { candidate: event.candidate }, role });
    }
  };

  if (isInitiator) {
    pc.createOffer().then(offer => {
      pc.setLocalDescription(offer);
      socket.emit('signal', { to: targetId, signal: { sdp: offer }, role });
    });
  }

  return pc;
}

socket.on('battle-start', (battle) => {
  setupBattleUI(battle);
  const isR1 = socket.id === battle.rapper1.id;
  const isR2 = socket.id === battle.rapper2.id;

  if (isR1 || isR2) {
    btnNext.classList.remove('hidden');
    const myVideo = document.getElementById(isR1 ? 'video-r1' : 'video-r2');
    myVideo.srcObject = localStream;
    myVideo.muted = true;
    myVideo.play().catch(() => {});

    const partnerId = isR1 ? battle.rapper2.id : battle.rapper1.id;
    const partnerRole = isR1 ? 'r2' : 'r1';
    createPeer(partnerId, partnerRole, isR1);
  } else {
    socket.emit('watcher-join');
  }
});

socket.on('battle-state', (battle) => {
  setupBattleUI(battle);
  socket.emit('watcher-join');
});

socket.on('watcher-request', (watcherId) => {
  if (!currentBattle || !localStream) return;
  const myRole = socket.id === currentBattle.rapper1.id ? 'r1' : 'r2';
  createPeer(watcherId, myRole, true);
});

socket.on('signal', async (data) => {
  let pc = peers[data.from];
  if (!pc) pc = createPeer(data.from, data.role, false);

  if (data.signal.sdp) {
    await pc.setRemoteDescription(new RTCSessionDescription(data.signal.sdp));
    if (data.signal.sdp.type === 'offer') {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const myRole = currentBattle && socket.id === currentBattle.rapper1.id ? 'r1' : 'r2';
      socket.emit('signal', { to: data.from, signal: { sdp: answer }, role: myRole });
    }
  } else if (data.signal.candidate) {
    await pc.addIceCandidate(new RTCIceCandidate(data.signal.candidate));
  }
});

function vote(rapper) {
  if (!currentBattle) return alert("Attends qu'un battle commence pour voter !");
  if (hasVoted) return alert("Tu as deja vote pour ce round !");
  socket.emit('vote', rapper);
  hasVoted = true;
}

socket.on('update-votes', (votes) => {
  updateVoteBar(votes);
});

btnNext.onclick = () => { socket.emit('end-battle'); };
socket.on('battle-ended', () => {
  currentBattle = null;
  btnNext.classList.add('hidden');
  lobbyDrawer.classList.remove('hidden');
  beatAudio.pause();
  btnPreviewBeat.innerText = "▶";
  statusMsg.innerText = "🏁 Battle termine ! Les victoires ont ete mises a jour.";
});
