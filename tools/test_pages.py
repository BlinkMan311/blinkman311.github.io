"""Static reader regression tests using an isolated copy of the real catalogue."""
import json
import tempfile
from html.parser import HTMLParser
from pathlib import Path
import unittest
import shutil
import xml.etree.ElementTree as ET

import mobile
import pages

class Document(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.canonical = ''
        self.tags = {}
        self.assets = []
        self.inline = False
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'link' and a.get('rel') == 'canonical':
            self.canonical = a['href']
        if tag == 'meta' and 'property' in a:
            self.tags[a['property']] = a.get('content')
        if tag == 'script':
            if 'src' not in a:
                self.inline = True
            else:
                self.assets.append(a['src'])
        if tag == 'link' and a.get('rel') == 'stylesheet':
            self.assets.append(a['href'])

class Pages(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        for directory in ['public','shares']:
            shutil.copytree(mobile.ROOT/directory,self.root/directory)
        self.site = self.root/'www'

    def save(self, **data):
        doc = dict(type='work',title='Test <demo> & words',blocks=[
            {'kind':'p','runs':[{'t':'The original remains.'}]},
            {'kind':'file','title':'Mesh','url':'https://cdn.example.org/demo.stl'}],
            translation='最初的文字。\n\n第二段。', summary='First & second')
        mobile.manage(self.root,'保存创作',json.dumps({**doc,**data}))
        return mobile.cards(self.root)[0]

    def test_catalogue(self):
        old = mobile.catalog(self.root)
        mobile.build(self.root)
        self.assertEqual(old,mobile.catalog(self.root))
        items = ET.parse(self.site/'rss.xml').findall('channel/item')
        links = {i.findtext('link') for i in items}
        urls = ET.parse(self.site/'sitemap.xml').findall('{*}url/{*}loc')
        self.assertEqual(len(links),min(len(old),100))
        self.assertEqual(len(urls),len(old)+1)
        self.assertNotIn('/send/',str(links))
        for x in old:
            path = pages.path(x)
            html = (self.site/path.strip('/')/'index.html').read_text(encoding='utf8')
            doc = Document(html)
            self.assertEqual(doc.canonical,pages.SITE+path)
            self.assertEqual(doc.canonical,doc.tags['og:url'])
            self.assertIn(x['title'],doc.tags['og:title'])
            self.assertIn(doc.canonical,[u.text for u in urls])
            self.assertFalse(doc.inline)
            for src in doc.assets:
                self.assertTrue(src.startswith('/'))
                self.assertTrue((self.site/src.split('?')[0][1:]).is_file(),src)
            self.assertIn('base-uri \'none\'',html)

    def test_translated_update(self):
        x = self.save()
        self.assertEqual(x['translation'],'最初的文字。\n\n第二段。')
        self.assertIn('The original remains.',x['body'])
        edited = self.save(id=x['id'],edition=x['edition'],translation='译文已修改。')
        self.assertEqual(edited['translation'],'译文已修改。')
        mobile.build(self.root)
        html = (self.site/'p'/x['id']/'index.html').read_text(encoding='utf8')
        for text in ['The original remains.','译文已修改。','demo.stl','Test &lt;demo&gt; &amp; words']:
            self.assertIn(text,html)
        self.assertNotIn('最初的文字',html)
        self.assertNotIn('og:image',html)
        self.assertEqual(ET.parse(self.site/'rss.xml').findtext('channel/item/title'),x['title'])
        self.assertNotIn('translation',self.save(id=x['id'],edition=edited['edition'],translation=''))

    def test_encoding(self):
        marker = '</title><script>not-a-script</script>'
        x = self.save(title=marker,translation=marker,summary='A\x07 & B')
        mobile.build(self.root)
        html = (self.site/'p'/x['id']/'index.html').read_text(encoding='utf8')
        self.assertNotIn(marker,html)
        self.assertFalse(Document(html).inline)
        ET.parse(self.site/'rss.xml')
        for bad in ['../outside', '.','x/y','a'*65]:
            with self.assertRaises(ValueError):
                pages.path({'id':bad})
        for bad in [12,{},'x'*45001]:
            with self.assertRaises(ValueError):
                self.save(translation=bad)
if __name__=='__main__':
    unittest.main()

