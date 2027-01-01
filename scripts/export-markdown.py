"""Build Markdown from the same rendered main content as the human site. No network."""
from html.parser import HTMLParser
import datetime
import json
import pathlib
import re
from urllib.parse import urljoin, urlparse, urlsplit, urlunsplit

ROOT = pathlib.Path(__file__).resolve().parents[1]
SITE = 'https://agentinfraindex.com'
VOID = {'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
class Node:
    def __init__(self, tag='', attrs=None):
        self.tag, self.attrs, self.children = tag, dict(attrs or []), []
    def text(self):
        return ''.join(c if isinstance(c,str) else c.text() for c in self.children)
    def find(self, tag):
        if self.tag == tag: return self
        for c in self.children:
            if isinstance(c,Node):
                found = c.find(tag)
                if found is not None: return found
        return None
class Tree(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node(); self.stack = [self.root]
    def handle_starttag(self,tag,attrs):
        node=Node(tag,attrs);self.stack[-1].children.append(node)
        if tag not in VOID: self.stack.append(node)
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i].tag==tag:
                del self.stack[i:];break
    def handle_data(self,data): self.stack[-1].children.append(data)

def clean(text): return re.sub(r'\s+',' ',text).strip()
def render(node, base):
    if isinstance(node,str): return re.sub(r'\s+',' ',node)
    tag,a=node.tag,node.attrs
    if tag in {'script','style','noscript','svg','iframe','button','form','select','textarea'} or 'hidden' in a or a.get('aria-hidden')=='true': return ''
    if tag=='pre':
        text=node.text().strip()
        if 'data-guide-text' in a: return '\n\n'+text+'\n\n'
        fence='`'*max(3,max([len(m) + 1 for m in re.findall(r'`+',text)] or [3]))
        return '\n\n'+fence+'\n'+text+'\n'+fence+'\n\n'
    if tag=='table':
        def descendants(n,wanted):
            return ([n] if n.tag==wanted else []) + [v for c in n.children if isinstance(c,Node) for v in descendants(c,wanted)]
        rows=[]
        for row in descendants(node,'tr'):
            cells=[clean(''.join(render(c,base) for c in cell.children)).replace('|','\\|') for cell in row.children if isinstance(cell,Node) and cell.tag in {'th','td'}]
            if cells: rows.append(cells)
        if not rows:return ''
        width=max(map(len,rows));rows=[row+['']*(width-len(row)) for row in rows]
        rows.insert(1,['---']*width)
        caption = node.find('caption')
        label = clean(caption.text()) + '\n\n' if caption else ''
        return '\n\n'+label+'\n'.join('| '+' | '.join(row)+' |' for row in rows)+'\n\n'
    body=''.join(render(c,base) for c in node.children)
    if tag=='a':
        body=re.sub(r'^#{1,6}\s*','',clean(body)).strip()
        href=urljoin(base,a.get('href',''))
        # HTML pages tag outbound links with utm_source=agentinfraindex; Markdown keeps canonical URLs.
        href=strip_outbound_utm(href)
        # Preserve the documented message composer without allowing arbitrary app links.
        if urlparse(href).scheme not in {'https','http','mailto'} and not re.fullmatch(
            r'grokbot://app/v1/prompt\?text=(?:[A-Za-z0-9._~!-]|%[0-9a-fA-F]{2})+', href
        ):
            return body
        return ' ['+clean(body).replace(']','\\]')+']('+href.replace(' ','%20').replace('(','%28').replace(')','%29')+') ' if clean(body) else ''
    if re.fullmatch(r'h[1-6]',tag):return '\n\n'+'#'*int(tag[1])+' '+clean(body)+'\n\n'
    if tag=='ol':
        items=[c for c in node.children if isinstance(c,Node) and c.tag=='li']
        return '\n'+'\n'.join(str(i)+'. '+''.join(render(c,base) for c in item.children).strip() for i,item in enumerate(items,1))+'\n'
    if tag=='li':return '\n- '+body.strip()+'\n'
    if tag in {'strong','b'}:return '**'+body.strip()+'**' if body.strip() else ''
    if tag=='code':return '`'+body.strip()+'`'
    if tag=='br':return '\n'
    if tag=='img':return a.get('alt','')
    if tag in {'p','div','section','article','aside','details','summary','dl','dt','dd','ul','ol','nav','figure','figcaption'}:return '\n'+body.strip()+'\n'
    return body

def strip_outbound_utm(href):
    """Remove the utm_source=agentinfraindex added to outbound HTML links."""
    parts=urlsplit(href)
    if not parts.query: return href
    kept=[pair for pair in parts.query.split('&') if pair != 'utm_source=agentinfraindex']
    if len(kept)==len(parts.query.split('&')): return href
    return urlunsplit((parts.scheme,parts.netloc,parts.path,'&'.join(kept),parts.fragment))

def export_markdown(source, url):
    tree=Tree();tree.feed(source);main=tree.root.find('main')
    if main is None:raise ValueError('Page lacks main content: '+url)
    title=main.find('h1')
    freshness=title.attrs.get('data-freshness') if title else None
    text=render(main,url).strip()
    # Keep indentation inside fenced examples, especially YAML configurations.
    text=re.sub(r'^(`{3,})\n.*?^\1$|^[ \t]+',lambda m: m[0] if m[1] else '',text,flags=re.M|re.S)
    if freshness:
        text=f'{freshness}\n\n> Source: {url}\n\n'+text
    else:
        snapshot=datetime.datetime.now(datetime.timezone.utc).date().isoformat()
        text=f'> Source: {url} | Content snapshot: {snapshot}. Check individual evidence and review deadlines before relying on current claims.\n\n'+text
    return re.sub(r'\n{3,}','\n\n',text).strip()+'\n'

def main():
    dist=ROOT/'site/dist';pages={};count=0
    for file in sorted(dist.rglob('index.html')):
        route='/'+str(file.parent.relative_to(dist)).replace('\\','/').strip('.')
        route=route.rstrip('/')+'/'
        if route.endswith('/thanks/'):continue
        text=export_markdown(file.read_text(),SITE+route)
        pages[route]=text
        (file.parent/'index.md').write_text(text)
        count+=1
    (ROOT/'site/src/data/markdown.generated.json').write_text(json.dumps(pages,ensure_ascii=False,separators=(',',':'))+'\n')
    # Preserve old incoming links when a category has a single listing.
    redirects = (ROOT/'site/public/_redirects').read_text()
    for provider in json.loads((ROOT/'providers.json').read_text()):
        path = '/p/'+provider['id']+'/alternatives/'
        if path not in pages:
            for suffix in ('', 'index.md'):
                redirects += f"{path}{suffix} /c/{provider['category']}/{suffix} 302\n"
    (dist/'_redirects').write_text(redirects)
    # Skip worker invocations for genuine static assets; keep unknown paths eligible for Markdown 404s.
    exclusions=['/_astro/*','/images/*','/badges/*','/data/*','/favicon.svg','/icon-512.png','/fixture','/fixture.html','/robots.txt','/sitemap.xml','/llms.txt','/agents.md','/server.json','/.well-known/mcp-registry-auth','/.well-known/mcptry-verify.txt']
    exclusions.extend(['/llms-full.txt', '/get-started.md', '/skill.md', '/skills/agent-infra-index/SKILL.md',
                       '/.well-known/ai-catalog.json', '/.well-known/mcp/server-card.json', '/.well-known/integrations.json'])
    (dist/'_routes.json').write_text(json.dumps({'version':1,'include':['/*'],'exclude':exclusions},indent=2)+'\n')
    static_headers = (ROOT/'site/public/_headers').read_text()
    (dist/'_headers').write_text(static_headers + '\n' + '/*/index.md\n  Content-Type: text/markdown; charset=utf-8\n  X-Content-Type-Options: nosniff\n\n/index.md\n  Content-Type: text/markdown; charset=utf-8\n  X-Content-Type-Options: nosniff\n\n/agents.md\n  Content-Type: text/markdown; charset=utf-8\n  X-Content-Type-Options: nosniff\n')
    print(json.dumps({'markdown_pages':count,'bundle_bytes':(ROOT/'site/src/data/markdown.generated.json').stat().st_size}))
if __name__=='__main__':main()
