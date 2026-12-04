"""Offline Atom 1.0 checks; no dependency, network or external validator."""
import pathlib
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime
from urllib.parse import urlsplit

ATOM = 'http://www.w3.org/2005/Atom'
NS = {'a': ATOM}
SITE = 'https://agentinfraindex.com'


def verify_atom(data):
    root = ET.fromstring(data)
    assert root.tag == '{%s}feed' % ATOM, 'Atom feed namespace'
    entries = root.findall('a:entry', NS)
    assert len(entries) <= 100, 'bounded feed'
    ids, dates = [], []
    for node in [root] + entries:
        for name in ['id', 'title', 'updated']:
            fields = node.findall('a:' + name, NS)
            assert len(fields) == 1 and fields[0].text, 'one nonempty ' + name
        identity = node.findtext('a:id', namespaces=NS)
        assert urlsplit(identity).scheme == 'https', 'absolute stable identity'
        ids.append(identity)
        updated = node.findtext('a:updated', namespaces=NS)
        assert re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z', updated), 'RFC 3339 timestamp'
        dates.append(datetime.fromisoformat(updated.replace('Z', '+00:00')))
        links = node.findall('a:link', NS)
        assert any(link.get('rel') == 'alternate' and link.get('type') == 'text/html' for link in links)
        for link in links:
            url = urlsplit(link.get('href', ''))
            assert url.scheme == 'https' and url.netloc == 'agentinfraindex.com', 'public absolute link'
        if node is not root:
            summary = node.find('a:summary', NS)
            assert summary is not None and summary.get('type') == 'text' and summary.text
        for name in ['title', 'summary']:
            text = node.find('a:' + name, NS)
            if text is not None:
                assert not list(text), 'plain text, no injected markup'
    assert len(set(ids)) == len(ids), 'unique identities'
    assert dates[1:] == sorted(dates[1:], reverse=True), 'newest first'
    assert not entries or dates[0] == max(dates[1:]), 'feed date from content'
    assert root.findtext('a:author/a:name', namespaces=NS), 'inherited author'
    self_links = [link for link in root.findall('a:link', NS) if link.get('rel') == 'self']
    assert len(self_links) == 1 and self_links[0].get('href') == SITE + '/feed.xml'
    assert self_links[0].get('type') == 'application/atom+xml'
    return len(entries)


if __name__ == '__main__':
    if sys.argv[1] == '-':
        print('Verified Atom: %s entries' % verify_atom(sys.stdin.buffer.read()))
    else:
        dist = pathlib.Path(sys.argv[1])
        count = verify_atom((dist / 'feed.xml').read_bytes())
        for path in ['index.html', 'benchmarks/index.html', 'compare/index.html', 'p/sandbase/index.html']:
            html = (dist / path).read_text()
            assert 'rel="alternate" type="application/atom+xml"' in html and 'href="' + SITE + '/feed.xml"' in html
            assert 'href="/feed.xml">Feed</a>' in html, 'visible footer discovery'
        assert SITE + '/feed.xml' in (dist / 'llms.txt').read_text()
        home = (dist / 'index.html').read_text()
        section = re.search(r'<section[^>]*aria-labelledby="discovery-heading"[^>]*>.*?</section>', home, re.S)
        assert section and 'href="/discover/"' in section[0], 'homepage discovery entry'
        assert '/feed.xml\n  Content-Type: application/atom+xml; charset=utf-8' in (dist / '_headers').read_text()
        print('Verified Atom: %s entries; layout, footer, llms and XML headers' % count)
