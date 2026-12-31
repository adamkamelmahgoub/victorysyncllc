// Sends one video with a one-time pass. The pass is the part of the address after #, so it never reaches a server log.
(() => {
  const pass = location.hash.slice(1), box = document.getElementById('f'), line = document.getElementById('said');
  const say = (t) => { line.textContent = t; };
  const ask = async (type, data) => { const r = await (await fetch('/outreach', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, data: { pass, ...data } }) })).json(); if (!r.ok) throw new Error(r.said || 'That didn’t work. Make a new pass.'); return r; };
  const put = async (url, body, kind) => { if (!(await fetch(url, { method: 'PUT', headers: { 'Content-Type': kind }, body })).ok) throw new Error('The file didn’t arrive. Make a new pass and try again.'); };
  const picture = (file) => new Promise((done) => {
    const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(file);
    v.onloadeddata = () => { v.currentTime = Math.min(5, v.duration / 3); };
    v.onseeked = () => { const c = document.createElement('canvas'); c.width = 640; c.height = 640 * v.videoHeight / v.videoWidth; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); c.toBlob(done, 'image/jpeg', .8); };
    v.onerror = () => done(null); setTimeout(() => done(null), 8000);
  });
  addEventListener('hashchange', () => location.reload());
  if (!/^[0-9a-f]{64}$/.test(pass)) { say('This address has no pass in it.'); box.disabled = true; return; }
  box.onchange = async () => {
    const file = box.files[0]; if (!file) return; box.disabled = true; say('Adding the video');
    try { const poster = await picture(file), t = await ask('pass', { size: file.size, kind: file.type }); await put(t.video, file, 'video/mp4'); if (poster) await put(t.poster, poster, 'image/jpeg'); await ask('pass_done', {}); say('Video added to the board.'); } catch (e) { say(e.message); }
  };
})();
