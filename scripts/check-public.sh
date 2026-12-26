#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
import fnmatch
import os
from pathlib import Path
import re
import subprocess
import sys

root = Path.cwd()
# Private identity and setup terms are stored only as salted SHA-256 digests of
# lowercase word tokens and adjacent word pairs, so this public file names nothing.
TOKEN_SALT = 'aii-public-check:'
PRIVATE_TOKEN_DIGESTS = {
    'ee4b37acd8cd744fe856781e045136556d3b4bba80cadbed7d77f51480adc420',
    'eeb720d7a614689455b01b4555b074cc3f8e00de8dc29019f0bf75221992e368',
    '114a689bb0dc29d1182044867448482e86b7bc1c26718554e3427fdf19831a59',
    '13e0f78dcb4869639374f377a1850ad292bf0959f015025b5034e0ee7f2fa810',
    '37ebfab3d10e8779a9f29e381170b092b0b6a84e82c0c67a9793a556aca17056',
    '3a35777d25c07382b6f17c80dec909bb6bb024c64f1ffc49c3077627dae882c1',
    '3ff6e307801198f62f440499c5722a56ae1ecadab08b57d8104489de751ed358',
    '4582da2a76cb2eafa4c73d119ab7f7b7afc6551ca48f94c0eb847eb7a0709aeb',
    '57d3320d6d66113f8e0b28a7c63e213de0b593b7055b518017e8669e3ea42264',
    '59f7c2ffc16d496bdab710055421edb89e654bdb0816235d91b696b0880c5dd0',
    '69b97295b3252d45079d8a01081516cd199371be88afa84747d696dd58127e8e',
    '6ac6648b158d17087d7a7bdd40e2be39bc026b5f5afcd6c5f206cbffa35027b0',
    '6b8463fcb5cd3f2d82ea742673ec40bd869898003f0112b73e8febdc81112800',
    '6c0c8cdb475ac980df9195176e8ba13e02f0440f6c430e5592c46a37564db6b2',
    '793a88fcd75150c1a6354ffccacb89896b8747f4f42b48c14d5ff6681a9ba633',
    '98bd3533ad08085cd38def48b2e417fe8ba60301eac8ece4a61dcc5225b9a36c',
    'a86e5bfbd42389d7996a886dacfdcce3eb4ae2e7e19617b7078096fc54308a71',
    'ababb92f2ead0eff4c19a2bd7c66010c6487d535116e38c130b5c60c49bba410',
    'ae5e6f29a7bbd1cacef2fca4fd204532a68197443dc3bd23cead61df7453e1cd',
    'b7a8e738888dc22186b401cd27a6be48d903a509add50c09aa2762b0a9e742ce',
    'be32c838279b16b4e1ab6f008fd01bb3949799a05ee055255e8ba6d481bd43c2',
    'bee01d09bc9054d803f7520879b86519c5de28bd09ba3270102e4350342197c2',
    'c227535fc1242e6dc82f185ee4c4733df168d0051e5735ac10c04757d19f6419',
    'c2d7b17cdab12a1eff3585a761d4fef9b86a3158c4eb6b1af5dda7dadf6ed5ab',
    'da26f853da06a76fee42ae6efe2bc80550166f1c89d281ef570bf67dbe66576e',
    'df2ca9ac9d45fb778cd559f49aff4b2e0e090cb1787b8132c5e824f39c8ddfc6',
    'e61878df7ff5ab85f7855de122bd1a67af3181202de2eea1e832b35dc81c3d91',
    'f143c60f60f1e1b5d7458ede5b2a23564d8582ae797eb054cdb05e7c4be805b4',
    'ff5d6b5ce6f76d8017649e2664d47639242614e6771e671b0d88b53b6e9004a6',
}
privacy = {
    'absolute-user-path': r'/[U]sers/|/[h]ome/',
    'machine-host': r'\b[a-z0-9][a-z0-9._-]{0,253}\.[l]ocal\b',
    'private-network': r'(?<![\d.])100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}(?![\d.])',
}
import hashlib

def private_terms(line):
    """Yield (start, end) spans of tokens or token pairs whose digest is listed."""
    spaced = re.sub(r'(?<=[a-z0-9])(?=[A-Z])', ' ', line)
    # Inserted spaces shift offsets. Map spans back to the original line so an allow rule
    # is compared with the text it actually covers.
    inserted = [m.start() for m in re.finditer(r'(?<=[a-z0-9])(?=[A-Z])', line)]
    candidates = []
    for text, back in ((line, lambda i: i), (spaced, lambda i: i - sum(1 for n, b in enumerate(inserted) if b + n < i))):
        words = [(m.group().lower(), back(m.start()), back(m.end())) for m in re.finditer(r'[A-Za-z0-9]+', text)]
        candidates += [(w, a, b) for w, a, b in words]
        candidates += [(f'{w1} {w2}', a, b) for (w1, a, _), (w2, _, b) in zip(words, words[1:])]
    for value, start, end in candidates:
        if hashlib.sha256((TOKEN_SALT + value).encode()).hexdigest() in PRIVATE_TOKEN_DIGESTS:
            yield start, end

keys = {
    'secret-key': r's[k]-[A-Za-z0-9]{20,}|g[h]p_|g[h]o_|github_[p]at_|xo[x][abpr]-|A[K]IA[0-9A-Z]{16}|-----BEGIN [^-\n]*PRIVATE KEY-----',
}
lockfile_integrity = re.compile(r'sha(?:256-[A-Za-z0-9+/]{43}=|384-[A-Za-z0-9+/]{64}|512-[A-Za-z0-9+/]{86}==)(?="\],?$)')
email = re.compile(r'(?<![A-Z0-9.!#$%&*+/=?^_`{|}~-])[A-Z0-9.!#$%&*+/=?^_`{|}~-]{1,64}@[A-Z0-9-]{1,63}(?:\.[A-Z0-9-]{1,63})*\.[A-Z]{2,63}\b', re.I)
ignored_dirs = {'.git', 'node_modules', 'dist', '.astro', '.wrangler', '.venv', '__pycache__'}
allow = []
allow_path = root / 'scripts/check-public.allow'
if allow_path.exists():
    for number, line in enumerate(allow_path.read_text().splitlines(), 1):
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        if ':' not in line:
            print(f'scripts/check-public.allow:{number}: invalid-allow-rule')
            sys.exit(1)
        path, expression = line.split(':', 1)
        allow.append((path, re.compile(expression, re.I)))

def permitted_span(path, line, start, end):
    # An allow rule must cover the match itself, not merely another part of the line.
    return any(fnmatch.fnmatchcase(path, glob) and any(m.start() <= start and m.end() >= end for m in regex.finditer(line)) for glob, regex in allow)

def permitted(path, line, match):
    return permitted_span(path, line, match.start(), match.end())

def example_email(value):
    local, domain = value.lower().rsplit('@', 1)
    return value.lower() == 'hello@agentinfraindex.com' or local in {'noreply', 'no-reply'} or domain == 'users.noreply.github.com' or domain in {'example.com', 'example.org', 'example.net'} or domain.endswith(('.example', '.invalid', '.test', '.example.com', '.example.org', '.example.net'))

files = []
if (root / '.git').exists():
    data = subprocess.check_output(['git', 'ls-files', '-z'])
    files = [Path(os.fsdecode(p)) for p in data.split(b'\0') if p]
else:
    for base, dirs, names in os.walk(root, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in ignored_dirs)
        files.extend((Path(base) / n).relative_to(root) for n in names)

# Only these visually reviewed screenshot bytes may ship as binary assets.
reviewed_images = {
    "docs/images/directory-map.png": "0b3469af3dc11479b1888462dd9e1e6ecb7ff36675bfe795e4b0273ca89e355e",
    "docs/images/mobile-comparison.png": "72a7aa4da71371b32f70c2e8348e98974d695d7ff8d51d4fc82a2eb512680f47",
}
failures = set()
# Check environment files even if untracked or ignored, and do not follow symlinks.
for base, dirs, names in os.walk(root, followlinks=False):
    dirs[:] = sorted(d for d in dirs if d not in ignored_dirs)
    for name in names:
        if name == '.env' or name.startswith('.env.'):
            failures.add((str((Path(base) / name).relative_to(root)), 1, 'environment-file'))
for relative in files:
    path = relative.as_posix()
    target = root / relative
    if target.is_symlink():
        failures.add((path, 1, 'symlink-review-required'))
        continue
    if not target.exists():
        failures.add((path, 1, 'tracked-file-missing'))
        continue
    if any(part in {'.local', '.secrets', 'secrets'} for part in relative.parts) or target.suffix.lower() in {'.pem', '.key'}:
        failures.add((path, 1, 'private-file'))
    if target.stat().st_size > 5 * 1024 * 1024:
        failures.add((path, 1, 'oversized-file'))
    data = target.read_bytes()
    if path in reviewed_images and hashlib.sha256(data).hexdigest() == reviewed_images[path]:
        continue
    if b'\0' in data:
        failures.add((path, 1, 'binary-file'))
        continue
    if path == 'site/wrangler.toml' and re.search(rb'^\s*(?:id|database_id)\s*=', data, re.M):
        failures.add((path, 1, 'deployment-binding-in-template'))
    patterns = {**privacy, **keys}
    if path in {'scripts/check-public.sh', 'scripts/check-public.allow'}:
        patterns = keys
    for number, line in enumerate(data.decode('utf-8', errors='replace').splitlines(), 1):
        for name, expression in patterns.items():
            for match in re.finditer(expression, line, re.I):
                if not permitted(path, line, match):
                    failures.add((path, number, name))
        if path not in {'scripts/check-public.sh', 'scripts/check-public.allow'}:
            integrity_spans = [m.span() for m in lockfile_integrity.finditer(line)] if relative.name == 'bun.lock' else []
            for start, end in private_terms(line):
                if any(a <= start and b >= end for a, b in integrity_spans):
                    continue
                if not permitted_span(path, line, start, end):
                    failures.add((path, number, 'private-term'))
        for match in email.finditer(line):
            if not example_email(match.group()) and not permitted(path, line, match):
                failures.add((path, number, 'nonpublic-email'))
for path, number, name in sorted(failures):
    print(f'{path}:{number}: {name}')
print(f'Public check: {len(files)} files; {len(failures)} violations.')
sys.exit(bool(failures))
PY
