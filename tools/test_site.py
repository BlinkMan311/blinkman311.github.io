"""Offline checks. Use python -B tools/test_site.py. No publications or HTTP."""
from pathlib import Path
import json, tempfile, unittest, shutil, base64, gzip
from unittest.mock import patch
import mobile, extract

ARTICLE='''<html><head><title>示例文章</title><meta property="og:image" content="https://not-a-cover.example.org/logo.png"></head><body>
<nav>navigation</nav><article><h1>示例文章</h1><p>A <b>bold</b> <a href="../demo">reference</a></p>
<img data-src="//cdn.example.org/photo.jpg"><blockquote>Second</blockquote><p><video><source src="/film.mp4"></video></p>
<iframe src="https://other.example.org/untrusted"></iframe><script>ignored</script><p>Final paragraph</p></article></body></html>'''
LINK='https://example.org/article/1'
PIC='https://cdn.example.org/photo.jpg'
CUSTOM='https://cdn.example.org/custom.jpg'

class Website(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        shutil.copytree(mobile.ROOT/'public',self.root/'public')
        (self.root/'shares').mkdir()
    def save(self,**options):
        args={'type':'work','title':'Sample','blocks':[extract.para('Text')],**options}
        mobile.manage(self.root,'保存创作',json.dumps(args))
        return mobile.cards(self.root)[0]
    def test_cover_and_stale_edit(self):
        with patch.object(extract,'fetch',side_effect=AssertionError):
            x=self.save()
            self.assertEqual(x['cover'],'')
            items=[dict(kind='video',url='https://cdn.example.org/demo.mp4'),dict(kind='image',url=PIC)]
            original=x
            x=self.save(id=x['id'],edition=x['edition'],blocks=items)
            self.assertEqual(x['cover'],PIC)
            with self.assertRaises(ValueError):self.save(id=x['id'],edition=original['edition'],coverOnly=True,cover=CUSTOM)
            changed=self.save(id=x['id'],edition=x['edition'],coverOnly=True,cover=CUSTOM)
            self.assertEqual(changed['cover'],CUSTOM)
            for key in ('id','date','blocks','title','body'):
                self.assertEqual(changed[key],x[key])
            restored=self.save(id=x['id'],edition=changed['edition'],coverOnly=True,coverMode='auto')
            self.assertEqual(restored['cover'],PIC)
            self.assertFalse(list((self.root/'shares').glob('*.webp')))
    def test_structure(self):
        data=extract.parse(ARTICLE,LINK)
        self.assertEqual([b['kind'] for b in data['blocks']],['p','image','quote','video','p'])
        self.assertEqual(data['images'],[PIC])
        self.assertEqual(data['blocks'][0]['runs'][-1]['href'],'https://example.org/demo')
        self.assertIn('Final paragraph',data['body'])
        self.assertNotIn('navigation',data['body'])
        self.assertNotIn('untrusted',str(data))
    def test_public_wechat(self):
        root='<div id="js_content" style="visibility:hidden;opacity:0"><p>Prefix</p><img data-src="'+PIC+'"><p>End</p></div>'
        self.assertEqual(extract.parse(root,'https://mp.weixin.qq.com/s/example')['body'],'Prefix\n\nEnd')
    def test_wechat_video_preview(self):
        article='https://mp.weixin.qq.com/s/testWxArticle'
        player='https://mp.weixin.qq.com/mp/readtemplate?t=pages/video_player_tmpl&action=mpvideo&auto=0&vid=wxv_123456789'
        poster='https://mmbiz.qpic.cn/sz_mmbiz_jpg/demo/0?wx_fmt=jpeg'
        html='<div id="js_content"><p>Intro</p><iframe data-src="'+player+'" data-cover="'+poster.replace('https://','http%3A%2F%2F')+'"></iframe><p>End</p></div>'
        with patch.object(extract,'fetch',side_effect=AssertionError):
            data=extract.parse(html,article)
            video=data['blocks'][1]
            self.assertEqual((video['kind'],video['article'],video['poster']),('video',article,poster))
            saved=self.save(blocks=data['blocks'])
            self.assertEqual(saved['blocks'][1],video)
            self.assertEqual(saved['cover'],'')
            self.assertEqual(extract.wechat_preview(player,LINK,poster),{})
            self.assertEqual(extract.wechat_preview(player,article,poster+'&token=private'),{'article':article})
            self.assertEqual(extract.wechat_preview(player,article,PIC),{'article':article})
            self.assertEqual(extract.wechat_preview(PIC,article,poster),{})
    def test_article_and_no_mirror(self):
        with patch.object(extract,'fetch',return_value=(LINK,ARTICLE.encode(),'text/html')) as get:
            mobile.update(self.root,'分享',LINK,full=True)
            x=mobile.cards(self.root)[0]
            self.assertEqual(get.call_count,1)
            self.assertIn('Final paragraph',x['body'])
            self.assertEqual(x['cover'],PIC)
            self.assertEqual(len(list((self.root/'shares').iterdir())),1)
            with self.assertRaises(ValueError):mobile.update(self.root,'分享',LINK,full=True)
            y=self.save(blocks=[dict(kind='import',url=LINK)])
            self.assertEqual(y['cover'],PIC)
            self.assertIn('Final paragraph',y['body'])
            mobile.build(self.root)
            self.assertNotIn('draft:',(self.root/'www/content.js').read_text(encoding='utf8'))
    def test_complete_original(self):
        p=self.root/'shares'/'m1234567890123456789.json'
        original=dict(id=p.stem,type='share',date='2026-12-01',link=LINK,title='Original',summary='Note',body='My note',cover='dusk.png')
        p.write_text(json.dumps(original),encoding='utf8')
        with patch.object(extract,'fetch',return_value=(LINK,ARTICLE.encode(),'text/html')):
            x=self.save(id=p.stem,edition='',completeShare=True)
        self.assertEqual(x['id'],p.stem)
        self.assertIn('My note',x['body'])
        self.assertIn('Final paragraph',x['body'])
        self.assertEqual(x['cover'],PIC)
        self.assertEqual(x['date'],original['date'])
    def test_social_cover_survives_edit_and_reset(self):
        html=ARTICLE.replace('https://not-a-cover.example.org/logo.png','//cdn.example.org/preview.jpg')
        source='https://cdn.example.org/preview.jpg'
        with patch.object(extract,'fetch',return_value=(LINK,html.encode(),'text/html')) as get:
            mobile.update(self.root,'分享',LINK,note='My note')
            x=mobile.cards(self.root)[0]
            self.assertEqual(x['cover'],source)
            self.assertEqual(x['sourceCovers'],[source])
            self.assertNotIn(source,str(x['blocks']))
            y=self.save(id=x['id'],edition=x['edition'],type='share',link=LINK,blocks=x['blocks'],coverMode='auto')
            self.assertEqual(y['cover'],source)
            y=self.save(id=y['id'],edition=y['edition'],coverOnly=True,cover=CUSTOM)
            self.assertEqual((y['cover'],y['sourceCovers']),(CUSTOM,[source]))
            y=self.save(id=y['id'],edition=y['edition'],coverOnly=True,coverMode='auto')
            self.assertEqual(y['cover'],source)
            y=self.save(id=y['id'],edition=y['edition'],type='share',link=LINK+'new',blocks=x['blocks'])
            self.assertEqual(y['cover'],PIC)
            self.assertNotIn('sourceCovers',y)
            self.assertEqual(get.call_count,1)
            self.assertFalse(list((self.root/'shares').glob('*.webp')))
    def test_old_cover_kept_through_completion_and_rebuild(self):
        ident='m1234567890123456789'
        name=ident+'-0.webp'
        (self.root/'shares'/name).write_bytes(b'old preview')
        old=dict(id=ident,type='share',link=LINK,title='Old post',summary='My note',cover=name,date='2026-12-20')
        (self.root/'shares'/(ident+'.json')).write_text(json.dumps(old),encoding='utf8')
        with patch.object(extract,'fetch',return_value=(LINK,ARTICLE.encode(),'text/html')):
            x=self.save(id=ident,completeShare=True)
        self.assertEqual(x['cover'],name)
        x=self.save(id=ident,edition=x['edition'],coverOnly=True,cover=CUSTOM)
        mobile.build(self.root)
        self.assertEqual((self.root/'www'/name).read_bytes(),b'old preview')
        x=self.save(id=ident,edition=x['edition'],coverOnly=True,coverMode='auto')
        self.assertEqual((x['cover'],x['summary'],x['link']),(name,'My note',LINK))
    def test_social_metadata_and_fallbacks(self):
        html='''<meta property="og:image" content="http://localhost/unsafe">
        <meta name="twitter:image:src" content="http://cdn.example.org/t.jpg">
        <meta property="og:image:url" content="https://cdn.example.org/img?token=private">
        <script type="application/ld+json">{"@type":"VideoObject","thumbnailUrl":[{"url":"/a.webp"}]}</script>
        <article><video src="/v.mp4" poster="/p.jpg"></video></article>'''
        data=extract.parse(html,LINK)
        self.assertEqual(data['covers'],['https://cdn.example.org/t.jpg','https://example.org/a.webp','https://example.org/p.jpg'])
        self.assertEqual(data['images'],[])
        self.assertEqual(extract.video_cover('https://youtu.be/12345678901'),'https://i.ytimg.com/vi/12345678901/hqdefault.jpg')
    def test_bili_embed_with_public_thumbnail(self):
        link='https://www.bilibili.com/video/BV1234567890/'
        meta='<title>Video</title><meta property="og:image" content="//i0.hdslb.com/path.jpg">'
        with patch.object(extract,'fetch',return_value=(link,meta.encode(),'text/html')) as get:
            mobile.update(self.root,'分享',link)
            x=mobile.cards(self.root)[0]
            self.assertEqual((x['cover'],x['blocks'][0]['kind']),('https://i0.hdslb.com/path.jpg','video'))
            self.assertEqual(get.call_count,1)
        with patch.object(extract,'fetch',return_value=(link,b'{"code":0,"data":{"pic":"http://i0.hdslb.com/alternative.jpg"}}','application/json')):
            self.assertEqual(extract.video_cover(link),'https://i0.hdslb.com/alternative.jpg')
    def test_x_widget_only_uses_media(self):
        url='https://x.com/demo/status/1234567890'
        poster='https://pbs.twimg.com/amplify_video_thumb/123/img/poster.jpg'
        html='<img src="https://pbs.twimg.com/profile_images/icon.jpg"><video poster="'+poster+'"></video><img src="https://example.org/a.jpg">'
        oembed=json.dumps({'author_name':'A','html':'<p>Demo <a href="https://t.co/share">pic.twitter.com/demo</a></p>'})
        with patch.object(extract,'fetch',return_value=(url,oembed.encode(),'application/json')),patch.object(extract.shutil,'which',return_value='chrome'),patch.object(extract.subprocess,'run') as browser:
            browser.return_value.stdout=html.encode()
            data=extract.collect(url)
            self.assertEqual(data['covers'],[poster])
            self.assertEqual(data['blocks'][-1]['kind'],'video')
            self.assertEqual(browser.call_count,1)
            self.assertTrue(browser.call_args.args[0][-1].endswith('&id=1234567890'))
            self.assertNotIn('GITHUB_TOKEN',browser.call_args.kwargs['env'])
            browser.side_effect=OSError()
            self.assertEqual(extract.collect(url)['covers'],[])
    def test_wechat_video_before_banner(self):
        article='https://mp.weixin.qq.com/s/demo'
        player='https://mp.weixin.qq.com/mp/readtemplate?t=pages/video_player_tmpl&action=mpvideo&vid=wxv_123456789'
        poster='https://mmbiz.qpic.cn/sz_mmbiz_jpg/test/0?wx_fmt=jpeg'
        html='<div id="js_content"><p>News</p><img src="'+PIC+'"><iframe data-src="'+player+'" data-cover="'+poster+'"></iframe></div>'
        with patch.object(extract,'fetch',return_value=(article,html.encode(),'text/html')):
            mobile.update(self.root,'分享',article)
            self.assertEqual(mobile.cards(self.root)[0]['cover'],poster)
    def test_video_and_direct(self):
        with patch.object(extract,'fetch',side_effect=AssertionError):
            mobile.update(self.root,'分享','https://example.org/film.mp4',full=True)
            x=mobile.cards(self.root)[0]
            self.assertEqual(x['cover'],'')
            self.assertEqual(x['blocks'][0]['kind'],'video')
            mobile.update(self.root,'分享',PIC,entry=json.dumps({'cover':CUSTOM}))
            self.assertEqual(mobile.cards(self.root)[0]['cover'],CUSTOM)
    def test_unavailable(self):
        with patch.object(extract,'fetch',return_value=(LINK,b'<title>page</title><meta name="description" content="teaser">','text/html')):
            with self.assertRaises(ValueError):mobile.update(self.root,'分享',LINK,full=True)
            self.assertFalse(mobile.cards(self.root))
    def test_non_public(self):
        for u in ('javascript:alert(1)','http://127.0.0.1/a','http://intranet.local/','https://example.org/?access_token=x','https://abc@example.org'):
            with self.assertRaises(ValueError):mobile.resource(u)
        self.assertFalse(extract.provider('https://video.bilibili.com.example.org/video/BV1F5Nc6nEgY'))
        self.assertTrue(extract.provider('https://www.bilibili.com/video/BV1F5Nc6nEgY/'))
    def test_no_truncated_copy(self):
        body=''.join(f'<p>Paragraph number {i} and its words</p>' for i in range(960))
        x=extract.parse('<article>'+body+'</article>',LINK)
        self.assertTrue(extract.readable(x))
        self.assertEqual(len(x['blocks']),960)
        self.assertIn('959 and its words',x['body'])

    def test_preview_edit_publish_once(self):
        data=dict(reviewedShare=True,type='share',link=LINK,sourceCovers=[CUSTOM],
                    title='Edited title',author='Byline',tag='Link',
                    blocks=[extract.para('Review','quote'),extract.para('Edited body'),dict(kind='image',url=PIC)],
                    coverMode='custom',cover=PIC)
        with patch.object(extract,'collect',side_effect=AssertionError):
            saved=self.save(**data)
            self.assertEqual((saved['title'],saved['author'],saved['platform'],saved['tag']),('Edited title','Byline','网页','Link'))
            self.assertEqual(saved['body'],'Review\n\nEdited body')
            self.assertEqual((saved['link'],saved['sourceCovers'],saved['cover']),(LINK,[CUSTOM],PIC))
            with self.assertRaises(ValueError):self.save(**data)
            self.assertEqual(mobile.duplicate(self.root,LINK,LINK)['id'],saved['id'])
            recovered=self.save(id=saved['id'],edition=saved['edition'],coverOnly=True,coverMode='auto')
            self.assertEqual(recovered['cover'],CUSTOM)
        self.assertEqual(len(list((self.root/'shares').iterdir())),1)

    def test_preview_untrusted_sources(self):
        with patch.object(extract,'collect',side_effect=AssertionError):
            for extra in [dict(reviewedShare=False),dict(link=''),dict(sourceCovers=['javascript:bad']),
                          dict(source='https://x.com/example/status/123456'),dict(blocks=[dict(kind='import',url=LINK)])]:
                with self.assertRaises(ValueError):
                    self.save(**dict({'type':'share','link':LINK,'reviewedShare':True},**extra))
        self.assertEqual(mobile.cards(self.root),[])

    def test_reviewed_short_link(self):
        short='https://b23.tv/LINK'
        link='https://www.bilibili.com/video/BV1234567890/'
        saved=self.save(type='share',reviewedShare=True,link=link,source=short,author='Original')
        self.assertEqual(saved['platform'],'哔哩哔哩')
        self.assertEqual(mobile.duplicate(self.root,short,short)['id'],saved['id'])
        mobile.build(self.root)
        self.assertNotIn(short,(self.root/'www'/'content.js').read_text(encoding='utf8'))

    @patch.object(extract,'x_media',return_value=[])
    def test_share_aliases_keep_original_and_distinct_parts(self,_lookup):
        x='https://x.com/first/status/12345678901'
        alias='https://twitter.com/other/status/12345678901?s=20'
        original=self.save(type='share',reviewedShare=True,link=x,author='First')
        self.assertEqual(mobile.duplicate(self.root,alias,alias)['id'],original['id'])
        with self.assertRaises(ValueError):self.save(type='share',reviewedShare=True,link=alias)
        self.assertEqual(mobile.cards(self.root)[0]['link'],x)
        base='https://www.bilibili.com/video/BV1234567890/'
        saved=self.save(type='share',reviewedShare=True,link=base,author='Second',title='Video',blocks=[dict(kind='video',url=base)])
        page='https://m.bilibili.com/video/BV1234567890?p=1&from=share'
        self.assertEqual(mobile.duplicate(self.root,page,page)['id'],saved['id'])
        second=base+'?p=2'
        self.assertIsNone(mobile.duplicate(self.root,second,second))
        self.assertNotEqual(mobile.share_identity('https://x.com.example.org/first/status/12345678901'),mobile.share_identity(x))

    def test_x_video_before_photo_and_public_id_only(self):
        link='https://x.com/owner/status/12345678901'
        photo='https://pbs.twimg.com/media/demo.jpg'
        poster='https://pbs.twimg.com/amplify_video_thumb/98765/img/demo.jpg'
        media={'all':[{'url':photo},{'thumbnail_url':poster,'url':'https://video.twimg.com/m.mp4'}],
               'videos':[{'thumbnail_url':poster}],'photos':[{'url':photo}]}
        response=json.dumps({'code':200,'tweet':{'id':'12345678901','media':media}}).encode()
        blocks=[extract.para('My note','quote'),extract.para('Approved text'),dict(kind='video',url=link)]
        with patch.object(extract,'collect',side_effect=AssertionError),patch.object(extract,'_x_read',return_value=response) as get,patch.object(extract,'x_small_cover',return_value=b'small poster') as image:
            item=self.save(type='share',reviewedShare=True,link=link+'?s=20',blocks=blocks,sourceCovers=[photo],translation='译文')
            self.assertEqual(get.call_args.args[0],'https://api.fxtwitter.com/status/12345678901')
            image.assert_called_once_with(poster)
            cover=item['cover']
            self.assertRegex(cover,r'^m\d+-x[0-9a-f]{12}\.webp$')
            self.assertEqual(item['sourceCovers'],[cover,poster,photo])
            self.assertEqual((item['body'],item['translation']),('My note\n\nApproved text','译文'))
            self.assertEqual(item['blocks'][-1]['url'],link)
            manual=self.save(id=item['id'],edition=item['edition'],coverOnly=True,cover=CUSTOM)
            self.assertEqual(manual['cover'],CUSTOM)
            again=self.save(id=item['id'],edition=manual['edition'],coverOnly=True,coverMode='auto')
            self.assertEqual(again['cover'],cover)
            mobile.build(self.root)
            self.assertEqual((self.root/'www'/cover).read_bytes(),b'small poster')
            page=(self.root/'www'/'p'/item['id']/'index.html').read_text(encoding='utf8')
            self.assertIn('https://blinkman311.github.io/'+cover,page)
            self.assertEqual(get.call_count,1)
            self.assertEqual(image.call_count,1)
            mobile.manage(self.root,'撤下内容',json.dumps({'id':item['id'],'edition':again['edition']}))
            self.assertFalse((self.root/'shares'/cover).exists())
    def test_x_failures_preserve_custom_and_remote(self):
        link='https://twitter.com/demo/status/1234567890'
        poster='https://pbs.twimg.com/ext_tw_video_thumb/123/img/demo.jpg'
        doc=dict(type='share',reviewedShare=True,link=link,sourceCovers=[poster],
                 blocks=[extract.para('Body'),dict(kind='video',url=link)])
        with patch.object(extract,'x_media',side_effect=AssertionError),patch.object(extract,'_x_read',side_effect=OSError()) as get:
            first=self.save(**doc,cover=CUSTOM,coverMode='custom')
            get.assert_not_called()
            self.assertEqual(first['cover'],CUSTOM)
            again=self.save(id=first['id'],edition=first['edition'],coverOnly=True,coverMode='auto')
            self.assertEqual(again['cover'],poster)
            self.assertEqual(get.call_args.args[0],'https://pbs.twimg.com/ext_tw_video_thumb/123/img/demo?format=webp&name=small')
            self.assertFalse(list((self.root/'shares').glob('*.webp')))
    def test_x_unavailable_uses_body_without_refetch(self):
        link='https://x.com/user/status/1234567890'
        with patch.object(extract,'_x_read',side_effect=OSError()),patch.object(extract,'x_covers',return_value=[]),patch.object(extract,'collect',side_effect=AssertionError):
            item=self.save(type='share',reviewedShare=True,link=link,blocks=[dict(kind='video',url=link),dict(kind='image',url=PIC)])
            self.assertEqual(item['cover'],PIC)
    def test_x_retry_only_public_reads(self):
        url='https://api.fxtwitter.com/status/1234567890'
        with patch.object(extract,'validate'),patch.object(extract.time,'sleep'),patch.object(extract.requests,'get') as get:
            r=get.return_value.__enter__.return_value
            r.headers={'Content-Type':'application/json'}
            r.iter_content.return_value=[b'{}']
            r.status_code=200
            get.side_effect=[extract.requests.Timeout(),get.return_value]
            self.assertEqual(extract._x_read(url,'application/json',32),b'{}')
            self.assertEqual(get.call_count,2)
            self.assertFalse(get.call_args.kwargs['allow_redirects'])
            get.side_effect=None
            for status,count in [(503,2),(429,1),(403,1),(404,1),(302,1)]:
                get.reset_mock()
                r.status_code=status
                self.assertEqual(extract._x_read(url,'application/json',32),b'')
                self.assertEqual(get.call_count,count)
            get.reset_mock()
            r.headers['Retry-After']='120'
            r.status_code=503
            self.assertEqual(extract._x_read(url,'application/json',32),b'')
            self.assertEqual(get.call_count,1)
    def test_x_thumbnail_validation(self):
        for bad in ('https://pbs.twimg.com/profile_images/123/icon.jpg','https://example.org/media/a.jpg',
                    'https://pbs.twimg.com.example.org/media/photo.jpg','https://pbs.twimg.com/media/m.mp4',
                    'https://pbs.twimg.com/media/a.jpg?token=x','http://pbs.twimg.com/media/a.png',
                    'https://pbs.twimg.com/media/%2e%2e/private','https://pbs.twimg.com/media/foo/../../image'):
            with patch.object(extract,'_x_read',side_effect=AssertionError):
                self.assertFalse(extract.x_small_cover(bad))
        for raw in (b'<html>blocked</html>',b'RIFF'+b'0'*55,b'{"code":200,"tweet":{"id":"12345","media":{"videos":[{"thumbnail_url":"https://pbs.twimg.com/media/not-this.jpg"}]}}}'):
            with patch.object(extract,'_x_read',return_value=raw):
                self.assertEqual(extract.x_media('1234567890'),[])
                self.assertFalse(extract.x_small_cover('https://pbs.twimg.com/media/a.png'))

    def test_reviewed_long_document(self):
        def pack(raw):return 'gz1:'+base64.b64encode(gzip.compress(raw)).decode()
        entry=dict(reviewedShare=True,type='share',title='Long article',link=LINK,
                   blocks=[extract.para(f'段落 {i} '+'可编辑的长文'*8) for i in range(720)])
        payload=pack(json.dumps(entry,ensure_ascii=False).encode())
        mobile.manage(self.root,'保存创作',payload)
        saved=mobile.cards(self.root)[0]
        self.assertEqual(len(saved['blocks']),720)
        self.assertIn('段落 719',saved['body'])
        for p in (pack(b'a'*1_000_001),'gz1:invalid','gz1:YWJj'):
            with self.assertRaises(ValueError):mobile.unpack(p)

if __name__=='__main__':unittest.main()
