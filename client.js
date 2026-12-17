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
const btnNext = document.getElementById('btn-next');
const btnUnlockAudio = document.getElementById('btn-unlock-audio');
const statusMsg = document.getElementById('status-msg');
const beatAudio = document.getElementById('beat-audio');

// Allume la caméra frontale iPhone au clic sur "PRENDRE LE MIC"
btnRap.onclick = async () => {
  const name = document.getElementById('mc-name').value || 'MC Street';
  const beat = document.getElementById('beat-select').value;
  statusMsg.innerText = "⏳ Activation de la caméra...";

  try {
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

    beatAudio.play().catch(() => {});
    socket.emit('join-rapper', { name, beat });
    btnRap.disabled = true;
  } catch (err) {
    statusMsg.innerText = "❌ Caméra bloquée : " + err.name + " - " + err.message;
    alert("Erreur caméra iPhone : " + err.name + "\nVérifie que le site est bien en https:// et autorise la caméra dans Safari.");
  }
};

btnUnlockAudio.onclick = () => {
  beatAudio.play().catch(() => {});
  document.getElementById('video-r1').play().catch(() => {});
  document.getElementById('video-r2').play().catch(() => {});
  btnUnlockAudio.classList.add('hidden');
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
  document.getElementById('current-beat-name').innerText = battle.beat;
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

btnNext.onclick = () => { socket.emit('end-battle'); };
socket.on('battle-ended', () => { location.reload(); });
