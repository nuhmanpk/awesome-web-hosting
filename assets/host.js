// Small extras for the provider pages in host/. The pages work without it.
for (const logo of document.querySelectorAll('.logo[data-host]')) {
  const host = encodeURIComponent(logo.dataset.host);
  const image = new Image();
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  const show = () => {
    logo.classList.add('loaded');
    logo.replaceChildren(image);
  };
  const useFallback = () => {
    image.onload = show;
    image.onerror = null;
    image.src = 'https://icons.duckduckgo.com/ip3/' + host + '.ico';
  };
  // Google answers unknown sites with a 16px globe, which still fires load.
  image.onload = () => image.naturalWidth > 16 ? show() : useFallback();
  image.onerror = useFallback;
  image.src = 'https://www.google.com/s2/favicons?domain=' + host + '&sz=64';
}

const toast = document.querySelector('#toast');
let toastTimer;
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    prompt('Copy this', text);
    return;
  }
  toast.textContent = 'Copied to clipboard';
  toast.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.hidePopover(), 2000);
}
const share = document.querySelector('#sharePage');
share.onclick = () => copy(location.href.split('#')[0]);
const badge = document.querySelector('#copyBadge');
badge.onclick = () => copy(badge.dataset.code);
share.hidden = badge.hidden = false;
