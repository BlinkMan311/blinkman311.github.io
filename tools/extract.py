"""Shared public page extraction. No browser session or owner credentials."""
import base64, ipaddress, json, re, socket
from urllib.parse import urlsplit, urljoin, urlencode, parse_qsl
from io import BytesIO
import requests
from bs4 import BeautifulSoup
from PIL import Image

UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
def validate(url):
    u=urlsplit(url)
    if u.scheme not in ('http','https') or not u.hostname or u.username is not None or u.password is not None or u.port not in (None,80,443) or '\\' in url or len(url)>4096:
        raise ValueError('仅支持公开网页的 http 或 https 地址。')
    if u.scheme=='https' and u.hostname=='publish.twitter.com' and u.path=='/oembed' and requests.utils.get_environ_proxies(url).get('https'):
        return u
    for addr in socket.getaddrinfo(u.hostname,u.port or 443,type=socket.SOCK_STREAM):
        if not ipaddress.ip_address(addr[4][0]).is_global:
            raise ValueError('请使用公网地址。')
    return u
def fetch(url,limit=4_000_000):
    for step in range(5):
        validate(url)
        with requests.get(url,headers={'User-Agent':UA,'Accept-Language':'zh-CN,zh;q=0.9,en;q=0.6'},timeout=(6,12),stream=True,allow_redirects=False) as r:
            if r.is_redirect:
                url=urljoin(url,r.headers['location'])
                continue
            r.raise_for_status()
            buf=bytearray()
            for c in r.iter_content(65536):
                buf.extend(c)
                if len(buf)>limit: raise ValueError('文件过大，请手动摘录或补图。')
            return r.url,bytes(buf),r.headers.get('Content-Type','')
    raise ValueError('网页重定向次数过多。')
def image(url):
    _,b,_=fetch(url,9_000_000)
    with Image.open(BytesIO(b)) as im:
        if im.width*im.height>24_000_000 or im.format not in ('PNG','JPEG','GIF','WEBP'):raise ValueError('需要常见格式的静态图片。')
        im.verify()
        return 'data:'+Image.MIME[im.format]+';base64,'+base64.b64encode(b).decode('ascii')
def clean_link(url):
    u=urlsplit(url)
    host=(u.hostname or '').lower()
    drop={'fbclid','gclid','igsh','share_id','share_token','xsec_source','xsec_token','share_source','share_medium','vd_source','spm_id_from'}
    if host.split('.')[-2:] in (['x','com'],['twitter','com']):drop.update(('s','ro','t'))
    if host.split('.')[-2:] in (['youtube','com'],['youtu','be']):drop.add('si')
    pairs=[(k,v) for k,v in parse_qsl(u.query,keep_blank_values=True) if k.lower() not in drop and not k.lower().startswith('utm_')]
    return u._replace(query=urlencode(pairs),fragment='').geturl()

def structured(soup):
    for script in soup.select('script[type="application/ld+json"]')[:12]:
        try: data=json.loads(script.string or '')
        except (ValueError,RecursionError): continue
        nodes=data if isinstance(data,list) else [data]
        if isinstance(data,dict) and isinstance(data.get('@graph'),list):nodes+=data['@graph']
        for node in nodes:
            if isinstance(node,dict) and re.search('Article|Posting|VideoObject|DiscussionForum|NewsArticle',str(node.get('@type',''))):
                return node
    return {}

def field(v,attr='name'):
    if isinstance(v,list):v=v[0] if v else ''
    if isinstance(v,dict):v=v.get(attr,'')
    return v.strip() if isinstance(v,str) else ''

def parse(html,url,pasted=False):
    soup=BeautifulSoup(html,'html.parser')
    info=structured(soup)
    for n in soup.select('script,style,textarea,iframe,form,noscript,nav,footer,button,aside'): n.decompose()
    def meta(*keys):
        for k in keys:
            m=soup.find('meta',attrs={'property':k}) or soup.find('meta',attrs={'name':k})
            if m and m.get('content'):return m['content'].strip()
        return ''
    def txt(n):return n.get_text(' ',strip=True) if n else ''
    def full(s):
        if not s.strip():return ''
        s=urljoin(url,s.strip())
        return s if s.startswith(('https://','http://')) else ''
    root=soup if pasted else (soup.select_one('#js_content,.RichText.ztext,.article-content,#content_views,.markdown-body,.bili-rich-text,[itemprop="articleBody"]') or soup.select_one('article,main,[role="main"]') or soup)
    title=meta('og:title','twitter:title') or field(info.get('headline')) or field(info.get('name')) or txt(soup.find('h1')) or txt(soup.title)
    author=txt(soup.select_one('#js_name,.up-name,.AuthorInfo-name,[rel="author"]')) or meta('author') or field(info.get('author')) or meta('og:site_name')
    desc=meta('og:description','twitter:description','description') or field(info.get('description'))
    result=[]
    def push(s):
        if s and s not in result and len(result)<9:result.append(s)
    for m in soup.select('meta[property="og:image"],meta[name="twitter:image"],meta[property="twitter:image"],meta[property="og:image:secure_url"],meta[itemprop="thumbnailUrl"]'):
        push(full(m.get('content','')))
    push(full(field(info.get('image'),'url') or field(info.get('thumbnailUrl'),'url')))
    if pasted or root is not soup:
        for n in root.select('img,video[poster]'):
            s=n.get('poster') or n.get('data-original') or n.get('data-actualsrc') or n.get('data-src') or n.get('src') or ''
            if not s or s.startswith('data:') or re.search(r'avatar|emoji|profile_images|/icon',s,re.I): continue
            push(full(s))
    for n in root.select('a[href]'):
        href=full(n['href'])
        label=txt(n)
        if href and label:n.replace_with(label if label==href else '['+label.replace(']','')+']('+href+')')
    for br in root.select('br'):br.replace_with('\n')
    if pasted: body=root.get_text(' ',strip=False).strip()
    elif root is not soup and root.select('p'):body='\n\n'.join(txt(p) for p in root.select('p') if txt(p))
    else:body=field(info.get('articleBody')) or desc
    if re.search(r'(^|\.)bilibili\.com$',urlsplit(url).hostname or '') and not pasted and urlsplit(url).path.startswith('/video/'):
        title=title.split('_哔哩哔哩')[0]
        desc=re.split(r'[,，] 视频播放量',desc)[0]
        body=desc
    return dict(title=title[:100],author=author[:100],body=body[:40000],summary=(desc or body)[:150],images=result,link=clean_link(url))
def collect(url,html=''):
    host=(urlsplit(url).hostname or '').lower()
    if html:return parse(html,url,True)
    if host in ('twitter.com','x.com','www.twitter.com','mobile.twitter.com','www.x.com','mobile.x.com'):
        match=re.search(r'/([A-Za-z0-9_]+)/status/(\d+)',urlsplit(url).path)
        if not match:raise ValueError('请粘贴具体的 X 帖子网址。')
        name,num=match.groups()
        permalink='https://twitter.com/'+name+'/status/'+num
        _,data,_=fetch('https://publish.twitter.com/oembed?'+urlencode({'url':permalink,'omit_script':'true','hide_thread':'true'}))
        post=json.loads(data)
        p=BeautifulSoup(post['html'],'html.parser').find('p')
        if not p:raise ValueError('该帖没有公开文本。')
        r=parse(str(p),url,True)
        plain=r['body'].split('[pic.twitter.com')[0].strip() or name
        r.update(author=post.get('author_name',name),title=plain.splitlines()[0][:60],summary=plain[:100])
        return r
    final,data,ct=fetch(url,12000000)
    if 'html' not in ct:raise ValueError('需要网页链接。图片可单独添加。')
    charset=re.search(r'charset=([\w-]+)',ct,re.I)
    r=parse(data.decode(charset[1] if charset else 'utf-8','replace'),final)
    if not r['title'] or r['title'].lower().startswith(('just a moment','access denied','安全验证','验证中心','error','哔哩哔哩出错','登录','请登录','sign in','log in','captcha','验证后继续','环境异常','security verification')):
        raise ValueError('这个网页没有可读预览，可粘贴你能看到的图文。')
    return r
