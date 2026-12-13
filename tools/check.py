#!/usr/bin/env python3
"""Check the site's data files. Run it after every change to data/people.js or data/publications.js:

    python3 tools/check.py

It needs only the Python standard library. It reports every problem it finds and exits with status 1 if
there is at least one, so a broken data file is caught before the page is published.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB_TYPES = ["article", "inproceedings", "workshop", "incollection", "proceedings", "techreport", "phdthesis", "mastersthesis", "misc"]
errors, warnings = [], []


def load(rel, name):
    """Return the JSON value assigned to window.SITE_DATA.<name> in a data file."""
    path = os.path.join(ROOT, rel)
    try:
        text = open(path, encoding="utf-8").read()
    except OSError as e:
        errors.append(f"{rel}: cannot be read ({e})")
        return None
    marker = f"window.SITE_DATA.{name} ="
    if marker not in text:
        errors.append(f"{rel}: the line '{marker} …' is missing")
        return None
    body = text[text.index(marker) + len(marker):].strip()
    if body.endswith(";"):
        body = body[:-1]
    try:
        return json.loads(body)
    except json.JSONDecodeError as e:
        line = text[:text.index(marker)].count("\n") + e.lineno
        errors.append(f"{rel}: not valid JSON near line {line}: {e.msg} "
                      "(use double quotes; no comma after the last item; no comments inside the data)")
        return None


def is_local(url):
    return not re.match(r"^(https?:|mailto:|#)", url)


_listings = {}


def spelled_exactly(rel):
    """True if every folder and the file exist with exactly this spelling. A Mac does not tell 'Fig.PNG' from
    'fig.png', but the web server does, so a wrong capital letter only shows as a missing file once online."""
    path = ROOT
    for part in rel.split("/"):
        if part in ("", "."):
            continue
        if path not in _listings:
            try:
                _listings[path] = set(os.listdir(path))
            except OSError:
                _listings[path] = set()
        if part not in _listings[path]:
            return False
        path = os.path.join(path, part)
    return True


def need_file(where, rel):
    if not os.path.isfile(os.path.join(ROOT, rel)):
        errors.append(f"{where}: file not found: {rel}")
    elif not spelled_exactly(rel):
        errors.append(f"{where}: upper/lower case of the file name differs from the file on disk: {rel}")
    elif re.search(r"[^A-Za-z0-9_./-]", rel):
        warnings.append(f"{where}: avoid spaces and special characters in file names: {rel}")


def check_publications(pubs):
    if not isinstance(pubs, list):
        errors.append("data/publications.js: the data must be a list [ … ]")
        return
    seen = {}
    for n, p in enumerate(pubs):
        where = f"publication #{n + 1} ({p.get('key', 'no key') if isinstance(p, dict) else '?'})"
        if not isinstance(p, dict):
            errors.append(f"{where}: must be an object {{ … }}")
            continue
        for field in ("key", "type", "title"):
            if not isinstance(p.get(field), str) or not p[field].strip():
                errors.append(f"{where}: '{field}' is required and must be text")
        if p.get("key") in seen:
            errors.append(f"{where}: the key is already used by publication #{seen[p['key']] + 1}")
        seen[p.get("key")] = n
        if p.get("type") not in PUB_TYPES:
            errors.append(f"{where}: 'type' must be one of {', '.join(PUB_TYPES)}")
        if not isinstance(p.get("year"), int) or not 1990 <= p["year"] <= 2100:
            errors.append(f"{where}: 'year' is required and must be a number such as 2027 (no quotes)")
        names = [k for k in ("authors", "editors") if p.get(k)]
        if not names:
            errors.append(f"{where}: needs 'authors' (or 'editors' for edited proceedings)")
        for k in names:
            if not isinstance(p[k], list) or not all(isinstance(a, str) and a.strip() for a in p[k]):
                errors.append(f"{where}: '{k}' must be a list of names, one name per item")
        if "date" in p and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(p["date"])):
            errors.append(f"{where}: 'date' must look like 2027-03-15")
        elif "date" in p and isinstance(p.get("year"), int) and not str(p["date"]).startswith(str(p["year"])):
            warnings.append(f"{where}: 'date' {p['date']} is not in the year {p['year']}")
        for k in ("venue", "note", "abstract", "image"):
            if k in p and not isinstance(p[k], str):
                errors.append(f"{where}: '{k}' must be text")
        if p.get("image"):
            need_file(where, p["image"])
        links = p.get("links", [])
        if not isinstance(links, list):
            errors.append(f"{where}: 'links' must be a list")
            links = []
        for l in links:
            if not isinstance(l, dict) or not isinstance(l.get("url"), str) or not isinstance(l.get("label"), str):
                errors.append(f"{where}: every link needs a 'label' and a 'url'")
            elif is_local(l["url"]):
                need_file(where, l["url"])
        if "extra" in p and (not isinstance(p["extra"], dict) or not all(isinstance(v, str) for v in p["extra"].values())):
            errors.append(f"{where}: 'extra' must be an object of text values")
        unknown = set(p) - {"key", "type", "title", "authors", "editors", "year", "date", "venue", "note", "links", "image", "extra", "abstract"}
        if unknown:
            warnings.append(f"{where}: unknown field(s) {', '.join(sorted(unknown))} are ignored by the page")
    return len(pubs)


def check_people(people):
    if not isinstance(people, dict):
        errors.append("data/people.js: the data must be an object { \"groups\": […], \"alumni\": […] }")
        return
    count = 0
    for part in ("groups", "alumni"):
        groups = people.get(part, [])
        if not isinstance(groups, list):
            errors.append(f"data/people.js: '{part}' must be a list")
            continue
        for g in groups:
            title = g.get("title") if isinstance(g, dict) else None
            if not isinstance(title, str) or not title.strip():
                errors.append(f"data/people.js: every entry of '{part}' needs a 'title'")
            members = g.get("members", []) if isinstance(g, dict) else []
            if not isinstance(members, list):
                errors.append(f"data/people.js: 'members' of {title!r} must be a list")
                continue
            for m in members:
                where = f"data/people.js: {title} / {m.get('name', '?') if isinstance(m, dict) else '?'}"
                if not isinstance(m, dict) or not isinstance(m.get("name"), str) or not m["name"].strip():
                    errors.append(f"{where}: every member needs a 'name'")
                    continue
                count += 1
                for k in ("photo", "url", "role", "now"):
                    if k in m and not isinstance(m[k], str):
                        errors.append(f"{where}: '{k}' must be text")
                if m.get("photo"):
                    need_file(where, m["photo"])
                unknown = set(m) - {"name", "photo", "url", "role", "now"}
                if unknown:
                    warnings.append(f"{where}: unknown field(s) {', '.join(sorted(unknown))} are ignored by the page")
    return count


def check_page():
    try:
        page = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    except OSError as e:
        errors.append(f"index.html: cannot be read ({e})")
        return
    for ref in re.findall(r'(?:src|href)="([^"#?]+)', page):
        if is_local(ref) and not ref.startswith("//"):
            need_file("index.html", ref)
    for needed in ("data/people.js", "data/publications.js", "assets/js/banner.js", "assets/js/site.js"):
        if f'src="{needed}"' not in page:
            errors.append(f"index.html: the script tag for {needed} is missing")
    # Files the stylesheets point to (fonts).
    css_dir = os.path.join(ROOT, "assets/css")
    for name in sorted(os.listdir(css_dir)) if os.path.isdir(css_dir) else []:
        if name.endswith(".css"):
            css = open(os.path.join(css_dir, name), encoding="utf-8").read()
            for ref in re.findall(r'url\(["\']?([^"\')]+)', css):
                if is_local(ref) and not ref.startswith("data:"):
                    need_file(f"assets/css/{name}", os.path.normpath(os.path.join("assets/css", ref)))


pubs = load("data/publications.js", "publications")
people = load("data/people.js", "people")
n_pubs = check_publications(pubs) if pubs is not None else None
n_people = check_people(people) if people is not None else None
check_page()

for w in warnings:
    print("warning:", w)
for e in errors:
    print("ERROR:", e)
if errors:
    print(f"\n{len(errors)} problem(s) found. Fix them before publishing the page.")
    sys.exit(1)
print(f"OK: {n_pubs} publications, {n_people} people, all referenced files present.")
