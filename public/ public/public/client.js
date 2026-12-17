const socket = io();
let localStream;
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
const btnNext = document.getElementById('btn-next');
const btnUnlockAudio = document.getElementById('btn-unlock-audio');
const statusMsg = document.getElementById('status-msg');
const beatAudio = document.getElementById('beat-audio');

// Débloque l'audio sur iPhone au clic
btnUnlockAudio.onclick = () => {
  beatAudio.play().catch(() => {});
  document.getElementById('video-r1').play().catch(() => {});
  document.getElementById('video-r2').play().catch(() => {});
  btnUnlockAudio.classList.add('hidden');
};

// 1. Rejoindre en tant que rappeur
btnRap.onclick = async () => {
  const name = document.getElementById('mc-name').value || 'MC Street';
  const beat = document.getElementById('beat-select').value;

  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    const v1 = document.getElementById('video-r1');
    v1.srcObject = localStream;
    v1.muted = true;
    beatAudio.play().catch(() => {});
    socket.emit('join-rapper', { name, beat });
    btnRap.disabled = true;
  } catch (err) {
    alert("Autorise la caméra et le micro dans Safari pour rapper !");
  }
};

socket.on('waiting', (msg) => { statusMsg.innerText = msg; });
socket.on('error-msg', (msg) => { statusMsg.innerText = msg; btnRap.disabled = false; });

function setupBattleUI(battle) {
  currentBattle = battle;
  hasVoted = false;
  statusMsg.innerText = "🔥 LE BATTLE EST EN DIRECT !";
  document.getElementById('name-r1').innerText = battle.rapper1.name;
  document.getElementById('name-r2').innerText = battle.rapper2.name;
  document.getElementById('votes-r1').innerText = battle.votes.r1;
  document.getElementById('votes-r2').innerText = battle.votes.r2;

  document.getElementById('beat-player-container').classList.remove('hidden');
  document.getElementById('current-beat-name').innerText = battle.beat.replace('beats/', '');
  beatAudio.src = battle.beat;
  beatAudio.volume = 0.45;
  beatAudio.play().catch(() => {
    btnUnlockAudio.classList.remove('hidden');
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
    videoEl.muted = false;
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

// 2. Début du battle pour tout le monde
socket.on('battle-start', (battle) => {
  setupBattleUI(battle);

  const isR1 = socket.id === battle.rapper1.id;
  const isR2 = socket.id === battle.rapper2.id;

  if (isR1 || isR2) {
    btnNext.classList.remove('hidden');
    const myVideo = document.getElementById(isR1 ? 'video-r1' : 'video-r2');
    myVideo.srcObject = localStream;
    myVideo.muted = true;

    const partnerId = isR1 ? battle.rapper2.id : battle.rapper1.id;
    const partnerRole = isR1 ? 'r2' : 'r1';
    createPeer(partnerId, partnerRole, isR1);
  } else {
    // Spectateur : demande le flux vidéo aux deux rappeurs
    socket.emit('watcher-join');
  }
});

// Si un spectateur arrive pendant un battle en cours
socket.on('battle-state', (battle) => {
  setupBattleUI(battle);
  socket.emit('watcher-join');
});

// Un rappeur envoie sa vidéo à un nouveau spectateur
socket.on('watcher-request', (watcherId) => {
  if (!currentBattle || !localStream) return;
  const myRole = socket.id === currentBattle.rapper1.id ? 'r1' : 'r2';
  createPeer(watcherId, myRole, true);
});

// 3. Échange des signaux WebRTC
socket.on('signal', async (data) => {
  let pc = peers[data.from];
  if (!pc) {
    pc = createPeer(data.from, data.role, false);
  }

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

// 4. Vote du public
function vote(rapper) {
  if (!currentBattle) return alert("Attends que le battle commence !");
  if (hasVoted) return alert("Tu as déjà voté pour ce round !");
  socket.emit('vote', rapper);
  hasVoted = true;
}

socket.on('update-votes', (votes) => {
  document.getElementById('votes-r1').innerText = votes.r1;
  document.getElementById('votes-r2').innerText = votes.r2;
});

// 5. Fin du battle
btnNext.onclick = () => { socket.emit('end-battle'); };
socket.on('battle-ended', () => { location.reload(); });
