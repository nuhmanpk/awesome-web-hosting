const $ = selector => document.querySelector(selector);
const icon = name => '<svg aria-hidden="true"><use href="assets/icons.svg#' + name + '"/></svg>';
const categories = {
  'Static Site Hosting': ['Static sites', 'globe'],
  'Full-Stack Platforms': ['Full-stack', 'layers'],
  'Serverless & Edge': ['Serverless', 'zap'],
  'VPS & Cloud Infrastructure': ['VPS & Cloud', 'cloud'],
  'No-Code & Low-Code Builders': ['No-code', 'blocks'],
  'Indie & Hobby Projects': ['Indie & Hobby', 'flask-conical']
};
const indieGroup = 'Indie & Hobby Projects';
const providers = [];
const checks = new Map();
const search = $('input[type=search]');
const sortBy = $('.sort select');
const recent = $('#recent');
const projects = new Map();
let recentSince = '';
const dateFormat = new Intl.DateTimeFormat('en', {dateStyle: 'medium', timeZone: 'UTC'});
let category = '';
let checkedAt = '';
let view = read('view') === 'list' ? 'list' : 'grid';
const saved = new Set(JSON.parse(read('saved') || '[]'));

function read(key) {
  try { return localStorage.getItem('awh.' + key); } catch { return null; }
}
function store(key, value) {
  try { localStorage.setItem('awh.' + key, value); } catch { /* Session only */ }
}

function parseDirectory(markdown, dates) {
  const picks = markdown.split('## 📚')[0];
  for (const [, project, links] of picks.matchAll(/^\| ([^|]+) \| (.*) \|$/gm)) {
    const urls = [...links.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map(match => match[1]);
    if (!urls.length) continue;
    projects.set(project, urls);
    $('#project').add(new Option(project, project));
  }
  for (const section of markdown.split(/^## /m)) {
    if (!/^\|\s*Service\s*\|\s*Description\s*\|/im.test(section)) continue;
    const group = section.split('\n')[0].replace(/^[^\p{L}\d]+/u, '').trim();
    const rows = /^\|\s*\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)\s*\|([^|]+)\|([^|]+)\|/gm;
    for (const [, name, url, description, tier] of section.matchAll(rows)) {
      const rank = picks.indexOf('](' + url + ')');
      providers.push({
        name, url, group, added: dates[url] || '',
        description: description.trim(), tier: tier.replaceAll('**', '').trim(),
        rank: rank < 0 ? Infinity : rank,
        keywords: [name, url, group, description, tier, categories[group]?.[0]].join(' ').toLowerCase()
      });
    }
  }
  if (!providers.length) throw new Error('No hosting tables found');
}

function parseChecks(markdown) {
  checkedAt = markdown.match(/Last checked \*\*(.+?)\*\*/)?.[1] || '';
  const rows = /^\| \[.+?\]\((https?:\/\/[^\s)]+)\) \| [^|]*?([a-z]+) \| `(.*?)` \|$/gim;
  for (const [, url, status, code] of markdown.matchAll(rows)) {
    checks.set(url, {status, code});
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function addFilter(group) {
  const [label, symbol] = group ? categories[group] || [group, 'layers'] : ['All', 'layout-grid'];
  const button = element('button', '');
  button.innerHTML = icon(symbol);
  button.append(label);
  button.dataset.group = group;
  button.onclick = () => {
    category = group;
    if (!group) setRecent(false);
    render();
    if (group === indieGroup) inviteIndie();
  };
  if (group) $('#filters').append(button);
  else recent.before(button);
}

let toastTimer;
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  // A popover can appear above the open comparison dialog.
  toast.hidePopover();
  toast.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidePopover();
    toast.textContent = '';
  }, 2000);
}

async function copyLink(hash) {
  const address = location.href.split('#')[0] + '#' + hash;
  try {
    await navigator.clipboard.writeText(address);
  } catch {
    prompt('Copy this link', address);
    return false;
  }
  showToast('Copied to clipboard');
  return true;
}

const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const isLinked = provider => '#' + slug(provider.name) === location.hash;

function providerLogo(name, url) {
  const logo = element('span', name[0], 'logo');
  logo.setAttribute('aria-hidden', 'true');
  const host = encodeURIComponent(new URL(url).hostname);
  const image = new Image();
  image.alt = '';
  image.loading = 'lazy';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  const useFallback = () => {
    image.onload = show;
    image.onerror = () => image.remove();
    image.src = 'https://icons.duckduckgo.com/ip3/' + host + '.ico';
  };
  const show = () => {
    logo.classList.add('loaded');
    logo.replaceChildren(image);
  };
  // Google answers unknown sites with a 16px globe, which still fires load.
  image.onload = () => image.naturalWidth > 16 ? show() : useFallback();
  image.onerror = useFallback;
  image.src = 'https://www.google.com/s2/favicons?domain=' + host + '&sz=64';
  logo.append(image);
  return logo;
}

const selected = new Map();

function updateComparison() {
  $('#tray').hidden = !selected.size;
  document.body.classList.toggle('comparing', selected.size > 0);
  $('#selection').textContent = selected.size + ' of 3 selected';
  $('#compareNow').disabled = selected.size < 2;
  $('#choices').replaceChildren();
  for (const {name, url} of selected.values()) {
    const remove = element('button', name);
    remove.setAttribute('aria-label', 'Remove ' + name + ' from comparison');
    remove.insertAdjacentHTML('beforeend', icon('x'));
    remove.onclick = () => {
      selected.delete(url);
      updateComparison();
      $(selected.size ? '#clearCompare' : 'h2').focus({preventScroll: true});
    };
    $('#choices').append(remove);
  }
  for (const button of document.querySelectorAll('.compare')) {
    const included = selected.has(button.dataset.url);
    button.setAttribute('aria-pressed', included);
    button.disabled = !included && selected.size === 3;
  }
  updateNavigator();
}

$('#clearCompare').onclick = () => {
  selected.clear();
  updateComparison();
  $('h2').focus({preventScroll: true});
};

$('#shareCompare').onclick = () => copyLink('compare=' + [...selected.values()].map(p => slug(p.name)).join(','));

// Open links such as #compare=fly-io,render with up to three providers.
function openSharedComparison() {
  const names = location.hash.match(/^#compare=([a-z0-9,-]+)$/)?.[1].split(',');
  if (!names) return;
  const matches = [...new Set(names)].map(name => providers.find(p => slug(p.name) === name)).filter(Boolean).slice(0, 3);
  if (matches.length < 2) return;
  selected.clear();
  for (const provider of matches) selected.set(provider.url, provider);
  updateComparison();
  openComparison();
}

$('#compareNow').onclick = openComparison;
function openComparison() {
  const table = $('#comparison table');
  table.replaceChildren();
  table.style.setProperty('--columns', selected.size);
  const headings = table.createTHead().insertRow();
  headings.append(element('th', 'Provider'));
  for (const {name, url} of selected.values()) {
    const column = element('th', '');
    column.scope = 'col';
    const link = element('a', name);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.insertAdjacentHTML('beforeend', icon('arrow-up-right'));
    column.append(providerLogo(name, url), link);
    headings.append(column);
  }
  const rows = [
    ['Category', p => categories[p.group]?.[0] || p.group],
    ['Hosting', p => p.description],
    ['Free plan', p => p.tier],
    ['Last check', p => checks.get(p.url)?.status || 'Not checked'],
    ['Added', p => p.added ? dateFormat.format(new Date(p.added)) : 'Unknown']
  ];
  const body = table.createTBody();
  for (const [label, value] of rows) {
    const row = body.insertRow();
    const heading = element('th', '');
    heading.append(element('span', label));
    heading.scope = 'row';
    row.append(heading);
    for (const provider of selected.values()) row.insertCell().textContent = value(provider);
  }
  if (!$('#comparison').open) $('#comparison').showModal();
  $('.matrix').scrollTo(0, 0);
}

function makeCard(provider, showStatus) {
  const {name, url, group, description, tier} = provider;
  const card = element('article', '');
  if (isLinked(provider)) {
    card.classList.add('linked');
    card.tabIndex = -1;
  }
  const head = element('div', '', 'head');
  const logo = providerLogo(name, url);
  // The title link covers the whole card, see article h3 a:after.
  const link = element('a', name);
  link.href = 'host/' + slug(name) + '/';
  const title = element('h3', '');
  title.append(link);
  const save = element('button', '');
  save.innerHTML = icon('bookmark');
  save.setAttribute('aria-label', 'Save ' + name);
  save.setAttribute('aria-pressed', saved.has(url));
  save.onclick = () => {
    if (saved.has(url)) saved.delete(url);
    else saved.add(url);
    store('saved', JSON.stringify([...saved]));
    if (location.hash === '#saved') render();
    else save.setAttribute('aria-pressed', saved.has(url));
  };
  const share = element('button', '', 'share');
  share.innerHTML = icon('share');
  share.title = 'Share this card';
  share.setAttribute('aria-label', 'Share ' + name);
  share.onclick = async () => {
    if (!await copyLink(slug(name))) return;
    share.innerHTML = icon('check');
    setTimeout(() => { share.innerHTML = icon('share'); }, 2000);
  };
  head.append(logo, title, share, save);
  const details = element('div', '', 'details');
  details.append(element('p', description));
  const offer = element('div', '', 'tier');
  const label = element('strong', /trial only/i.test(tier) ? 'Free trial' : 'Free tier');
  label.insertAdjacentHTML('afterbegin', icon('gift'));
  offer.append(label);
  const limits = tier.split(/(?<=[.;])\s+/);
  if (tier.length > 110 && limits.length > 1) {
    const list = element('ul', '');
    for (const limit of limits) list.append(element('li', limit.replace(/;$/, '')));
    offer.append(list);
  } else {
    offer.append(element('p', tier));
  }
  details.append(offer);
  const foot = element('div', '', 'foot');
  const [categoryName, symbol] = categories[group] || [group, 'layers'];
  const tag = element('span', categoryName, 'tag');
  tag.insertAdjacentHTML('afterbegin', icon(symbol));
  foot.append(tag);
  if (provider.added && (isRecent() || sortBy.value === 'newest')) {
    const date = element('time', 'Added ' + dateFormat.format(new Date(provider.added)));
    date.dateTime = provider.added;
    details.prepend(date);
  }
  const check = checks.get(url);
  const status = check?.status || 'Not checked';
  const badge = element('span', status, 'status');
  badge.dataset.status = status;
  if (check) {
    badge.title = checkedAt + ' · HTTP ' + check.code;
    if (showStatus) badge.append(' · ' + check.code);
  }
  const compare = element('button', 'Compare', 'compare');
  compare.dataset.url = url;
  compare.setAttribute('aria-label', 'Compare ' + name);
  compare.setAttribute('aria-pressed', selected.has(url));
  compare.disabled = selected.size === 3 && !selected.has(url);
  compare.setAttribute('aria-controls', 'tray');
  compare.onclick = () => {
    if (selected.has(url)) selected.delete(url);
    else selected.set(url, provider);
    updateComparison();
  };
  foot.append(badge, compare);
  card.append(head, details, foot);
  return card;
}

function isRecent() {
  return recent.getAttribute('aria-pressed') === 'true';
}
function setRecent(enabled) {
  if (enabled !== isRecent()) sortBy.value = enabled ? 'newest' : 'featured';
  recent.setAttribute('aria-pressed', enabled);
}
recent.onclick = () => {
  setRecent(!isRecent());
  render();
};

const options = [$('#project'), $('#online'), $('#cardless')];
function clearOptions() {
  $('#project').value = '';
  $('#online').checked = $('#cardless').checked = false;
}
$('#clearOptions').onclick = () => {
  clearOptions();
  render();
};
for (const control of options) control.onchange = render;

function renderOptions() {
  const active = $('#active');
  active.replaceChildren();
  if (isRecent()) active.append(element('span', 'Added since ' + dateFormat.format(new Date(recentSince))));
  for (const control of options) {
    if (control.type === 'checkbox' ? !control.checked : !control.value) continue;
    const label = control.type === 'checkbox' ? control.labels[0].textContent.trim() : control.value;
    const remove = element('button', label);
    remove.setAttribute('aria-label', 'Remove filter ' + label);
    remove.insertAdjacentHTML('beforeend', icon('x'));
    remove.onclick = () => {
      if (control.type === 'checkbox') control.checked = false;
      else control.value = '';
      render();
      $('#more').focus();
    };
    active.append(remove);
  }
}

const needsNoCard = provider => /\bno (?:account or )?(?:credit )?card\b/i.test(provider.tier);

function render() {
  const mode = ['#status', '#saved'].includes(location.hash) ? location.hash : '#directory';
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === mode) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const button of document.querySelectorAll('[data-group]')) {
    button.setAttribute('aria-pressed', button.dataset.group === category && (category !== '' || !isRecent()));
  }
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', button.dataset.view === view);
  }
  renderOptions();
  const recommended = projects.get($('#project').value);
  const onlineOnly = $('#online').checked;
  const cardlessOnly = $('#cardless').checked;
  const terms = search.value.toLowerCase().trim().split(/\s+/);
  const filtered = providers.filter(p =>
    (!category || category === p.group) && (mode !== '#saved' || saved.has(p.url)) &&
    (!isRecent() || p.added >= recentSince) &&
    (!recommended || recommended.includes(p.url)) &&
    (!onlineOnly || checks.get(p.url)?.status === 'Online') &&
    (!cardlessOnly || needsNoCard(p)) &&
    terms.every(term => p.keywords.includes(term))
  );
  const sort = sortBy.value;
  filtered.sort((a, b) => {
    if (sort === 'newest') return b.added.localeCompare(a.added);
    if (sort === 'featured') {
      if (mode === '#status') return Number(checks.get(a.url)?.status === 'Online') - Number(checks.get(b.url)?.status === 'Online');
      return a.rank - b.rank;
    }
    return a.name.localeCompare(b.name) * (sort === 'az' ? 1 : -1);
  });
  const heading = mode === '#saved' ? 'Saved providers' : mode === '#status' ? 'Hosting status' :
    search.value ? 'Search results' : categories[category]?.[0] || category || (isRecent() ? 'Recently added' : 'All providers');
  $('h2').replaceChildren(heading, element('span', filtered.length));
  $('.sort option').textContent = mode === '#status' ? 'Issues first' : 'Featured';
  $('#report').hidden = mode !== '#status';
  $('#report').textContent = checkedAt ?
    'Last checked ' + checkedAt + '. Checks measure homepage reachability only. Reachable includes sites that responded but blocked the automated check.' :
    'Status report unavailable.';
  visibleProviders = filtered;
  $('#results').className = view;
  const cards = filtered.map(p => makeCard(p, mode === '#status'));
  const showSponsor = mode === '#directory' && sort === 'featured' && !category && !isRecent() &&
    !search.value.trim() && !recommended && !onlineOnly && !cardlessOnly;
  if (showSponsor) cards.splice(2, 0, $('#sponsorCard').content.cloneNode(true));
  $('#results').replaceChildren(...cards);
  requestAnimationFrame(updateNavigator);
  $('#empty').hidden = filtered.length !== 0;
  $('#empty p').textContent = mode === '#saved' && !saved.size ?
    'Use the bookmark button to save providers on this device.' : 'No providers match your filters.';
}

function reset() {
  category = '';
  setRecent(false);
  clearOptions();
  search.value = '';
  render();
}

function theme(dark) {
  document.body.classList.toggle('dark', dark);
  $('#theme').innerHTML = icon(dark ? 'sun' : 'moon');
}
theme(read('theme') === 'dark');
$('#theme').onclick = () => {
  const dark = !document.body.classList.contains('dark');
  theme(dark);
  store('theme', dark ? 'dark' : 'light');
};
$('#empty button').onclick = () => {
  location.hash = 'directory';
  reset();
};
window.onhashchange = () => {
  $('#comparison').close();
  reset();
  focusLinked();
  openSharedComparison();
};
$('#noCard').onclick = () => {
  // replaceState skips hashchange, which would clear the filter again.
  history.replaceState(null, '', '#directory');
  reset();
  $('#cardless').checked = true;
  render();
  $('h2').focus({preventScroll: true});
  $('h2').scrollIntoView({block: 'start'});
};
$('.skip').onclick = event => {
  event.preventDefault();
  $('#browse').focus();
  $('#browse').scrollIntoView();
};
search.oninput = render;
search.onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) {
    $('h2').focus();
    $('h2').scrollIntoView({block: 'start'});
  }
};
sortBy.onchange = render;
for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => {
    view = button.dataset.view;
    store('view', view);
    render();
  };
}
document.addEventListener('keydown', event => {
  if (event.key === '/' && !event.metaKey && !event.ctrlKey &&
      !$('#comparison').open && document.activeElement.tagName !== 'INPUT') {
    event.preventDefault();
    search.focus();
  }
});

let visibleProviders = [];
const navigatorPanel = $('#navigator');
const scrollControl = $('#navigator input');
let idleTimer;
let lastScroll = window.scrollY;
function wakeNavigator() {
  navigatorPanel.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => navigatorPanel.classList.add('idle'), 3000);
}
// On phones the panel overlaps cards, so only show it when scrolling back up.
const onPhone = matchMedia('(max-width: 760px)');
for (const name of ['pointermove', 'pointerdown', 'pointerup', 'keydown', 'scroll']) {
  window.addEventListener(name, event => {
    if (!onPhone.matches || navigatorPanel.contains(event.target)) wakeNavigator();
  }, {passive: true});
}
if (onPhone.matches) navigatorPanel.classList.add('idle');
else wakeNavigator();
const scrollDistance = () => document.documentElement.scrollHeight - window.innerHeight;
function updateNavigator() {
  const distance = scrollDistance();
  const atTopOnMobile = window.innerWidth <= 760 && window.scrollY < 100;
  const navigating = document.activeElement === scrollControl || $('#finder').matches(':popover-open');
  navigatorPanel.hidden = distance < 100 || (atTopOnMobile && !navigating);
  const position = distance > 0 ? Math.round(1000 * window.scrollY / distance) : 0;
  scrollControl.value = position;
  scrollControl.setAttribute('aria-valuetext', Math.round(position / 10) + '%');
}
// Tag the balloon with the provider nearest the middle of the screen.
let tagTimer;
function showPassing() {
  const middle = window.innerHeight / 2;
  let nearest;
  let shortest = Infinity;
  for (const card of document.querySelectorAll('#results article')) {
    const {top, bottom} = card.getBoundingClientRect();
    const gap = Math.max(top - middle, middle - bottom, 0);
    if (gap < shortest) [nearest, shortest] = [card, gap];
  }
  const tag = $('#passing');
  clearTimeout(tagTimer);
  // Nothing to name until the first card reaches the middle.
  const first = $('#results article');
  if (!first || first.getBoundingClientRect().top > middle) return tag.classList.remove('show');
  tag.textContent = nearest.querySelector('h3').textContent;
  const balloon = 38;
  const travel = scrollControl.offsetHeight - balloon;
  tag.style.top = scrollControl.offsetTop + balloon / 2 + travel * scrollControl.value / 1000 + 'px';
  tag.classList.add('show');
  tagTimer = setTimeout(() => tag.classList.remove('show'), 1200);
}
window.addEventListener('scroll', () => {
  const rising = window.scrollY < lastScroll;
  navigatorPanel.classList.toggle('rising', rising);
  if (onPhone.matches) {
    if (rising) wakeNavigator();
    else if (document.activeElement !== scrollControl) navigatorPanel.classList.add('idle');
  }
  lastScroll = window.scrollY;
  updateNavigator();
  showPassing();
}, {passive: true});
window.addEventListener('scrollend', () => navigatorPanel.classList.remove('rising'));
window.addEventListener('resize', updateNavigator);
scrollControl.oninput = () => window.scrollTo(0, scrollDistance() * scrollControl.valueAsNumber / 1000);
$('#top').onclick = () => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({top: 0, behavior: calm ? 'auto' : 'smooth'});
  // Focusing the field on a touch screen would open the keyboard.
  if (!matchMedia('(pointer: coarse)').matches) search.focus({preventScroll: true});
};

// Prefer literal matches, then ordered letters ending earliest.
function matchScore(name, query) {
  const text = name.toLowerCase();
  const exact = text.indexOf(query);
  if (exact >= 0) return exact;
  let cursor = 0;
  for (const letter of query) {
    const index = text.indexOf(letter, cursor);
    if (index < 0) return Infinity;
    cursor = index + 1;
  }
  return 100 + cursor;
}
function focusCard(index) {
  const card = $('#results').querySelectorAll('article')[index];
  card.scrollIntoView({block: 'center'});
  card.querySelector('a').focus({preventScroll: true});
}
// Open links such as #fly-io on the matching card.
function focusLinked() {
  const card = $('.linked');
  if (!card) return;
  card.scrollIntoView({block: 'center'});
  card.focus({preventScroll: true});
}
function findMatches() {
  const query = $('#jumpSearch').value.trim().toLowerCase();
  const matches = visibleProviders.map((p, index) => ({index, name: p.name, score: matchScore(p.name, query)}))
    .filter(match => Number.isFinite(match.score)).sort((a, b) => a.score - b.score).slice(0, 7);
  $('#matches').replaceChildren();
  if (!matches.length) $('#matches').textContent = 'No matches in these results.';
  for (const {name, index} of matches) {
    const button = element('button', name);
    button.onclick = () => {
      $('#finder').hidePopover();
      focusCard(index);
    };
    $('#matches').append(button);
  }
}
$('#finder').onbeforetoggle = event => {
  if (event.newState === 'open') {
    $('#jumpSearch').value = '';
    findMatches();
  }
};
$('#finder').ontoggle = () => {
  updateNavigator();
  wakeNavigator();
};
$('#jumpSearch').oninput = findMatches;
$('#jumpSearch').onkeydown = event => {
  if (event.key === 'Enter') $('#matches button')?.click();
  if (event.key === 'ArrowDown') $('#matches button')?.focus();
};

async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path);
  return response.text();
}
async function init() {
  const [readme, status, dates] = await Promise.all([
    load('README.md'), load('STATUS.md').catch(() => ''),
    load('assets/added.json').then(JSON.parse).catch(() => ({}))
  ]);
  parseDirectory(readme, dates);
  // Anchor the 30-day window to the latest listing, even during quiet months.
  const latest = providers.map(p => p.added).sort().pop();
  if (latest) {
    recentSince = new Date(Date.parse(latest) - 29 * 86400000).toISOString().slice(0, 10);
    recent.hidden = false;
  } else {
    sortBy.querySelector('[value=newest]').disabled = true;
  }
  parseChecks(status);
  const reachable = [...checks.values()].filter(check => ['Online', 'Blocked', 'Redirect'].includes(check.status));
  if (checks.size) $('#reachable').textContent = reachable.length + '/' + checks.size;
  $('#total').textContent = providers.length;
  $('#cardlessTotal').textContent = providers.filter(needsNoCard).length;
  addFilter('');
  new Set(providers.map(p => p.group)).forEach(addFilter);
  $('#notice').hidden = true;
  render();
  focusLinked();
  openSharedComparison();
}
init().catch(error => {
  console.error(error);
  $('#notice').innerHTML = 'Directory unavailable. <a href="https://github.com/nuhmanpk/Awesome-Web-Hosting">Browse on GitHub</a>';
});

// Invite makers of small hosting projects, once per visitor.
const indiePanel = $('#indie');
function inviteIndie() {
  if (!read('indieInvite')) indiePanel.hidden = false;
}
function closeIndie() {
  indiePanel.hidden = true;
  store('indieInvite', 'seen');
}
$('#closeIndie').onclick = closeIndie;
$('#indie a').onclick = closeIndie;
$('#seeIndie').onclick = () => {
  closeIndie();
  history.replaceState(null, '', '#directory');
  reset();
  category = indieGroup;
  render();
  $('h2').focus({preventScroll: true});
  $('h2').scrollIntoView({block: 'start'});
};
// Wait until someone is browsing, and leave visitors of a shared card alone.
window.addEventListener('scroll', function browsing() {
  const fourth = $('#results').children[3];
  if (!fourth || fourth.getBoundingClientRect().top > window.innerHeight / 2) return;
  window.removeEventListener('scroll', browsing);
  if (!$('.linked')) inviteIndie();
}, {passive: true});

// Community totals are cached by the weekly wall update.
async function communityStats() {
  const stats = JSON.parse(await load('assets/community.json'));
  for (const key of ['stars', 'contributors', 'visits']) {
    const number = $('#' + key);
    number.textContent = stats[key].toLocaleString();
    const date = key === 'visits' ? stats.visitsChecked || stats.checked : stats.checked;
    number.title = 'As of ' + date;
  }
}
communityStats().catch(() => console.warn('Community totals unavailable'));
