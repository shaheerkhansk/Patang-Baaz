// Builds the app's web files from the game the server serves, so there is one source.
const fs = require('fs');
const esbuild = require('esbuild');

let s = fs.readFileSync('../server/index.html', 'utf8');
function swap(a, b) {
  if (!s.includes(a)) throw new Error('Not found in game: ' + a);
  s = s.replace(a, b);
}
swap("const SERVER_URL='';", "const SERVER_URL='wss://patang-baaz-server.onrender.com';");
swap("if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});", '');
const ad = "\nsetTimeout(()=>{if(state==='over'&&window.showAd)window.showAd()},900);";
swap("go.textContent='Phir se urao';", "go.textContent='Phir se urao';" + ad);
swap("showMenu(m.winner===net.you?'Aap jeet gaye!':'Aap haar gaye!')", "showMenu(m.winner===net.you?'Aap jeet gaye!':'Aap haar gaye!');" + ad);
swap('</body>', '<script src="ads.bundle.js"></script>\n</body>');

fs.mkdirSync('www', { recursive: true });
fs.writeFileSync('www/index.html', s);
esbuild.buildSync({ entryPoints: ['ads.js'], bundle: true, outfile: 'www/ads.bundle.js',
  define: { __LIVE_ADS__: String(process.env.LIVE_ADS === '1') } });
console.log('Web files ready');
