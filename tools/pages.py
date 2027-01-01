"""Build permanent post URLs and public feeds from the same catalogue as the reader."""
from datetime import datetime, timezone, timedelta
from email.utils import format_datetime
from html import escape
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from urllib.parse import urlparse

SITE = 'https://blinkman311.github.io'
DESC = 'Blinkman 的灵感收集簿，分享值得再看一眼的东西，也写文章，做些小作品。'
ZONE = timezone(timedelta(hours=8))
ATOM = 'http://www.w3.org/2005/Atom'
ET.register_namespace('atom', ATOM)

def clean(text):
    return re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]', '', str(text or ''))

def esc(text):
    return escape(clean(text))

def link(s):
    if not s:
        return ''
    if re.fullmatch(r'[\w-]+\.(?:png|webp|jpe?g|avif|gif)', s, re.I):
        return SITE + '/' + s
    try:
        u = urlparse(s)
        if u.scheme in ('http', 'https') and u.hostname and not u.username and not u.password:
            return clean(s)
    except ValueError:
        pass
    return ''

def cover(x):
    c = x.get('cover')
    if x.get('coverMode') != 'custom' and x['type'] != 'work' and c in ('coast.png', 'dusk.png', 'night.png'):
        c = ''
    return link(c) or next((link(b.get('url')) for b in x.get('blocks', []) if b['kind'] == 'image'), '')

def path(x):
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', x['id']):
        raise ValueError('帖子编号无效。')
    return '/p/' + x['id'] + '/'

def plain(x):
    """Static text is readable without JavaScript. No tracker or third-party video is loaded."""
    out = []
    for b in x.get('blocks', []):
        kind = b.get('kind')
        if kind == 'hr':
            out.append('<hr>')
        elif 'runs' in b:
            tag = {'h2':'h2','h3':'h3','quote':'blockquote','code':'pre'}.get(kind, 'p')
            words = []
            for r in b['runs']:
                u, t = link(r.get('href')), esc(r.get('t'))
                words.append(f'<a rel="noreferrer" href="{esc(u)}">{t}</a>' if u else t)
            out.append(f'<{tag}>' + ''.join(words) + f'</{tag}>')
        elif link(b.get('url')):
            href = esc(link(b['url']))
            title = esc(b.get('title') or {'image':'图片','audio':'音频','video':'视频','file':'附件'}.get(kind, '网页'))
            if kind == 'image':
                out.append(f'<figure><img src="{href}" alt="{title}" loading="lazy"></figure>')
            else:
                out.append(f'<p><a rel="noreferrer" href="{href}">{title} ↗</a></p>')
    if not out:
        out = ['<p>' + esc(t) + '</p>' for t in x.get('body', '').split('\n\n')]
    if x.get('translation'):
        out.append('<details><summary>简体中文译文</summary>' +
                   ''.join('<p>'+esc(t)+'</p>' for t in x['translation'].split('\n\n')) + '</details>')
    if link(x.get('link')):
        out.append(f'<p><a href="{esc(x["link"])}" rel="noreferrer">原始链接 ↗</a></p>')
    return ''.join(out)

def document(shell, items, item=None):
    canonical = SITE + (path(item) if item else '/')
    title = (item['title'] + ' · Blinkman') if item else 'Blinkman · 灵感收集簿'
    summary = ((item.get('summary') or item.get('body') or item['title'])[:160] if item else DESC)
    img = cover(item) if item else ''
    meta = {'og:type': 'article' if item else 'website', 'og:site_name': 'Blinkman',
            'og:locale': 'zh_CN', 'og:title':title, 'og:url':canonical, 'og:description':summary}
    if img:
        meta.update({'og:image':img, 'og:image:alt':item['title']})
    if item:
        meta['article:published_time'] = item['date'] + 'T00:00:00+08:00'
    head = [f'<title>{esc(title)}</title>', f'<meta name="description" content="{esc(summary)}">',
            f'<link rel="canonical" href="{canonical}">',
            '<link rel="alternate" type="application/rss+xml" title="Blinkman 订阅" href="/rss.xml">',
            '<meta name="twitter:card" content="summary' + ('_large_image' if img else '') + '">']
    head.extend(f'<meta property="{k}" content="{esc(v)}">' for k,v in meta.items())
    if item:
        by = item.get('author') if item['type']=='share' else 'Blinkman'
        text = (f'<a href="/">返回首页</a><article class="bm-article"><h1>{esc(item["title"])}</h1>'
                f'<p>{esc(by or "Blinkman")} · <time>{esc(item["date"])}</time></p>'
                + plain(item) + '</article>')
    else:
        text = '<section class="collection"><h1>全部动态</h1>' + ''.join(
            f'<article><h2><a href="{path(x)}">{esc(x["title"])}</a></h2>'
            f'<time>{esc(x["date"])}</time><p>{esc(x.get("summary"))}</p></article>' for x in items) + '</section>'
    html = re.sub(r'<title>.*?</title>\s*<meta name="description"[^>]*>', lambda _: '\n'.join(head), shell, count=1)
    return re.sub(r'(<main id="page"[^>]*>).*?(</main>)', lambda m:m[1]+text+m[2], html, count=1, flags=re.S)

def publish(site: Path, entries):
    shell = (site/'index.html').read_text(encoding='utf8')
    if '<main id="page"' not in shell:
        raise ValueError('找不到页面容器。')
    # Absolute local assets work on nested pages without weakening the CSP for base tags.
    shell = re.sub(r'((?:href|src)=")(?=[a-zA-Z0-9_-]+\.)', r'\1/', shell)
    items = sorted(entries, key=lambda x:x['date'], reverse=True)
    sitemap = ET.Element('urlset', xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
    ET.SubElement(ET.SubElement(sitemap, 'url'), 'loc').text = SITE+'/'
    rss = ET.Element('rss', version='2.0')
    channel = ET.SubElement(rss, 'channel')
    for tag,val in [('title','Blinkman · 灵感收集簿'), ('link',SITE+'/'), ('language','zh-cn'),('description',DESC)]:
        ET.SubElement(channel,tag).text = val
    ET.SubElement(channel, '{'+ATOM+'}link', href=SITE+'/rss.xml', rel='self', type='application/rss+xml')
    for i,x in enumerate(items):
        url = SITE+path(x)
        folder = site/'p'/x['id']
        folder.mkdir(parents=True)
        (folder/'index.html').write_text(document(shell,items,x),encoding='utf8')
        node = ET.SubElement(sitemap,'url')
        ET.SubElement(node,'loc').text = url
        when = datetime.fromisoformat(x['date']).replace(tzinfo=ZONE)
        revised = x.get('edition','')
        if re.fullmatch(r'\d{19}', str(revised)):
            when = max(when,datetime.fromtimestamp(int(revised)/1e9, ZONE))
        ET.SubElement(node,'lastmod').text = when.date().isoformat()
        if i < 100:
            row = ET.SubElement(channel,'item')
            published = datetime.fromisoformat(x['date']).replace(tzinfo=ZONE)
            for k,v in [('title',x['title']), ('link',url), ('guid',url), ('pubDate',format_datetime(published)),
                        ('category',x.get('tag','')), ('description',x.get('summary') or x.get('body','')[:300])]:
                ET.SubElement(row,k).text = clean(v)
    for name,root in [('rss',rss),('sitemap',sitemap)]:
        ET.indent(root)
        ET.ElementTree(root).write(site/(name+'.xml'), encoding='utf-8', xml_declaration=True)
    (site/'robots.txt').write_text('User-agent: *\nAllow: /\nDisallow: /send/\nDisallow: /review.html\nSitemap: '+SITE+'/sitemap.xml\n',encoding='utf8')
    (site/'index.html').write_text(document(shell,items),encoding='utf8')

