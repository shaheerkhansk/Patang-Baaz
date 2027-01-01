import { AdMob } from '@capacitor-community/admob';
import cfg from './admob.json';

let ready = false, allowed = false, last = 0;

async function load() {
  ready = false;
  if (!allowed) return;
  try {
    await AdMob.prepareInterstitial({ adId: cfg.interstitialId, isTesting: cfg.testing });
    ready = true;
  } catch (e) { console.log('Ad not loaded', e.message); }
}

// Called by the game after a match ends. At most one ad a minute.
window.showAd = async () => {
  if (!ready) return load();
  if (Date.now() - last < 60000) return;
  last = Date.now();
  try { await AdMob.showInterstitial(); } catch (e) { console.log('Ad not shown', e.message); }
  load();
};

// Players in some regions must be able to change their ad consent later.
function privacyButton() {
  const b = document.createElement('button');
  b.textContent = 'Ad privacy';
  b.style.cssText = 'font-size:.8rem;padding:2px 10px';
  b.onclick = () => AdMob.showPrivacyOptionsForm().catch(() => {});
  document.querySelector('.box').appendChild(b);
}

(async () => {
  try {
    await AdMob.initialize();
    let info = await AdMob.requestConsentInfo();
    if (!info.canRequestAds && info.isConsentFormAvailable) info = await AdMob.showConsentForm();
    allowed = info.canRequestAds !== false;
    if (info.privacyOptionsRequirementStatus === 'REQUIRED') privacyButton();
    load();
  } catch (e) { console.log('Ads unavailable', e.message); }
})();
