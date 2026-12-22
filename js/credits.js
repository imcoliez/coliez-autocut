// Yapimci karti: baglanti dugmeleri sistem tarayicisinda acilir (CEP panelinin icinde degil).
// Yalnizca asagidaki adresler acilir; dugmedeki data-url bunlardan biri olmali.
(function () {
  const ALLOWED = [
    'https://donate.bynogame.com/imcoliez',
    'https://www.youtube.com/@imcoliez',
    'https://discord.gg/eXbFM9CPW8',
    'https://instagram.com/imcoliez'
  ];

  function openExternal(url) {
    if (ALLOWED.indexOf(url) < 0) return;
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
