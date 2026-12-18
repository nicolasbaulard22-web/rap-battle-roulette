const welcomeScreen = document.getElementById('welcome-screen');
const cguModal = document.getElementById('cgu-modal');
const acceptCgu = document.getElementById('accept-cgu');
const btnEnterSite = document.getElementById('btn-enter-site');
const introAudio = document.getElementById('intro-audio');

let introStarted = false;

function startIntro() {
  if (introStarted || welcomeScreen.classList.contains('hidden')) return;
  introAudio.volume = 0.6;
  introAudio.play().then(() => {
    introStarted = true;
  }).catch(() => {});
}

document.addEventListener('touchstart', startIntro, { once: true });
document.addEventListener('click', startIntro, { once: true });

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

const lobbyDrawer = document.getElementById('lobby-drawer');
document.getElementById('btn-toggle-lobby').onclick = () => {
  lobbyDrawer.classList.toggle('hidden');
};

const socket = io();
let localStream = null;
let peers = {};
let hasVoted = false;
let currentBattle = null;
let inQueue = false;
let availableBeats = [];

const config = {
  iceServers: [
    { urls: 'stun:google.com' },
    { urls: 'stun:google.com' }
  ]
};

const btnRap = document.getElementById('btn-rap');
const btnSoloTest = document.getElementById('btn-solo-test');
const btnPreviewBeat = document.getElementById('btn-preview-beat');
const btnNext = document.getElementById('btn-next');
const currentBeatLabel = document.getElementById('current-beat-label');
const beatAudio = document.getElementById('beat-audio');
const statusMsg = document.getElementById('status-msg');
const voteBarFill = document.getElementById('vote-bar-fill');

const acceptBanner = document.getElementById('accept-banner');
const readyStatusText = document.getElementById('ready-status-text');
const btnAcceptBattle = document.getElementById('btn-accept-battle');
const btnRefuseBattle = document.getElementById('btn-refuse-battle');

const filters = [
  { class: '', label: '🎨 FILTRE' },
  { class: 'fx-bw', label: '🎬 N&B' },
  { class: 'fx-cctv', label: '📹 CCTV' },
  { class: 'fx-glitch', label: '⚡ GLITCH' }
];
let currentFilterIndex = 0;

function applyFilterToBox(boxId, filterClass) {
  const box = document.getElementById(boxId);
  if (!box) return;
  box.classList.remove('fx-bw', 'fx-cctv', 'fx-glitch');
  if (filterClass) {
    box.classList.add(filterClass);
  }
}

fetch('/api/beats')
  .then(res => res.json())
  .then(beats => {
    availableBeats = beats;
    if (beats.length > 0) {
      beatAudio.src = beats[0].url;
    }
  })
  .catch(() => {});

btnPreviewBeat.onclick = () => {
  if (!beatAudio.src && availableBeats.length > 0) {
    const rnd = availableBeats[Math.floor(Math.random() * availableBeats.length)];
    beatAudio.src = rnd.url;
    currentBeatLabel.innerText = "🎵 " + rnd.name;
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

function attachLocalVideo(videoElement) {
  if (!localStream || !videoElement) return;
  videoElement.muted = true;
  videoElement.defaultMuted = true;
  videoElement.setAttribute('playsinline', '');
  videoElement.setAttribute('webkit-playsinline', '');
  videoElement.srcObject = localStream;
  videoElement.play().catch(() => {
    statusMsg.innerText = "⚠️ Clique sur la video pour l'afficher";
  });
}

function stopCameraAndResetUI() {
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }
  const v1 = document.getElementById('video-r1');
  const v2 = document.getElementById('video-r2');
  v1.pause();
  v1.srcObject = null;
  v2.pause();
  v2.srcObject = null;
  document.getElementById('name-r1').innerText = "MC 1";
  document.getElementById('name-r2').innerText = "MC 2";
  applyFilterToBox('box-r1', '');
  applyFilterToBox('box-r2', '');
  acceptBanner.classList.add('hidden');
  currentBeatLabel.innerText = "🎲 INSTRU ALEATOIRE";
  updateVoteBar({ r1: 0, r2: 0 });
}

async function startCamera() {
  if (!localStream) {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user" },
      audio: true
    });
  }
  attachLocalVideo(document.getElementById('video-r1'));
  applyFilterToBox('box-r1', filters[currentFilterIndex].class);
}

document.getElementById('video-r1').onclick = function() { this.play().catch(() => {}); };
document.getElementById('video-r2').onclick = function() { this.play().catch(() => {}); };

btnSoloTest.onclick = async () => {
  if (localStream && !inQueue && !currentBattle) {
    stopCameraAndResetUI();
    btnSoloTest.innerText = "📹 TEST";
    beatAudio.pause();
    btnPreviewBeat.innerText = "▶";
    statusMsg.innerText = "Camera coupee.";
    return;
  }
  const name = document.getElementById('mc-name').value || 'MC TEST';
  statusMsg.innerText = "⏳ Ouverture camera...";
  try {
    await startCamera();
    document.getElementById('name-r1').innerText = name;
    if (availableBeats.length > 0) {
      const rnd = availableBeats[Math.floor(Math.random() * availableBeats.length)];
      beatAudio.src = rnd.url;
      currentBeatLabel.innerText = "🎵 " + rnd.name;
    }
    beatAudio.volume = 0.5;
    await beatAudio.play();
    btnPreviewBeat.innerText = "⏸";
    btnSoloTest.innerText = "⏹ STOP";
    lobbyDrawer.classList.add('hidden');
  } catch (err) {
    statusMsg.innerText = "❌ Camera bloquee : " + err.name;
  }
};

btnRap.onclick = async () => {
  if (inQueue) {
    socket.emit('leave-battle');
    return;
  }

  const name = document.getElementById('mc-name').value || 'MC STREET';
  const myFilter = filters[currentFilterIndex].class;
  statusMsg.innerText = "⏳ Activation camera...";

  try {
    await startCamera();
    document.getElementById('name-r1').innerText = name;
    socket.emit('join-rapper', { name, filter: myFilter });
    inQueue = true;
    btnRap.innerText = "❌ QUITTER FILE";
    btnSoloTest.innerText = "📹 TEST";
  } catch (err) {
    statusMsg.innerText = "❌ Camera bloquee : " + err.name;
  }
};

socket.on('waiting', (msg) => {
  statusMsg.innerText = msg;
  attachLocalVideo(document.getElementById('video-r1'));
});

socket.on('left-queue', () => {
  inQueue = false;
  stopCameraAndResetUI();
  beatAudio.pause();
  btnPreviewBeat.innerText = "▶";
  btnRap.innerText = "🎤 BATTLE";
  btnRap.disabled = false;
  statusMsg.innerText = "Tu as quitte l'arene. La place est libre !";
});

socket.on('error-msg', (msg) => {
  statusMsg.innerText = msg;
  inQueue = false;
  stopCameraAndResetUI();
  btnRap.innerText = "🎤 BATTLE";
  btnRap.disabled = false;
});

function updateVoteBar(votes) {
  document.getElementById('votes-r1').innerText = votes.r1;
  document.getElementById('votes-r2').innerText = votes.r2;
  const total = votes.r1 + votes.r2;
  const percent = total === 0 ? 50 : Math.round((votes.r1 / total) * 100);
  voteBarFill.style.width = percent + '%';
}

function closeAllPeers() {
  Object.values(peers).forEach(pc => {
    try { pc.close(); } catch (e) {}
  });
  peers = {};
}

function prepareMatchUI(battle) {
  currentBattle = battle;
  inQueue = false;
  hasVoted = false;
  lobbyDrawer.classList.add('hidden');

  document.getElementById('name-r1').innerText = `🏆${battle.rapper1.wins} ${battle.rapper1.name}`;
  document.getElementById('name-r2').innerText = `🏆${battle.rapper2.wins} ${battle.rapper2.name}`;
  applyFilterToBox('box-r1', battle.rapper1.filter || '');
  applyFilterToBox('box-r2', battle.rapper2.filter || '');
  updateVoteBar(battle.votes);

  currentBeatLabel.innerText = "🎲 INSTRU : " + battle.beatName;
  beatAudio.src = battle.beat;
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
    videoEl.setAttribute('webkit-playsinline', '');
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

// 1. Les deux rappeurs sont connectés face à face : on affiche le bouton "J'accepte le battle"
socket.on('battle-matched', (battle) => {
  prepareMatchUI(battle);
  const isR1 = socket.id === battle.rapper1.id;
  const isR2 = socket.id === battle.rapper2.id;

  if (isR1 || isR2) {
    btnAcceptBattle.disabled = false;
    btnAcceptBattle.innerText = "✅ J'ACCEPTE LE BATTLE";
    readyStatusText.innerText = `⚔️ INSTRU TIREE AU SORT : ${battle.beatName}`;
    acceptBanner.classList.remove('hidden');

    const myVideo = document.getElementById(isR1 ? 'video-r1' : 'video-r2');
    attachLocalVideo(myVideo);

    const partnerId = isR1 ? battle.rapper2.id : battle.rapper1.id;
    const partnerRole = isR1 ? 'r2' : 'r1';
    createPeer(partnerId, partnerRole, isR1);
  } else {
    statusMsg.innerText = "⏳ En attente que les deux MCs acceptent le battle...";
    socket.emit('watcher-join');
  }
});

btnAcceptBattle.onclick = () => {
  btnAcceptBattle.disabled = true;
  btnAcceptBattle.innerText = "⏳ EN ATTENTE DE L'AUTRE MC...";
  // Débloque l'audio sur iPhone au moment du clic
  beatAudio.play().then(() => beatAudio.pause()).catch(() => {});
  socket.emit('accept-battle');
};

btnRefuseBattle.onclick = () => {
  socket.emit('leave-battle');
};

socket.on('ready-update', (ready) => {
  if (!currentBattle) return;
  const r1Ok = ready.r1 ? "✅" : "⏳";
  const r2Ok = ready.r2 ? "✅" : "⏳";
  readyStatusText.innerText = `${currentBattle.rapper1.name} ${r1Ok}  |  ${currentBattle.rapper2.name} ${r2Ok}`;
});

// 2. Les DEUX ont dit oui : l'instru part en même temps !
socket.on('battle-go', (battle) => {
  currentBattle = battle;
  acceptBanner.classList.add('hidden');

  const isR1 = socket.id === battle.rapper1.id;
  const isR2 = socket.id === battle.rapper2.id;

  if (isR1 || isR2) {
    btnNext.innerText = "⏭️ ZAPPER / QUITTER";
    btnNext.classList.remove('hidden');
  }

  beatAudio.src = battle.beat;
  beatAudio.currentTime = 0;
  beatAudio.volume = 0.5;
  beatAudio.play().then(() => {
    btnPreviewBeat.innerText = "⏸";
  }).catch(() => {});
});

socket.on('battle-state', (battle) => {
  prepareMatchUI(battle);
  socket.emit('watcher-join');
  if (battle.started) {
    beatAudio.volume = 0.5;
    beatAudio.play().then(() => {
      btnPreviewBeat.innerText = "⏸";
    }).catch(() => {});
  }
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
  if (!currentBattle || !currentBattle.started) return alert("Attends que les deux MCs acceptent le battle pour voter !");
  if (hasVoted) return alert("Tu as deja vote pour ce round !");
  socket.emit('vote', rapper);
  hasVoted = true;
}

socket.on('update-votes', (votes) => {
  updateVoteBar(votes);
});

socket.on('update-filter', (data) => {
  if (data.role === 'r1') applyFilterToBox('box-r1', data.filter);
  if (data.role === 'r2') applyFilterToBox('box-r2', data.filter);
});

btnNext.onclick = () => {
  socket.emit('leave-battle');
};

socket.on('battle-ended', (reason) => {
  closeAllPeers();
  stopCameraAndResetUI();
  currentBattle = null;
  inQueue = false;
  btnNext.classList.add('hidden');
  btnRap.innerText = "🎤 BATTLE";
  btnRap.disabled = false;
  btnSoloTest.innerText = "📹 TEST";
  lobbyDrawer.classList.remove('hidden');
  beatAudio.pause();
  btnPreviewBeat.innerText = "▶";
  statusMsg.innerText = reason || "🏁 Battle termine ! La prochaine instru sera tiree au sort.";
});

const btnFilter = document.getElementById('btn-filter');
if (btnFilter) {
  btnFilter.onclick = () => {
    currentFilterIndex = (currentFilterIndex + 1) % filters.length;
    const chosenClass = filters[currentFilterIndex].class;
    btnFilter.innerText = filters[currentFilterIndex].label;

    if (currentBattle) {
      if (socket.id === currentBattle.rapper1.id) {
        applyFilterToBox('box-r1', chosenClass);
      } else if (socket.id === currentBattle.rapper2.id) {
        applyFilterToBox('box-r2', chosenClass);
      }
      socket.emit('change-filter', chosenClass);
    } else {
      applyFilterToBox('box-r1', chosenClass);
      socket.emit('change-filter', chosenClass);
    }
  };
}

const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatFeed = document.getElementById('live-chat-feed');
const btnToggleChat = document.getElementById('btn-toggle-chat');

if (btnToggleChat) {
  btnToggleChat.onclick = () => {
    chatFeed.classList.toggle('hidden');
  };
}

if (chatForm) {
  chatForm.onsubmit = (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    const user = document.getElementById('mc-name').value.trim() || 'Spectateur';
    socket.emit('chat-message', { user, text });
    chatInput.value = '';
  };
}

socket.on('chat-message', (msg) => {
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble';

  const author = document.createElement('strong');
  author.textContent = msg.user + ' :';

  const content = document.createElement('span');
  content.textContent = msg.text;

  bubble.appendChild(author);
  bubble.appendChild(content);
  chatFeed.appendChild(bubble);

  while (chatFeed.children.length > 25) {
    chatFeed.removeChild(chatFeed.firstChild);
  }
  chatFeed.scrollTop = chatFeed.scrollHeight;
});
