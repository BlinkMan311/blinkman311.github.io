"""Read public articles and media references. Only X's small cover rendition is cached."""
import ipaddress, json, os, re, shutil, socket, subprocess, tempfile, time
from urllib.parse import urlsplit, urljoin, urlencode, parse_qsl, unquote
import requests
from bs4 import BeautifulSoup, Comment, NavigableString

UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
PRIVATE_PARAMS={'password','session','sessionid','access_token','token','apikey','api_key','auth','signature','pass_ticket','secret','authorization','x-amz-credential','x-amz-signature','x-goog-signature','id_token','refresh_token','ticket'}
GATE=re.compile(r'^(just a moment|access denied|安全验证|验证中心|error\b|哔哩哔哩出错|登录|请登录|sign in|log in|captcha|验证后继续|环境异常|security verification|请先登录|人机验证|enable javascript|访问异常|微信公众平台安全验证|☹)',re.I)

def public_link(raw,base=''):
    """Syntactic checks only for links that are never requested by the builder."""
    if not isinstance(raw,str) or not raw.strip() or len(raw)>4096:return ''
    try:
        s=urljoin(base,raw.strip()) if base else raw.strip()
        u=urlsplit(s)
        if (u.scheme not in ('http','https') or not u.hostname or u.username is not None or u.password is not None
            or u.port not in (None,80,443) or re.search(r'[\x00-\x20<>"\\]',s) or len(s)>4096):return ''
        name=u.hostname.lower().rstrip('.')
        if name.endswith(('.localhost','.local','.lan','.internal','.home','.arpa')) or '%' in name:return ''
        try:
            addr=ipaddress.ip_address(name)
        except ValueError:
            if '.' not in name or not re.search(r'[a-zA-Z\u0080-\uffff]',name.split('.')[-1]):return ''
        else:
            if not addr.is_global or addr.is_multicast:return ''
        if any(k.lower() in PRIVATE_PARAMS for k,v in parse_qsl(u.query,keep_blank_values=True)):return ''
        return s
    except (TypeError,ValueError,UnicodeError):return ''

def validate(url):
    if not public_link(url):raise ValueError('只能使用不含登录凭证的公开网址。')
    u=urlsplit(url)
    addresses=socket.getaddrinfo(u.hostname,u.port or (443 if u.scheme=='https' else 80),type=socket.SOCK_STREAM)
    if not addresses:raise ValueError('无法解析该网址。')
    for record in addresses:
        ip=ipaddress.ip_address(record[4][0])
        if not ip.is_global or ip.is_multicast:raise ValueError('请使用公网地址。')
    return u

def media_kind(url):
    if not public_link(url):return ''
    u=urlsplit(url)
    if re.search(r'\.(?:png|jpe?g|webp|gif|avif|bmp)$',u.path,re.I) or re.search(r'(?:^|&)format=(?:jpe?g|png|webp|gif)(?:&|$)',u.query,re.I):return 'image'
    if re.search(r'\.(?:mp4|webm|mov|m4v|ogv)$',u.path,re.I):return 'video'
    if re.search(r'\.(?:mp3|wav|ogg|aac|flac|m4a|opus)$',u.path,re.I):return 'audio'
    return ''

def provider(url):
    if not public_link(url):return ''
    u=urlsplit(url)
    h=u.hostname.lower()
    on=lambda d:h==d or h.endswith('.'+d)
    q=dict(parse_qsl(u.query))
    if h=='mp.weixin.qq.com' and u.path=='/mp/readtemplate' and q.get('t')=='pages/video_player_tmpl' and q.get('action')=='mpvideo' and re.fullmatch(r'[\w-]{8,100}',q.get('vid','')):return '微信视频'
    if h=='v.qq.com' and u.path=='/txp/iframe/player.html' and re.fullmatch(r'[\w-]{8,40}',q.get('vid','')):return '腾讯视频'
    if on('bilibili.com') and (re.search(r'/video/(?:BV\w{10}|av\d+)(?:/|$)',u.path,re.I) or re.fullmatch(r'BV\w{10}',q.get('bvid',''))):return '哔哩哔哩'
    if on('youtube.com') or on('youtube-nocookie.com') or h=='youtu.be':
        vid=u.path.lstrip('/').split('/')[0] if h=='youtu.be' else q.get('v') or re.sub(r'^/(?:embed|shorts|live)/','',u.path)
        if re.fullmatch(r'[\w-]{11}',vid or ''):return 'YouTube'
    if on('vimeo.com') and re.fullmatch(r'/(?:video/)?\d+/?',u.path):return 'Vimeo'
    if (on('x.com') or on('twitter.com')) and re.search(r'/status(?:es)?/\d{5,25}(?:/|$)',u.path):return 'X'
    return ''

def fetch(url,limit=6_000_000):
    for _ in range(5):
        validate(url)
        if media_kind(url):return url,b'',media_kind(url)+'/direct'
        with requests.get(url,headers={'User-Agent':UA,'Accept-Language':'zh-CN,zh;q=0.9,en;q=0.6'},timeout=(6,12),stream=True,allow_redirects=False) as r:
            if r.is_redirect:
                url=urljoin(url,r.headers['location'])
                continue
            r.raise_for_status()
            ct=r.headers.get('Content-Type','').lower()
            if ct.startswith(('image/','video/','audio/')):return r.url,b'',ct
            if not any(t in ct for t in ('html','json','text/plain')):raise ValueError('链接没有可导入的正文。')
            buf=bytearray()
            for c in r.iter_content(65536):
                buf.extend(c)
                if len(buf)>limit:raise ValueError('网页过大，请将正文粘贴到创作台。')
            return r.url,bytes(buf),ct
    raise ValueError('网页重定向次数过多。')

def clean_link(url):
    u=urlsplit(url)
    host=(u.hostname or '').lower()
    drop={'fbclid','gclid','igsh','share_id','share_token','xsec_source','xsec_token','share_source','share_medium','vd_source','spm_id_from'}
    if host.split('.')[-2:] in (['x','com'],['twitter','com']):drop.update(('s','ro','t'))
    if host.split('.')[-2:] in (['youtube','com'],['youtu','be']):drop.add('si')
    pairs=[(k,v) for k,v in parse_qsl(u.query,keep_blank_values=True) if k.lower() not in drop and not k.lower().startswith('utm_')]
    return u._replace(query=urlencode(pairs),fragment='').geturl()

def wechat_preview(media, article, poster):
    """Keep the provider's public poster and article when its player needs WeChat."""
    if provider(media)!='微信视频' or not public_link(article):return {}
    page=urlsplit(article)
    if page.hostname!='mp.weixin.qq.com' or not re.fullmatch(r'/s(?:/[\w-]+)?/?',page.path):return {}
    result={'article':clean_link(page._replace(scheme='https',netloc=page.hostname).geturl())}
    if isinstance(poster,str) and len(poster)<=4096:
        ref=unquote(poster) if re.match(r'^https?%3a',poster,re.I) else poster
        ref=public_link(ref,'https://mp.weixin.qq.com/')
        cover=urlsplit(ref)
        if cover.hostname=='mmbiz.qpic.cn' and cover.path.startswith('/'):
            result['poster']=clean_link(cover._replace(scheme='https',netloc=cover.hostname).geturl())
    return result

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

def cover_url(value,base):
    """Reference the original preview. Never fetch or mirror an image here."""
    ref=public_link(value,base)
    if not ref:return ''
    u=urlsplit(ref)
    if re.search(r"(?:^|[/_.-])(?:avatars?|emoji|profile_images|icons?|favicon|logo|spacer|pixel|tracking|qrcode)(?:[/_.-]|$)",unquote(u.path),re.I):return ''
    if media_kind(ref) in ('video','audio') or provider(ref) or "'" in ref:return ''
    if u.scheme=='http' and u.port:return ''
    return u._replace(scheme='https',fragment='').geturl()

def page_covers(soup,info,url):
    """Keep social previews separate from article images and inline players."""
    choices=[]
    def add(value):
        if len(choices)>=4:return
        ref=cover_url(value,url)
        if ref and ref not in choices:choices.append(ref)
    keys=('og:image:secure_url','og:image','og:image:url','twitter:image','twitter:image:src','thumbnailurl','image')
    tags={k:[] for k in keys}
    for m in soup.select('meta[content],link[href][itemprop]'):
        key=(m.get('property') or m.get('name') or m.get('itemprop') or '').lower().strip()
        if key in tags:tags[key].append(m.get('content') or m.get('href'))
    for values in tags.values():
        for value in values:add(value)
    for key in ('thumbnailUrl','image','thumbnail'):
        values=info.get(key)
        for value in (values if isinstance(values,list) else [values])[:4]:
            add(field(value,'url') or field(value,'contentUrl'))
    for node in soup.select('link[rel~="image_src"][href],video[poster]')[:8]:
        add(node.get('poster') or node.get('href'))
    return choices

def x_image(value):
    """Recognize only media paths. Never request arbitrary URLs from a preview."""
    if not public_link(value):return ''
    u=urlsplit(value)
    if u.scheme!='https' or u.netloc!='pbs.twimg.com' or u.fragment:return ''
    if any(k not in ('name','format') for k,v in parse_qsl(u.query,keep_blank_values=True)):return ''
    path=re.sub(r'\.(?:jpe?g|png|webp)(?::\w+)?$','',u.path,flags=re.I)
    if not re.fullmatch(r'/(?:amplify_video_thumb|ext_tw_video_thumb|tweet_video_thumb|media|card_img)/(?:[\w-]+/){0,5}[\w-]+',path,re.ASCII):return ''
    return path

def x_poster(value):
    return x_image(value).startswith(('/amplify_video_thumb/','/ext_tw_video_thumb/','/tweet_video_thumb/'))

def _x_read(url,mime,limit):
    """Bound time and size, forbid redirects and send no session or author credentials."""
    for attempt in range(2):
        if attempt:time.sleep(0.3)
        try:
            result=_x_request(url,mime,limit)
            if result is not None:return result
        except (requests.Timeout,requests.ConnectionError,requests.exceptions.ChunkedEncodingError,socket.gaierror):
            continue
    return b''

def _x_request(url,mime,limit):
    """Only transient errors return None. An access denial or a rate limit is final."""
    validate(url)
    with requests.get(url,headers={'Accept':mime,'User-Agent':UA},timeout=(3,5),
                      stream=True,allow_redirects=False) as r:
        if r.status_code in (408,500,502,503,504) and 'Retry-After' not in r.headers:return None
        if r.status_code!=200 or r.headers.get('Content-Type','').split(';')[0].strip().lower()!=mime:
            return b''
        if int(r.headers.get('Content-Length') or 0)>limit:return b''
        result=bytearray()
        for chunk in r.iter_content(32768):
            if len(result)+len(chunk)>limit:return b''
            result.extend(chunk)
        return bytes(result)

def x_media(number):
    """Supplement oEmbed with public media metadata only, matched by exact post ID."""
    if not re.fullmatch(r'[0-9]{5,25}',number):return []
    try:
        data=json.loads(_x_read('https://api.fxtwitter.com/status/'+number,'application/json',600000))
        post=data.get('tweet') or {}
        if data.get('code')!=200 or post.get('id')!=number:return []
        media=post.get('media') or {}
        videos=[];photos=[]
        for group in ('videos','all','photos'):
            for entry in (media.get(group) or [])[:16]:
                if not isinstance(entry,dict):continue
                thumb=entry.get('thumbnail_url')
                if x_image(thumb):videos.append(thumb)
                photo=entry.get('url')
                if x_image(photo):photos.append(photo)
        return list(dict.fromkeys(videos+photos))[:4]
    except (ValueError,TypeError,AttributeError,RecursionError,requests.RequestException,OSError):
        return []

def x_small_cover(source):
    """Fetch the CDN's own small, static WebP, never a video or original photo."""
    path=x_image(source)
    if not path:return b''
    try:
        image=_x_read('https://pbs.twimg.com'+path+'?format=webp&name=small','image/webp',350000)
    except (ValueError,requests.RequestException,OSError):
        return b''
    # Only a simple, single-frame WebP chunk. Reject metadata, animation and tiny icons.
    if len(image)<32 or image[:4]!=b'RIFF' or image[8:12]!=b'WEBP':return b''
    num=lambda start,n:int.from_bytes(image[start:start+n],'little')
    size=num(16,4)
    if num(4,4)+8!=len(image) or size+20+size%2!=len(image):return b''
    if image[12:16]==b'VP8 ' and image[23:26]==b'\x9d\x01\x2a':
        w,h=num(26,2)&16383,num(28,2)&16383
    elif image[12:16]==b'VP8L' and image[20]==47:
        bits=num(21,4)
        w,h=1+(bits&16383),1+((bits>>14)&16383)
    else:return b''
    if 160<=w<=1024 and 120<=h<=1024 and max(w,h)<=4*min(w,h):return image
    return b''

def x_covers(number):
    """Read the public X widget in a disposable, signed-out browser, if present."""
    if not re.fullmatch(r'[0-9]{5,25}',number):return []
    chrome=shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chrome')
    if not chrome:return []
    widget='https://platform.twitter.com/embed/Tweet.html?dnt=true&lang=zh-cn&id='+number
    try:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
            # No account, runner secrets or checkout paths in the browser environment.
            env={k:os.environ[k] for k in ('PATH','SystemRoot','WINDIR','LANG') if k in os.environ}
            env.update(HOME=profile,USERPROFILE=profile,TMPDIR=profile,TMP=profile,TEMP=profile)
            proc=subprocess.run([chrome,'--headless','--no-first-run','--no-default-browser-check',
                '--disable-extensions','--disable-background-networking','--incognito','--user-data-dir='+profile,
                '--blink-settings=imagesEnabled=false','--window-size=640,900','--virtual-time-budget=10000',
                '--timeout=17000','--dump-dom',widget],env=env,cwd=profile,timeout=24,check=True,
                stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
            soup=BeautifulSoup(proc.stdout[:2_000_000],'html.parser')
            images=[]
            for media in soup.select('video[poster],img[src]'):
                src=cover_url(media.get('poster') or media.get('src'),widget)
                if x_image(src) and src not in images:
                    images.append(src)
            return sorted(images,key=lambda ref:not x_poster(ref))[:4]
    except (OSError,subprocess.SubprocessError):
        return []

def video_cover(url):
    """Provider fallback if the public video page omitted its social image."""
    name=provider(url)
    u=urlsplit(url)
    query=dict(parse_qsl(u.query))
    if name=='YouTube':
        video=u.path.split('/')[1] if u.hostname=='youtu.be' else query.get('v') or u.path.rstrip('/').split('/')[-1]
        if re.fullmatch(r'[A-Za-z0-9_-]{11}',video):return 'https://i.ytimg.com/vi/'+video+'/hqdefault.jpg'
    if name=='哔哩哔哩':
        m=re.search(r'/video/(BV\w{10}|av\d+)(?:/|$)',u.path,re.I)
        video=m[1] if m else query.get('bvid','')
        if not re.fullmatch(r'BV[A-Za-z0-9_]{10}|av[0-9]+',video,re.I):return ''
        key='aid='+video[2:] if video.lower().startswith('av') else 'bvid='+video
        try:
            _,raw,_=fetch('https://api.bilibili.com/x/web-interface/view?'+key,800000)
            data=json.loads(raw)
            if isinstance(data,dict) and data.get('code')==0 and isinstance(data.get('data'),dict):
                ref=cover_url(data['data'].get('pic'),url)
                if re.match(r'^https://[\w.-]+\.hdslb\.com/',ref):return ref
        except (ValueError,requests.RequestException,OSError):
            pass
    return ''


def para(text,kind='p',href=''):
    return {'kind':kind,'runs':[{'t':text,**({'href':href} if href else {})}]}

def plain(blocks):
    return '\n\n'.join(''.join(r['t'] for r in b.get('runs',[])) for b in blocks if b.get('runs')).strip()

def read_blocks(root,url):
    """Walk the article in reading order. Rebuild only supported text, links and media."""
    blocks=[]
    row=[]
    seen=set()
    # Public WeChat articles start hidden until their page scripts finish loading.
    wechat=urlsplit(url).hostname=='mp.weixin.qq.com' and root.get('id')=='js_content'
    def flush(kind='p',align=''):
        if row:
            row[0]['t']=row[0]['t'].lstrip()
            row[-1]['t']=row[-1]['t'].rstrip()
            runs=[r for r in row if r['t']]
            if runs:blocks.append(dict(kind=kind,runs=runs,align=align))
            row.clear()

    def walk(n,kind='p',align='',style='',href='',level=0):
        if level>110 or len(blocks)>1400:raise ValueError('这篇内容过长，请分篇粘贴。')
        if isinstance(n,Comment):return
        if isinstance(n,NavigableString):
            value=str(n) if kind=='code' else re.sub(r'\s+',' ',str(n))
            if not value.strip() and not row:return
            props={}
            if style:props['f']=style
            if href:props['href']=href
            if row and {k:v for k,v in row[-1].items() if k!='t'}==props:row[-1]['t']+=value
            else:row.append({'t':value,**props})
            return
        tag=n.name
        if tag in ('head','script','template','noscript','style','nav','form','footer','button','aside','svg','canvas','object','textarea','input','embed','meta','link','base'):return
        css=n.get('style','').lower().replace(' ','')
        if n.has_attr('hidden') or n.get('aria-hidden')=='true' or 'display:none' in css or (not wechat and 'visibility:hidden' in css):return
        if re.search(r'(?:^|[-_ ])(?:ad|advertisement|comments?|share-tools|related-posts|recommended|subscription|post-nav|cookie|author-info|post-footer|toc)(?:[-_ ]|$)',' '.join(n.get('class',[])),re.I):return
        if tag=='br':flush(kind,align);return
        if tag=='hr':flush(kind,align);blocks.append({'kind':'hr'});return
        if tag in ('img','video','audio','iframe'):
            src=next((n.get(attr) for attr in ('data-src','data-original','data-actualsrc','data-lazy-src','data-url','src') if n.get(attr) and not n.get(attr).startswith('data:')),None)
            if not src and n.find('source'):src=n.find('source').get('src')
            if not src and n.get('srcset'):src=n['srcset'].split(',')[-1].strip().split(' ')[0]
            link=public_link(src,url)
            if not link or link in seen:return
            if tag=='iframe' and not provider(link):return
            if tag=='img' and (re.search(r'/avatar|/emoji|profile_images|/icon/|pixel\.gif|spacer\.gif',link,re.I) or str(n.get('width')) in ('0','1') or str(n.get('height')) in ('0','1')):return
            if tag=='video' and not media_kind(link) and not provider(link) and urlsplit(link).path.endswith(('.m3u8','.mpd')):return
            flush(kind,align)
            seen.add(link)
            caption=(n.get('alt') or n.get('title') or '').strip()[:200]
            if caption.lower() in ('图片','image','视频','video') or (n.parent and n.parent.find('figcaption',recursive=False)):caption=''
            block=dict(kind={'img':'image','iframe':'video'}.get(tag,tag),url=link,title=caption)
            if wechat and tag=='iframe':
                block.update(wechat_preview(link,url,n.get('data-cover','')))
            blocks.append(block)
            return
        isblock=tag in ('p','section','article','div','main','pre','li','ul','ol','tr','td','figure','figcaption','blockquote','h1','h2','h3','h4','h5','h6')
        if isblock:flush(kind,align)
        if tag=='a':href=public_link(n.get('href'),url)
        if tag in ('h1','h2'):kind='h2'
        if tag in ('h3','h4','h5','h6'):kind='h3'
        if tag in ('pre','blockquote','li','figcaption'):kind={'pre':'code','blockquote':'quote','li':'li','figcaption':'caption'}[tag]
        if tag in ('b','strong') or re.search('font-weight:(?:bold|[6-9]00)',css):style+='b'
        if tag in ('i','em') or 'font-style:italic' in css:style+='i'
        if tag=='mark':style+='h'
        if tag=='u':style+='u'
        style=''.join(dict.fromkeys(style))
        for option in ('center','right'):
            if 'text-align:'+option in css or n.get('align')==option:align=option
        for child in n.children:walk(child,kind,align,style,href,level+1)
        if isblock:flush(kind,align)
    walk(root)
    flush()
    return blocks

def parse(html,url,pasted=False):
    soup=BeautifulSoup(html,'html.parser')
    info=structured(soup)
    def meta(*keys):
        for k in keys:
            m=soup.find('meta',attrs={'property':k}) or soup.find('meta',attrs={'name':k})
            if m and m.get('content'):return m['content'].strip()
        return ''
    def txt(n):return n.get_text(' ',strip=True) if n else ''
    title=meta('og:title','twitter:title') or field(info.get('headline')) or field(info.get('name')) or txt(soup.find('h1')) or txt(soup.title)
    author=txt(soup.select_one('#js_name,.up-name,.AuthorInfo-name,[rel="author"],.post-author')) or meta('author','article:author') or field(info.get('author')) or meta('og:site_name')
    desc=meta('og:description','twitter:description','description') or field(info.get('description'))
    root=soup if pasted else (soup.select_one('#js_content,.RichText.ztext,.article-content,#content_views,.markdown-body,.bili-rich-text,[itemprop="articleBody"],.post-content,.entry-content,.rich_media_content,.article-body,.post-body,.note-content,.note-text,.Post-RichText,.article-detail,.tweet-text') or soup.select_one('article') or soup.select_one('main,[role="main"]'))
    if root is None and soup.body and soup.body.find(['p','video','audio','img']):root=soup.body
    if not pasted and soup.select_one('#js_pay_preview, #js_pay_content, .paywall, [data-paywall="true"]'):
        raise ValueError('内容需要授权，请粘贴有权分享的正文。')
    blocks=read_blocks(root,url) if root else []
    if blocks and blocks[0]['kind']=='h2' and plain(blocks[:1]).strip() in (title,txt(soup.find('h1'))):blocks.pop(0)
    body=plain(blocks)
    structured_body=field(info.get('articleBody')) or field(info.get('text'))
    if structured_body and len(structured_body)>len(body)*1.2:
        blocks=[para(p.strip()) for p in structured_body.splitlines() if p.strip()]+[b for b in blocks if 'url' in b]
    if not blocks or not plain(blocks):
        for src in [meta('og:video:secure_url','og:video:url','og:video','twitter:player'),field(info.get('contentUrl')),field(info.get('embedUrl'))]:
            ref=public_link(src,url)
            if ref and (provider(ref) or media_kind(ref) in ('video','audio')) and not any(b.get('url')==ref for b in blocks):
                blocks.append({'kind':media_kind(ref) or 'video','url':ref,'title':''})
                break
        if structured_body and not plain(blocks):blocks.insert(0,para(structured_body))
    if provider(url) in ('哔哩哔哩','YouTube','Vimeo','微信视频','腾讯视频'):
        title=title.split('_哔哩哔哩')[0]
        desc=re.split(r'[,，] 视频播放量',desc)[0]
        blocks=[dict(kind='video',url=clean_link(url),title='')]+([para(desc)] if desc else [])
    body=plain(blocks)
    return dict(title=title[:100],author=author[:100],body=body,summary=(desc or body)[:150],covers=page_covers(soup,info,url),
                images=[b['url'] for b in blocks if b['kind']=='image'],link=clean_link(url),blocks=blocks)

def inline(url,kind,title='',author='',blocks=None):
    full=clean_link(url)
    if not title and media_kind(url):
        title=unquote(urlsplit(url).path.rstrip('/').rsplit('/',1)[-1]) or ''
    if not title:title=provider(url) or {'image':'图片','video':'视频','audio':'音频'}.get(kind,'分享')
    block={'kind':kind,'url':full,'title':''}
    if blocks is None:blocks=[block]
    body=plain(blocks)
    return dict(title=title[:100],author=author[:100],body=body,summary=body[:150],images=[full] if kind=='image' else [],link=full,blocks=blocks)

def collect(url,html=''):
    if not public_link(url):raise ValueError('地址无效或包含隐私字段。')
    if html:return parse(html,url,True)
    kind=media_kind(url)
    if kind:return inline(url,kind)
    if provider(url)=='X':
        match=re.search(r'/([A-Za-z0-9_]+)/status(?:es)?/(\d+)',urlsplit(url).path)
        if not match:raise ValueError('请粘贴具体的 X 帖子网址。')
        name,num=match.groups()
        permalink='https://twitter.com/'+name+'/status/'+num
        try:
            _,data,_=fetch('https://publish.twitter.com/oembed?'+urlencode({'url':permalink,'omit_script':'true','hide_thread':'true'}),600000)
            post=json.loads(data)
            p=BeautifulSoup(post['html'],'html.parser').find('p')
            if not p:raise ValueError('该帖没有公开文本。')
            has_media=False
            for a in p.select('a'):
                if 'pic.twitter.com/' in a.get_text() or '/photo/' in a.get('href','') or '/video/' in a.get('href',''):
                    has_media=True
                    a.decompose()
            blocks=read_blocks(p,url)
            body=plain(blocks)
            if has_media or not body:blocks.append(dict(kind='video',url=clean_link(url),title=''))
            post_data=inline(url,'video',(body.splitlines() or [name])[0][:65],post.get('author_name') or name,blocks)
            thumbnail=cover_url(post.get('thumbnail_url'),url)
            post_data['covers']=[thumbnail] if x_image(thumbnail) else x_covers(num)
        except (KeyError,ValueError,requests.RequestException,OSError):
            post_data=inline(url,'video','@'+name+' 的帖子',name)
            post_data['covers']=x_covers(num)
        return post_data
    try:
        final,data,ct=fetch(url)
    except (ValueError,requests.RequestException,OSError):
        if provider(url):
            result=inline(url,'video',provider(url)+' 视频')
            result['covers']=[ref] if (ref:=video_cover(url)) else []
            return result
        raise
    if not public_link(final):raise ValueError('原网址不可公开使用。')
    if ct.startswith(('image/','video/','audio/')):return inline(final,ct.split('/')[0])
    if 'html' not in ct:raise ValueError('需要可公开读取的网页。')
    charset=re.search(r'charset=([\w-]+)',ct,re.I)
    try:decoded=data.decode(charset[1] if charset else 'utf-8','replace')
    except LookupError:decoded=data.decode('utf8','replace')
    result=parse(decoded,final)
    if provider(final) and (not result['title'] or GATE.search(result['title'])):
        result=inline(final,'video',provider(final)+' 视频')
    if provider(final) and not result.get('covers') and (ref:=video_cover(final)):result['covers']=[ref]
    if GATE.search(result['title']) or GATE.search(result['body'][:70]) and len(result['body'])<400:
        raise ValueError('来源要求登录或验证。请将有权分享的图文粘贴到文章编辑器。')
    return result

def readable(data):
    blocks=data.get('blocks',[])
    if not blocks:return False
    body=plain(blocks)
    if len(body)>140000 or len(blocks)>1400 or len(json.dumps(blocks,ensure_ascii=False))>650000:return False
    media=any(b['kind'] in ('image','video','audio') for b in blocks)
    if not media and not body:return False
    if re.search(r'(登录(后|即可)(查看|阅读)|付费(后|即可)(查看|阅读)|订阅后阅读|sign in to (read|continue)|subscribe to (read|continue))',body,re.I):return False
    return True
