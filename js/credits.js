// Yapimci karti: baglanti dugmeleri sistem tarayicisinda acilir (CEP panelinin icinde degil).
// Yalnizca asagidaki adresler acilir; dugmedeki data-url bunlardan biri olmali.
(function () {
  const ALLOWED = [
    'https://donate.bynogame.com/imcoliez',
    'https://www.youtube.com/@imcoliez',
    'https://discord.gg/eXbFM9CPW8',
    'https://instagram.com/imcoliez'
  ];

  // Kanal sekmesi: adres disaridan alinmaz, yalnizca bicimi dogrulanmis kimlikten kurulur
  const VIDEO_ID = /^[\w-]{11}$/, CHANNEL_ID = /^UC[\w-]{22}$/;
  function youtubeUrl(kind, id) {
    if (kind === 'video' || kind === 'shorts') return VIDEO_ID.test(id) ? 'https://www.youtube.com/' + (kind === 'video' ? 'watch?v=' : 'shorts/') + id : '';
    if (!CHANNEL_ID.test(id)) return '';
    const base = 'https://www.youtube.com/channel/' + id;
    if (kind === 'videos') return base + '/videos';
    return kind === 'channel' ? base : '';
  }
  // Chat Coliez'in kaynaklari: kullanici tiklayinca sistem tarayicisinda acilir. Yalnizca duz https adresi
  function sourceUrl(s) {
    try {
      const u = new URL(String(s));
      return u.protocol === 'https:' && !u.username && !u.port && /\./.test(u.hostname) && u.href.length < 600 && !/["'<>\s`|^\\]/.test(u.href) ? u.href : '';
    } catch (e) { return ''; }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { youtubeUrl, sourceUrl };
  if (typeof document === 'undefined') return;   // test
  window.ACLINK = { youtube: (kind, id) => { const u = youtubeUrl(kind, id); if (u) launch(u); }, source: (s) => { const u = sourceUrl(s); if (u) launch(u); } };

  function openExternal(url) {
    if (ALLOWED.indexOf(url) >= 0) launch(url);
  }
  function launch(url) {
    try {
      if (window.cep && window.cep.util && window.cep.util.openURLInDefaultBrowser) {
        window.cep.util.openURLInDefaultBrowser(url);
        return;
      }
    } catch (e) { /* asagidaki yedege gec */ }
    try {
      require('child_process').spawn((process.env.SystemRoot || process.env.windir || 'C:\\Windows') + '\\explorer.exe', [url], { detached: true, stdio: 'ignore' }).unref();
    } catch (e) {
      if (window.console) console.warn('Baglanti acilamadi: ' + url, e);
    }
  }

  document.addEventListener('click', function (ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest('.clink[data-url]') : null;
    if (!btn) return;
    ev.preventDefault();
    openExternal(btn.getAttribute('data-url'));
  });
})();
