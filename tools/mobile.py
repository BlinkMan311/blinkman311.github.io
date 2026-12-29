"""Build the public Pages artifact and maintain owner-submitted mobile cards."""
import json, os, re, shutil, sys, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from io import BytesIO
from PIL import Image, ImageOps
import extract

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

def store_image(src):
    _,buf,_=extract.fetch(src,9_000_000)
    with Image.open(BytesIO(buf)) as im:
        if im.width*im.height>24_000_000 or im.format not in ('PNG','JPEG','GIF','WEBP') or min(im.size)<70:
            raise ValueError('图片尺寸或格式不合适。')
        im=ImageOps.exif_transpose(im)
        im.thumbnail((1440,1800))
        result=BytesIO()
        im.convert('RGBA' if im.has_transparency_data else 'RGB').save(result,format='WEBP',quality=84,method=4)
        return result.getvalue()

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
    if image and re.fullmatch(r'[A-Za-z0-9_-]+\.(?:png|webp|jpe?g)',url):return url
    if not url.startswith(('https://','http://')) or re.search(r'[\s<>"\\]',url):raise ValueError('请检查公开资源网址。')
    address(url)
    return url

def manage(root,mode,payload):
    doc=json.loads(payload)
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
    staged={}
    if mode=='保存创作':
        kind=doc.get('type')
        if (old and kind!=old['type']) or (not old and kind not in ('post','work')):raise ValueError('类型错误。')
        title=field(doc.get('title'),100).strip()
        tag=field(doc.get('tag',''),12).strip() or {'post':'文章','work':'作品','share':'分享'}[kind]
        if not title:raise ValueError('标题不能为空。')
        data=doc.get('blocks')
        if not isinstance(data,list) or not 1<=len(data)<=600:raise ValueError('正文需要 1 至 600 个段落。')
        cache={}
        def picture(url):
            url=resource(url,True)
            if '://' not in url:return url
            if url not in cache:
                if len(cache)>=18:raise ValueError('图片最多 18 张，请分篇发布。')
                try:buf=store_image(url)
                except Exception:buf=None
                if buf:
                    name=f'{ident}-{stamp}-{len(cache)}.webp'
                    staged[name]=buf
                    cache[url]=name
                else:cache[url]=url
            return cache[url]
        blocks=[]
        words=[]
        for b in data:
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
                block['url']=picture(b['url']) if k=='image' else resource(b['url'])
                words.append(block['title'])
            elif k!='hr':raise ValueError('不支持的段落类型。')
            blocks.append(block)
        text='\n\n'.join(words).strip()
        now=datetime.now(timezone(timedelta(hours=8))).date().isoformat()
        cover=doc.get('cover','')
        if cover in ('desk','palette') and old and old.get('cover')==cover:pass
        elif cover:cover=picture(cover)
        else:cover=next((b['url'] for b in blocks if b['kind']=='image' and '://' not in b['url']),'coast.png' if kind=='post' else 'dusk.png')
        if '://' in cover:cover='coast.png'
        item=dict(old or {})
        item.update(id=ident,type=kind,edition=stamp,date=item.get('date',now),title=title,tag=tag,
                    summary=field(doc.get('summary',''),160).strip() or (text or title)[:120],
                    cover=cover,body=text or title,blocks=blocks)
        if doc.get('link'):item['link']=resource(doc['link'])
        else:item.pop('link',None)
        if not old and any(x['type']==kind and x['title']==title and x.get('body')==item['body'] for x in catalog(root)):
            raise ValueError('相同内容已经发布。')
    for name,buf in staged.items():(folder/name).write_bytes(buf)
    if mobile:
        if item is None:outfile.unlink()
        else:outfile.write_text(json.dumps(item,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    else:
        edits=overrides(root)
        edits[ident]=item
        (folder/'changes.json').write_text(json.dumps(edits,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    referenced=set()
    for x in catalog(root):
        referenced.update([x.get('cover'),*x.get('gallery',[]),*(b.get('url') for b in x.get('blocks',[]))])
    for path in folder.glob(ident+'-*.webp'):
        if path.name not in referenced:path.unlink()


def key(url):
    return extract.clean_link(url).rstrip('/')

def update(root,mode,raw='',note='',title='',tag='',full=False):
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
    try:
        extract.validate(url)
    except ValueError:raise ValueError('只能分享公开网址。') from None
    except OSError:pass
    try:
        data=extract.collect(url)
        if platform(url)!='网页' and platform(data['link'])!=platform(url):
            data={}
    except Exception:
        data={}
    link=data.get('link') or clean
    if any({key(clean),key(link)} & {key(x['link']),key(x.get('source',x['link']))} for x in catalog(root) if x.get('type')=='share' and x.get('link')):
        raise ValueError('这条链接已分享过。')
    name=platform(link)
    hint=re.search('【([^】]{2,100})】',raw)
    heading=title or data.get('title') or (hint[1] if hint else '') or (note.splitlines()[0][:55] if note else '')
    if not heading:raise ValueError('未读到公开标题，请填写标题或推荐语再试。')
    desc=(data.get('summary') or '').strip()
    copied=(data.get('body') or '').strip() if full else desc
    body='\n\n'.join(dict.fromkeys(s for s in (note,copied) if s)) or heading
    ident='m'+str(time.time_ns())
    stamp=datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    item=dict(id=ident,type='share',date=stamp,title=heading,link=link,platform=name,
              author=data.get('author') or urlsplit(link).hostname,tag=tag.strip() or '分享',
              summary=(note or desc or heading)[:150],body=body,cover='coast.png')
    if clean!=link:item['source']=clean
    images={}
    for src in data.get('images',[])[:9 if full else 2]:
        try:buf=store_image(src)
        except Exception:continue
        if buf in images.values():continue
        images[f'{ident}-{len(images)}.webp']=buf
        if not full:break
    if images:item['cover']=next(iter(images))
    if len(images)>1:item['gallery']=list(images)[1:]
    directory.mkdir(exist_ok=True)
    for filename,buf in images.items():(directory/filename).write_bytes(buf)
    (directory/(ident+'.json')).write_text(json.dumps(item,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print('新增一条分享。', '已保存配图。' if images else '使用站内封面。')

def build(root):
    site=root/'www'
    if site.exists():raise ValueError('输出目录 www 已存在，请使用干净的工作区。')
    shutil.copytree(root/'public',site)
    mobile=catalog(root)
    for x in mobile:
        x.pop('source',None)
        for img in [x['cover'],*x.get('gallery',[]),*(b['url'] for b in x.get('blocks',[]) if b['kind']=='image')]:
            if re.fullmatch(r'[A-Za-z0-9_-]+-[0-9]+\.webp',img) and (root/'shares'/img).is_file():shutil.copyfile(root/'shares'/img,site/img)
    (site/'content.js').write_text('window.BLOG = '+json.dumps(mobile,ensure_ascii=False,indent=2)+';\n',encoding='utf8')

if __name__=='__main__':
    try:
        inputs=json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf8'))['inputs']
        if inputs['mode'] in ('保存创作','撤下内容'):
            manage(ROOT,inputs['mode'],inputs.get('entry',''))
        else:update(ROOT,inputs['mode'],inputs.get('link') or '',inputs.get('note') or '',inputs.get('headline') or '',inputs.get('category') or '',str(inputs.get('full')).lower()=='true')
        build(ROOT)
    except ValueError as exc:sys.exit(str(exc))
