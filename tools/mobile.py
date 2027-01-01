"""Build the public Pages artifact and maintain owner-submitted mobile cards."""
import base64, io, gzip, json, os, re, shutil, sys, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
import hashlib
import extract
import pages

ROOT=Path(__file__).resolve().parent.parent
SOURCES=json.loads(Path(__file__).with_name('sources.js').read_text(encoding='utf8').split('=',1)[1].strip().rstrip(';'))

def platform(url):
    host=(urlsplit(url).hostname or '').lower()
    for name,domains in SOURCES.items():
        if any(host==d or host.endswith('.'+d) for d in domains):return name
    return '网页'

def address(text):
    m=re.search(r"""https?://[^\s<>"'）】\]，。！？、；》]+""",text,re.I)
    if not m:raise ValueError('请粘贴带有公开网址的分享文字。')
    url=m[0].rstrip('.,;!')
    while url.endswith(')') and url.count(')')>url.count('('):url=url[:-1]
    parts=urlsplit(url)
    if not parts.hostname or parts.username is not None or parts.password is not None or parts.port not in (None,80,443) or '\\' in url or len(url)>4096:
        raise ValueError('请检查公开网址。')
    if re.search(r'(?i)(?:^|&)(?:access_token|auth|session|password|signature|api_key)=',parts.query):
        raise ValueError('请勿提交带有登录信息的网址。')
    return url

def base(root):
    data=(root/'public'/'content.js').read_text(encoding='utf8')
    return json.loads(data.split('=',1)[1].strip().rstrip(';'))

def cards(root):
    return [json.loads(p.read_text(encoding='utf8')) for p in sorted((root/'shares').glob('m*.json'),reverse=True)]

# The original desktop list remains intact. Owner edits to it are kept in shares.
def overrides(root):
    p=root/'shares'/'changes.json'
    return json.loads(p.read_text(encoding='utf8')) if p.exists() else {}

def catalog(root):
    edits=overrides(root)
    return cards(root)+[edits.get(x['id'],x) for x in base(root) if edits.get(x['id'],x) is not None]

def field(value,limit):
    if not isinstance(value,str) or len(value)>limit:raise ValueError('请检查字段长度。')
    return value

def resource(value,image=False):
    url=field(value,4096).strip()
    if image and re.fullmatch(r'[A-Za-z0-9_-]+\.(?:png|webp|jpe?g|gif|avif)',url,re.I):return url
    if not extract.public_link(url):raise ValueError('请使用不含登录信息的公开资源网址。')
    return url

def remember_covers(item,page=None):
    """Preserve the original link preview even when the owner chooses a custom cover."""
    if item.get('type')!='share':return
    sources=list(item.get('sourceCovers',[]))
    legacy=item.get('cover')
    if not sources and not item.get('coverMode') and legacy and legacy not in ('coast.png','dusk.png','night.png'):
        sources.append(legacy)
    for src in (page or {}).get('covers',[]):
        if src and src not in sources:sources.append(resource(src,True))
    if sources:item['sourceCovers']=sources[:4]

def initial_cover(item):
    if item.get('type')=='share':
        if item.get('sourceCovers'):return item['sourceCovers'][0]
        for b in item.get('blocks',[]):
            if b.get('kind')=='video' and b.get('poster'):return b['poster']
    for b in item.get('blocks',[]):
        if b.get('kind')=='image' and b.get('url'):return b['url']
    return next(iter(item.get('media',[]) or item.get('gallery',[])),'')

def choose_cover(item,doc):
    raw=doc.get('cover','')
    custom=bool(raw) and doc.get('coverMode')!='auto'
    if custom:
        if raw in ('desk','palette') and raw==item.get('cover'):cover=raw
        else:cover=resource(raw,True)
    else:cover=initial_cover(item)
    item.update(cover=cover,coverMode='custom' if custom else 'auto')

def prepare_share_cover(root,item):
    """Finish an automatic cover once, on publish. Do not re-read the edited body."""
    if not item or item.get('type')!='share' or item.get('coverMode')=='custom':return
    link=item.get('link','')
    if extract.provider(link)!='X':return
    match=re.search(r'/status(?:es)?/([0-9]{5,25})(?:/|$)',urlsplit(link).path)
    if not match or not re.fullmatch(r'[A-Za-z0-9_-]+',item['id']):return
    folder=root/'shares'
    sources=list(item.get('sourceCovers',[]))
    # Keep previously published local artwork, even when restoring automatic mode.
    if sources and re.fullmatch(r'[\w-]+\.(?:webp|png|jpe?g|avif)',sources[0],re.ASCII):
        if any((d/sources[0]).is_file() for d in (folder,root/'public')):return
        sources.pop(0)
    # X oEmbed often supplies the complete text and player without a thumbnail.
    # The studio may have already looked up the poster. Retry by public ID only.
    media=[s for s in sources if extract.x_image(s)]
    has_player=any(b['kind']=='video' for b in item.get('blocks',[]))
    if not any(map(extract.x_poster,media)) and (not media or has_player):
        media=extract.x_media(match[1])+media
    if not media and has_player:
        media=extract.x_covers(match[1])
    media=sorted(dict.fromkeys(media),key=lambda s:not extract.x_poster(s))
    sources=[s for s in sources if urlsplit(s).hostname!='pbs.twimg.com' or extract.x_image(s)]
    choices=list(dict.fromkeys(media+sources))
    for remote in media[:2]:
        small=extract.x_small_cover(remote)
        if not small:continue
        digest=hashlib.sha256(small).hexdigest()[:12]
        name=f"{item['id']}-x{digest}.webp"
        (folder/name).write_bytes(small)
        choices.insert(0,name)
        break
    if choices:item['sourceCovers']=choices[:4]
    else:item.pop('sourceCovers',None)
    choose_cover(item,{'coverMode':'auto'})

def load_article(url):
    url=resource(url)
    try:
        page=extract.collect(url)
    except Exception:
        raise ValueError('未读到公开正文。请将有权分享的图文直接粘贴到文章编辑器。') from None
    if not extract.readable(page):raise ValueError('没有可导入的完整正文。请复制图文到文章编辑器。')
    return page

def expand(data):
    """Explicit imports only. Ordinary links inside a document stay links."""
    imported=0
    for b in data:
        kind=b['kind']
        if kind=='link':
            kind=extract.media_kind(b.get('url')) or ('video' if extract.provider(b.get('url')) else 'link')
            b=dict(b,kind=kind)
        if kind!='import':
            yield b
            continue
        imported+=1
        if imported>4:raise ValueError('一次最多整理四篇网页。')
        page=load_article(b.get('url'))
        title=field(b.get('title',''),200).strip() or page['title']
        if title:yield extract.para(title,'h2')
        yield from page['blocks']
        source=page.get('author') or urlsplit(page['link']).hostname
        yield extract.para('来源 · '+source,'caption',page['link'])

def unpack(payload):
    # Keep long, repetitive rich-text entries within workflow_dispatch's input limit.
    if payload.startswith('gz1:'):
        try:
            data=base64.b64decode(payload[4:],validate=True)
            with gzip.GzipFile(fileobj=io.BytesIO(data)) as f:payload=f.read(1_000_001)
            if len(payload)>1_000_000:raise ValueError()
            payload=payload.decode('utf8')
        except (ValueError,OSError,EOFError,UnicodeError):
            raise ValueError('请缩短正文后重新预览。') from None
    doc=json.loads(payload)
    if not isinstance(doc,dict):raise ValueError('创作数据无效。')
    return doc

def check_source(source,link):
    if platform(source)!='网页' and platform(link)!=platform(source):
        raise ValueError('来源跳到了其他平台，请核对最终公开链接。')

def share_identity(link):
    """Match aliases only for duplicate detection. Preserve the published URL."""
    u=urlsplit(link)
    provider=extract.provider(link)
    if provider=='X':
        match=re.search(r'/status(?:es)?/(\d{5,25})(?:/|$)',u.path)
        if match:return ('X',match[1])
    if provider=='哔哩哔哩':
        params=parse_qs(u.query)
        video=re.search(r'/video/(BV\w{10}|av\d+)(?:/|$)',u.path,re.I)
        bvid=video[1] if video else params.get('bvid',[''])[0]
        page=re.match(r'\s*\+?(\d{1,10})',params.get('p',[''])[0])
        if bvid:return ('bili',bvid,max(1,min(9999,int(page[1]) if page else 1)))
    return key(link)

def duplicate(root,source,link):
    urls={share_identity(source),share_identity(link)}
    return next((x for x in catalog(root) if x.get('type')=='share' and x.get('link')
                 and urls & {share_identity(x['link']),share_identity(x.get('source',x['link']))}),None)

def manage(root,mode,payload):
    doc=unpack(payload)
    ident=field(doc.get('id',''),64)
    if ident and not re.fullmatch(r'[A-Za-z0-9_-]+',ident):raise ValueError('编号无效。')
    old=next((x for x in catalog(root) if x['id']==ident),None)
    if ident and (not old or old.get('edition','')!=doc.get('edition','')):
        raise ValueError('内容已被更新或撤下，请刷新后再编辑。')
    stamp=str(time.time_ns())
    if not ident:
        if mode=='撤下内容':raise ValueError('请选择要撤下的内容。')
        ident='m'+stamp
    folder=root/'shares'
    folder.mkdir(exist_ok=True)
    mobile=bool(re.fullmatch(r'm\d+',ident))
    outfile=folder/(ident+'.json')
    item=None
    if mode not in ('保存创作','撤下内容'):raise ValueError('未知操作。')
    if mode=='保存创作' and doc.get('coverOnly') is True:
        if not old:raise ValueError('请先选择已发布的帖子。')
        item=dict(old,edition=stamp)
        remember_covers(item)
        if not old.get('blocks') and old['type']=='share' and not old.get('media'):
            item['media']=[u for u in [old.get('cover'),*old.get('gallery',[])] if u and u not in ('coast.png','dusk.png','night.png')]
        choose_cover(item,doc)
    elif mode=='保存创作' and doc.get('completeShare') is True:
        if not old or old.get('type')!='share' or not old.get('link') or old.get('blocks'):
            raise ValueError('仅可补全尚未整理正文的旧分享。')
        data=load_article(old['link'])
        if platform(old['link'])!='网页' and platform(old['link'])!=platform(data['link']):
            raise ValueError('原网页跳到了其他平台。')
        item=dict(old,edition=stamp)
        # Retain the original author's note and all previous text, without duplicate paragraphs.
        previous=[]
        if old.get('summary'):previous.append(old['summary'].strip())
        for p in old.get('body','').split('\n\n'):
            p=p.strip()
            if not p or p in previous or p in data['body'] or p.startswith('[原帖中的媒体链接]('):continue
            previous.append(p)
        item['blocks']=[extract.para(p,'quote') for p in previous]+data['blocks']
        item['body']=extract.plain(item['blocks']) or item['title']
        remember_covers(item,data)
        if item.get('coverMode')!='custom':choose_cover(item,{'coverMode':'auto'})
    elif mode=='保存创作':
        kind=doc.get('type')
        reviewed=not old and kind=='share' and doc.get('reviewedShare') is True
        if (old and kind!=old['type']) or (not old and kind not in ('post','work') and not reviewed):raise ValueError('类型错误。')
        if reviewed:
            link=resource(doc.get('link'))
            source=resource(doc.get('source') or link)
            check_source(source,link)
            if duplicate(root,source,link):raise ValueError('已分享过此链接，请修改原分享。')
            covers=doc.get('sourceCovers',[])
            if not isinstance(covers,list) or len(covers)>4:raise ValueError('预览封面无效。')
            covers=[resource(src) for src in covers]
        title=field(doc.get('title'),100).strip()
        tag=field(doc.get('tag',''),12).strip() or {'post':'文章','work':'作品','share':'分享'}[kind]
        if not title:raise ValueError('标题不能为空。')
        data=doc.get('blocks')
        if not isinstance(data,list) or not 1<=len(data)<=(1400 if kind=='share' else 600):raise ValueError('请检查正文段落数量。')
        if reviewed and (any(b.get('kind')=='import' for b in data)
                         or not any(b.get('kind')!='hr' for b in data)):
            raise ValueError('请先在创作台确认正文，不在发布时重新抓取。')
        blocks=[]
        words=[]
        for b in expand(data):
            if len(blocks)>=1400:raise ValueError('内容过长。')
            k=b['kind']
            block={'kind':k}
            if k in ('p','h2','h3','li','quote','caption','code'):
                block['align']=b.get('align') if b.get('align') in ('center','right') else ''
                runs=[]
                for r in b['runs']:
                    run={'t':field(r['t'],57000)}
                    if r.get('f'):run['f']=''.join(t for t in 'biuhc' if t in r['f'])
                    if r.get('href'):run['href']=resource(r['href'])
                    runs.append(run)
                block['runs']=runs
                words.append(''.join(r['t'] for r in runs))
            elif k in ('image','video','audio','file','link'):
                block['title']=field(b.get('title',''),200)
                block['url']=resource(b['url'],k=='image')
                if k=='video' and b.get('article'):
                    block.update(extract.wechat_preview(block['url'],b.get('article'),b.get('poster')))
                words.append(block['title'])
            elif k!='hr':raise ValueError('不支持的段落类型。')
            blocks.append(block)
        text='\n\n'.join(words).strip()
        now=datetime.now(timezone(timedelta(hours=8))).date().isoformat()
        item=dict(old or {})
        item.pop('gallery',None)
        item.pop('media',None)
        item.update(id=ident,type=kind,edition=stamp,date=item.get('date',now),title=title,tag=tag,
                    summary=field(doc.get('summary',''),160).strip() or (text or title)[:120],
                    body=text or title,blocks=blocks)
        if 'translation' in doc:
            translation=field(doc['translation'],45000).strip()
            if translation:item['translation']=translation
            else:item.pop('translation',None)
        if doc.get('link'):item['link']=resource(doc['link'])
        else:item.pop('link',None)
        if reviewed:
            item.update(platform=platform(link),author=field(doc.get('author',''),100).strip() or urlsplit(link).hostname)
            if source!=link:item['source']=source
            remember_covers(item,{'covers':covers})
        elif old and kind=='share' and key(old.get('link',''))!=key(item.get('link','')):
            item.pop('sourceCovers',None)
            item.pop('source',None)
        else:remember_covers(item)
        choose_cover(item,doc)
        if not old and any(x['type']==kind and x['title']==title and x.get('body')==item['body'] for x in catalog(root)):
            raise ValueError('相同内容已经发布。')
    prepare_share_cover(root,item)
    if mobile:
        if item is None:outfile.unlink()
        else:outfile.write_text(json.dumps(item,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    else:
        edits=overrides(root)
        edits[ident]=item
        (folder/'changes.json').write_text(json.dumps(edits,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    referenced=set()
    for x in catalog(root):
        referenced.update([x.get('cover'),*x.get('sourceCovers',[]),*x.get('media',[]),*x.get('gallery',[]),*(b.get('url') for b in x.get('blocks',[]))])
    for path in folder.glob(ident+'-*.webp'):
        if path.name not in referenced:path.unlink()


def key(url):
    return extract.clean_link(url).rstrip('/')

def update(root,mode,raw='',note='',title='',tag='',full=True,entry=''):
    if mode=='仅部署':return
    url=address(raw)
    clean=extract.clean_link(url)
    directory=root/'shares'
    items=cards(root)
    if mode=='撤下':
        match=next((x for x in items if x['type']=='share' and x.get('link') and key(clean) in [key(x['link']),key(x.get('source',x['link']))]),None)
        if not match:raise ValueError('没有匹配的手机分享。请用原来的分享链接或卡片的来源网址。')
        ident=match['id']
        if not re.fullmatch('m[0-9]+',ident):raise ValueError('编号异常。')
        (directory/(ident+'.json')).unlink()
        for picture in directory.glob(ident+'-*.webp'):picture.unlink()
        return
    if mode!='分享':raise ValueError('未知操作。')
    note=note.strip()
    title=title.strip()
    if len(note)>3000 or len(title)>100 or len(tag)>12:raise ValueError('推荐语最多 3000 字，标题最多 100 字，分类最多 12 字。')
    data=load_article(clean)
    link=resource(data.get('link') or clean)
    check_source(url,link)
    if duplicate(root,clean,link):
        raise ValueError('这条链接已分享过。')
    name=platform(link)
    hint=re.search('【([^】]{2,100})】',raw)
    heading=title or (hint[1] if hint else '') or data.get('title') or (data.get('body') or note).split('\n',1)[0][:65]
    if not heading:raise ValueError('未读到公开标题，请填写标题再试。')
    desc=(data.get('summary') or '').strip()
    blocks=data['blocks']
    if not full and not (extract.media_kind(link) or extract.provider(link)):
        raise ValueError('请在新版创作台确认分享正文，或将摘录直接粘贴到文章。')
    if note and note!=data.get('body'):blocks=[extract.para(note,'quote')]+blocks
    ident='m'+str(time.time_ns())
    stamp=datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    item=dict(id=ident,type='share',edition=ident[1:],date=stamp,title=heading,link=link,platform=name,
              author=data.get('author') or urlsplit(link).hostname,tag=tag.strip() or '分享',
              summary=(note or desc or heading)[:150],body=extract.plain(blocks) or heading,blocks=blocks)
    if clean!=link:item['source']=clean
    options=json.loads(entry) if entry else {}
    if not isinstance(options,dict):raise ValueError('封面设置无效。')
    remember_covers(item,data)
    choose_cover(item,options)
    directory.mkdir(exist_ok=True)
    prepare_share_cover(root,item)
    (directory/(ident+'.json')).write_text(json.dumps(item,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print('已发布整理后的内容，外部媒体仅引用源地址。')

def build(root):
    site=root/'www'
    if site.exists():raise ValueError('输出目录 www 已存在，请使用干净的工作区。')
    shutil.copytree(root/'public',site)
    mobile=catalog(root)
    for x in mobile:
        x.pop('source',None)
        for img in [x.get('cover',''),*x.get('sourceCovers',[]),*x.get('media',[]),*x.get('gallery',[]),*(b['url'] for b in x.get('blocks',[]) if b['kind']=='image')]:
            if re.fullmatch(r'[A-Za-z0-9_-]+-(?:[0-9]+|x[0-9a-f]{12})\.webp',img) and (root/'shares'/img).is_file():shutil.copyfile(root/'shares'/img,site/img)
    (site/'content.js').write_text('window.BLOG = '+json.dumps(mobile,ensure_ascii=False,indent=2)+';\n',encoding='utf8')

    version=hashlib.sha256((site/'content.js').read_bytes()).hexdigest()[:16]
    for path in [site/'index.html',site/'send'/'index.html']:
        html=path.read_text(encoding='utf8')
        html=re.sub(r'content\.js(?:\?v=[\w-]+)?(?=")',f'content.js?v={version}',html)
        path.write_text(html,encoding='utf8')
    pages.publish(site,mobile)

if __name__=='__main__':
    try:
        inputs=json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf8'))['inputs']
        if inputs['mode'] in ('保存创作','撤下内容'):
            manage(ROOT,inputs['mode'],inputs.get('entry',''))
        else:update(ROOT,inputs['mode'],inputs.get('link') or '',inputs.get('note') or '',inputs.get('headline') or '',inputs.get('category') or '',str(inputs.get('full',True)).lower()=='true',inputs.get('entry') or '')
        build(ROOT)
    except ValueError as exc:sys.exit(str(exc))
