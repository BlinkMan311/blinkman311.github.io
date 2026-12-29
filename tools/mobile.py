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

def key(url):
    return extract.clean_link(url).rstrip('/')

def update(root,mode,raw='',note='',title='',tag='',full=False):
    if mode=='仅部署':return
    url=address(raw)
    clean=extract.clean_link(url)
    directory=root/'shares'
    items=cards(root)
    if mode=='撤下':
        match=next((x for x in items if key(clean) in [key(x['link']),key(x.get('source',x['link']))]),None)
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
    if any({key(clean),key(link)} & {key(x['link']),key(x.get('source',x['link']))} for x in items+base(root) if x.get('type')=='share' and x.get('link')):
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
    mobile=cards(root)
    for x in mobile:
        x.pop('source',None)
        for img in [x['cover'],*x.get('gallery',[])]:
            if re.fullmatch(r'm[0-9]+-[0-9]+\.webp',img):shutil.copyfile(root/'shares'/img,site/img)
    (site/'content.js').write_text('window.BLOG = '+json.dumps(mobile+base(root),ensure_ascii=False,indent=2)+';\n',encoding='utf8')

if __name__=='__main__':
    try:
        inputs=json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf8'))['inputs']
        update(ROOT,inputs['mode'],inputs.get('link') or '',inputs.get('note') or '',inputs.get('headline') or '',inputs.get('category') or '',str(inputs.get('full')).lower()=='true')
        build(ROOT)
    except ValueError as exc:sys.exit(str(exc))
