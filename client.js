// Gestion de l'écran d'accueil et des CGU
const welcomeScreen = document.getElementById('welcome-screen');
const cguModal = document.getElementById('cgu-modal');
const acceptCgu = document.getElementById('accept-cgu');
const btnEnterSite = document.getElementById('btn-enter-site');

acceptCgu.onchange = () => {
  btnEnterSite.disabled = !acceptCgu.checked;
};

btnEnterSite.onclick = () => {
  welcomeScreen.classList.add('hidden');
};

document.getElementById('btn-open-cgu').onclick = () => {
  cguModal.classList.remove('hidden');
};

document.getElementById('btn-close-cgu').onclick = () => {
  cguModal.classList.add('hidden');
};

const socket = io();
let localStream = null;
const peers = {};
let hasVoted = false;
let currentBattle = null;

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
const beatSelect = document.getElementById('beat-select');
const beatAudio = document.getElementById('beat-audio');
const statusMsg = document.getElementById('status-msg');

// 1. Charge automatiquement toutes tes instrus MP3 depuis le serveur
fetch('/api/beats')
  .then(res => res.json())
  .then(beats => {
    if (beats.length > 0) {
      beatSelect.innerHTML = '';
      beats.forEach(b => {
        const opt = document.createElement('option');
        opt.value = b.url;
        opt.textContent = b.name;
        beatSelect.appendChild(opt);
      });
      beatAudio.src = beats[0].url;
    }
  })
  .catch(() => {});

beatSelect.onchange = () => {
  beatAudio.src = beatSelect.value;
  beatAudio.play().catch(() => {});
};

btnPreviewBeat.onclick = () => {
  if (!beatAudio.src || !beatAudio.src.includes(beatSelect.value)) {
    beatAudio.src = beatSelect.value;
  }
  if (beatAudio.paused) {
    beatAudio.volume = 0.6;
    beatAudio.play().then(() => {
      btnPreviewBeat.innerText = "⏸️ PAUSE INSTRU";
    }).catch(err => {
      statusMsg.innerText = "❌ Erreur lecture audio : " + err.message;
    });
  } else {
    beatAudio.pause();
    btnPreviewBeat.innerText = "▶️ ECOUTER L'INSTRU";
  }
};

async function startCamera() {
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
  const name = document.getElementById('mc-name').value || 'MC Test';
  statusMsg.innerText = "⏳ Démarrage caméra et instru...";
  try {
    await startCamera();
    document.getElementById('name-r1').innerText = name;
    beatAudio.src = beatSelect.value;
    beatAudio.volume = 0.5;
    await beatAudio.play();
    btnPreviewBeat.innerText = "⏸️ PAUSE INSTRU";
    statusMsg.innerText = "🔥 MODE TEST : Caméra et instru actives !";
  } catch (err) {
    statusMsg.innerText = "❌ Caméra bloquée : " + err.name + " (" + err.message + ")";
  }
};

btnRap.onclick = async () => {
  const name = document.getElementById('mc-name').value || 'MC Street';
  const beat = beatSelect.value;
  const beatName = beatSelect.options[beatSelect.selectedIndex]?.text || 'Instru';
  statusMsg.innerText = "⏳ Activation de la caméra...";

  try {
    await startCamera();
    document.getElementById('name-r1').innerText = name;
    beatAudio.src = beat;
    beatAudio.play().catch(() => {});
    socket.emit('join-rapper', { name, beat, beatName });
    btnRap.disabled = true;
  } catch (err) {
    statusMsg.innerText = "❌ Caméra bloquée : " + err.name + " - " + err.message;
  }
};

socket.on('waiting', (msg) => { statusMsg.innerText = msg; });
socket.on('error-msg', (msg) => { statusMsg.innerText = msg; btnRap.disabled = false; });

function setupBattleUI(battle) {
  currentBattle = battle;
  hasVoted = false;
  statusMsg.innerText = "🔥 LE BATTLE EST EN DIRECT SUR : " + (battle.beatName || battle.beat);
  document.getElementById('name-r1').innerText = battle.rapper1.name;
  document.getElementById('name-r2').innerText = battle.rapper2.name;
  document.getElementById('votes-r1').innerText = battle.votes.r1;
  document.getElementById('votes-r2').innerText = battle.votes.r2;

  beatAudio.src = battle.beat;
  beatAudio.volume = 0.45;
  beatAudio.play().catch(() => {
    statusMsg.innerText = "🔊 Appuie sur ▶️ ECOUTER L'INSTRU pour entendre le son !";
  });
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
  if (!currentBattle) return alert("Attends qu'un battle à 2 commence pour voter !");
  if (hasVoted) return alert("Tu as déjà voté pour ce round !");
  socket.emit('vote', rapper);
  hasVoted = true;
}

socket.on('update-votes', (votes) => {
  document.getElementById('votes-r1').innerText = votes.r1;
  document.getElementById('votes-r2').innerText = votes.r2;
});

btnNext.onclick = () => { socket.emit('end-battle'); };
socket.on('battle-ended', () => { location.reload(); });
