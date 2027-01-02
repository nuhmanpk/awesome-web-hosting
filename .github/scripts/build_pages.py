"""Build one static page per provider in host/, plus sitemap.xml."""
import json
import re
import shutil
from datetime import date
from html import escape
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from validate_readme import CATEGORIES, ROW

SITE = "https://nuhmanpk.github.io/awesome-web-hosting/"
REPO = "https://github.com/nuhmanpk/Awesome-Web-Hosting"
OUT = Path("host")


def slug(name):
    """Keep in sync with slug() in assets/site.js."""
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", name.lower()))


def load_providers():
    providers, category = [], None
    for line in Path("README.md").read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            category = line[3:].strip()
        row = ROW.match(line)
        if category in CATEGORIES and row:
            name, url, description, tier = (part.replace("**", "").strip() for part in row.groups())
            group = re.sub(r"^\W+", "", category)
            providers.append(dict(name=name, url=url, description=description, tier=tier, group=group, slug=slug(name)))
    return providers


def load_picks():
    """Map provider URLs to the use cases in the README's Quick Pick table."""
    picks = {}
    for use, links in re.findall(r"^\| ([^|\[]+) \| (\[.+) \|$", Path("README.md").read_text(encoding="utf-8"), re.M):
        for url in re.findall(r"\]\((https?://[^)]+)\)", links):
            picks.setdefault(url, []).append(use)
    return picks


def load_checks():
    text = Path("STATUS.md").read_text(encoding="utf-8")
    checked = re.search(r"Last checked \*\*(\d{4}-\d\d-\d\d)", text)
    rows = re.findall(r"^\| \[.+?\]\((https?://[^\s)]+)\) \| [^|]*?([A-Za-z]+) \| `.*?` \|$", text, re.M)
    return (checked.group(1) if checked else ""), dict(rows)


def nice_date(value):
    day = date.fromisoformat(value)
    return f"{day:%B} {day.day}, {day.year}"


QUANTITY = re.compile(
    r"^((?:up to )?(?:unlimited|\$?\d[\d.,]*(?:%|-(?:day|month|hour)\b|[kKM]\b|[ -]?(?:[KMGT]i?B|GHz|hrs?|hours?|h|min)\b(?!-))?)"
    r"(?:/\w+)?) ?(.*)$", re.I)


def split_limits(tier):
    """Split on punctuation outside brackets: '3 sites, 1 GB storage.' gives two limits."""
    parts = re.split(r"[,;.]\s+(?![^()]*\))", tier.rstrip("."))
    tiles, rest = [], []
    for part in parts:
        match = QUANTITY.match(part)
        if match and len(match[1]) <= 12 and re.match(r"\w[^/]{2,33}$|\w+(?: \w+)*/\w+$", match[2]):
            tiles.append(match.groups())
        else:
            rest.append(part)
    return tiles[:6], rest + [" ".join(t) for t in tiles[6:]]


def tier_html(tier):
    tiles, rest = split_limits(tier)
    html = ""
    if tiles:
        html = '<ul class="tiles">' + "".join(
            f"<li><b>{escape(amount[0].upper() + amount[1:])}</b> {escape(label)}</li>" for amount, label in tiles) + "</ul>"
    # Keep the exact wording whenever the tiles do not cover all of it.
    if rest or not tiles:
        html += f'<p class="exact">{escape(tier)}</p>'
    return html


def card_needed(tier):
    if re.search(r"\bno (?:account or )?(?:credit )?card\b", tier, re.I):
        return "Not needed"
    if re.search(r"(?:card|payment method) required", tier, re.I):
        return "Required"
    return "Not stated"


def custom_domain(tier):
    if re.search(r"no custom domain", tier, re.I):
        return "Not included"
    if re.search(r"(?:custom|own) domains?\b[^.;,]{0,40}(?:paid|\bpro\b)", tier, re.I):
        return "Paid plans only"
    if re.search(r"custom domain", tier, re.I):
        return "Included"
    return "Not stated"


def idle(tier):
    if re.search(r"no sleep|not sleep", tier, re.I):
        return "Stays awake"
    if re.search(r"\bsleeps\b|\bpause\b", tier, re.I):
        return "Sleeps or pauses"
    return ""


def logo(p):
    return f'<span class="logo" data-host="{escape(urlsplit(p["url"]).hostname)}" aria-hidden="true">{escape(p["name"][0].upper())}</span>'


def neighbours(provider, providers, count=6):
    """Pick the next providers in the category, so every page gets linked."""
    group = [p for p in providers if p["group"] == provider["group"]]
    at = group.index(provider)
    return (group[at + 1:] + group[:at])[:count]


def page(p, providers, checks, checked, added, picks, version):
    name, address = escape(p["name"]), f"{SITE}host/{p['slug']}/"
    trial = re.search(r"trial only", p["tier"], re.I)
    offer = "free trial" if trial else "free tier"
    summary = f"{p['name']} {offer}: {p['tier']} {p['description']}"
    summary = escape(summary if len(summary) <= 158 else summary[:155].rsplit(" ", 1)[0] + "…")
    title = f"{name} {offer}: limits and alternatives"
    similar = neighbours(p, providers)
    rivals = similar[:3]
    status = checks.get(p["url"], "")
    facts = [
        ("Category", escape(p["group"])),
        ("Credit card", card_needed(p["tier"])),
        ("Custom domain", custom_domain(p["tier"])),
    ]
    if idle(p["tier"]):
        facts.append(("When idle", idle(p["tier"])))
    if p["url"] in picks:
        facts.append(("Our pick for", "<br>".join(escape(use) for use in picks[p["url"]])))
    if status and checked:
        facts.append(("Website check", f'<span class="status" data-status="{escape(status)}">{escape(status)}</span> {nice_date(checked)}'))
    if p["url"] in added:
        facts.append(("Listed since", nice_date(added[p["url"]])))
    rows = "".join(
        f'<tr{" class=this" if o is p else ""}><th scope="row">'
        + (escape(o["name"]) if o is p else f'<a href="../{o["slug"]}/">{escape(o["name"])}</a>')
        + f'</th><td>{escape(o["tier"])}</td><td>{card_needed(o["tier"])}</td></tr>'
        for o in [p] + rivals)
    compare = "../../#compare=" + ",".join(o["slug"] for o in ([p] + rivals)[:3])
    badge = escape(f"[![Listed on Awesome Web Hosting]({SITE}assets/badge.svg)]({address})")
    report = escape(f"{REPO}/issues/new?" + urlencode(
        {"template": "outdated.yml", "title": "Outdated: " + p["name"], "provider": p["name"]}))
    others = "".join(
        f'<li>{logo(o)}<div><a href="../{o["slug"]}/">{escape(o["name"])}</a><p>{escape(o["description"])}</p></div></li>'
        for o in similar)
    crumbs = json.dumps({
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Free web hosting", "item": SITE},
            {"@type": "ListItem", "position": 2, "name": p["name"], "item": address},
        ]}, ensure_ascii=False).replace("<", "\\u003c")
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title} | Awesome Web Hosting</title>
  <meta name="description" content="{summary}">
  <link rel="canonical" href="{address}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Awesome Web Hosting">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{summary}">
  <meta property="og:url" content="{address}">
  <meta property="og:image" content="{SITE}assets/social-preview.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">{crumbs}</script>
  <link rel="icon" href="../../assets/mark.svg">
  <link rel="stylesheet" href="../../assets/site.css{version}">
  <script defer src="../../assets/host.js{version}"></script>
</head>
<body class="provider-page">
  <script>try {{ if (localStorage.getItem('awh.theme') === 'dark') document.body.classList.add('dark'); }} catch {{}}</script>
  <header>
    <div class="wrap bar">
      <a class="brand" href="../../"><img src="../../assets/mark.svg" width="33" height="33" alt="">Awesome Web Hosting</a>
      <a class="all" href="../../">All providers</a>
    </div>
  </header>
  <main>
    <section class="hero">
      <div class="wrap host-intro">
        <a class="back" href="../../#{p["slug"]}">← Back to directory</a>
        <div class="host-title">{logo(p)}<h1>{name} <em>{offer}</em></h1></div>
        <p class="lead">{escape(p["description"])}</p>
        <div class="actions">
          <a href="{escape(p["url"])}" target="_blank" rel="noopener">Visit {name}</a>
          <button id="sharePage" hidden>Share page</button>
        </div>
      </div>
    </section>
    <div class="wrap host-body">
      <div>
        <section class="panel tier">
          <h2>What you get for free</h2>
          {tier_html(p["tier"])}
        </section>
        <section class="panel">
          <h2>{name} vs similar hosts</h2>
          <div class="versus" tabindex="0" role="region" aria-label="Free tier comparison">
            <table><thead><tr><th scope="col">Provider</th><th scope="col">{"Free offer" if trial else "Free tier"}</th><th scope="col">Credit card</th></tr></thead><tbody>{rows}</tbody></table>
          </div>
          <a class="more" href="{compare}">Compare side by side →</a>
        </section>
      </div>
      <aside class="panel glance" aria-labelledby="glance">
        <h2 id="glance">At a glance</h2>
        <dl>{"".join(f"<div><dt>{label}</dt><dd>{value}</dd></div>" for label, value in facts)}</dl>
        <p class="note">Free plans can change, so confirm limits on the provider’s site. The website check only shows that the homepage responds.</p>
        <a class="more" href="{report}" target="_blank" rel="noopener">Report outdated info</a>
      </aside>
    </div>
    <section class="wrap">
      <h2>More {escape(p["group"].lower() if p["group"].isascii() and "VPS" not in p["group"] else p["group"])}</h2>
      <ul class="others">{others}</ul>
    </section>
    <section class="wrap">
      <div class="panel maker">
        <div>
          <h2>Work on {name}?</h2>
          <p>Show visitors you are listed. Paste this badge into your README, or <a href="{REPO}/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener">update your listing</a>.</p>
        </div>
        <img src="../../assets/badge.svg" width="202" height="36" alt="Listed on Awesome Web Hosting">
        <button id="copyBadge" data-code="{badge}" hidden>Copy badge code</button>
      </div>
    </section>
  </main>
  <div id="toast" popover="manual" role="status"></div>
  <footer class="wrap">
    <a href="../../">All free hosting providers</a>
    <a href="{REPO}" target="_blank" rel="noopener">GitHub</a>
  </footer>
</body>
</html>
"""


def main():
    providers = load_providers()
    slugs = [p["slug"] for p in providers]
    clashes = {s for s in slugs if not s or slugs.count(s) > 1}
    if not providers or clashes:
        raise SystemExit(f"Cannot build pages. Providers: {len(providers)}, clashing names: {sorted(clashes)}")
    checked, checks = load_checks()
    picks = load_picks()
    added = json.loads(Path("assets/added.json").read_text())
    version = re.search(r"assets/site\.css(\?v=\w+)?", Path("index.html").read_text(encoding="utf-8")).group(1) or ""
    OUT.mkdir(exist_ok=True)
    for old in OUT.iterdir():
        if old.is_dir() and old.name not in slugs:
            shutil.rmtree(old)
    for p in providers:
        folder = OUT / p["slug"]
        folder.mkdir(exist_ok=True)
        (folder / "index.html").write_text(page(p, providers, checks, checked, added, picks, version), encoding="utf-8")
    links = [SITE] + [f"{SITE}host/{s}/" for s in slugs]
    Path("sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"<url><loc>{link}</loc></url>\n" for link in links) + "</urlset>\n")
    print(f"Built {len(providers)} provider pages")


if __name__ == "__main__":
    main()
