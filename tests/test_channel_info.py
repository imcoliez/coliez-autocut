"""python -I tests/test_channel_info.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import channel_info as ci  # noqa: E402


def test_channel_url():
    assert ci.channel_url('imcoliez') == 'https://www.youtube.com/@imcoliez'
    assert ci.channel_url('@imcoliez') == 'https://www.youtube.com/@imcoliez'
    assert ci.channel_url('https://youtube.com/channel/UCx') == 'https://youtube.com/channel/UCx'


def test_pick_avatar():
    th = [{'id': 'banner', 'url': 'https://b', 'width': 2000, 'height': 300}, {'id': 'avatar_uncropped', 'url': 'https://a'}]
    assert ci.pick_avatar(th) == 'https://a'
    assert ci.pick_avatar([{'url': 'https://s', 'width': 88, 'height': 88}, {'url': 'https://l', 'width': 900, 'height': 900}]) == 'https://l'
    assert ci.pick_avatar([{'id': 'avatar_uncropped', 'url': 'http://a'}]) == ''
    assert ci.pick_avatar([]) == ''



def test_parse_rss_titles():
    xml = ('<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Kanal</title>'
           '<entry><title>GTA 5\'TE BANKA #3</title></entry><entry><title>PUBG #40</title></entry></feed>')
    assert ci.parse_rss(xml) == ["GTA 5'TE BANKA #3", 'PUBG #40']


def test_merge_titles_drops_shorts_and_duplicates():
    got = ci.merge_titles(['A #shorts', 'GTA 5 #3', 'B'], ['gta 5  #3', 'C'])
    assert got == ['GTA 5 #3', 'B', 'C']


def test_parse_search_channels_only():
    d = {'entries': [
        {'id': 'UC' + 'a' * 22, 'channel': 'Coliez', 'uploader_id': '@imcoliez', 'channel_follower_count': 1160,
         'thumbnails': [{'url': '//yt3.ggpht.com/x=s88'}, {'url': '//yt3.ggpht.com/x=s176'}]},
        {'id': 'PLxyz', 'title': 'liste'},
        {'id': 'UC' + 'b' * 22, 'title': 'Baska', 'thumbnails': []}]}
    got = ci.parse_search(d)
    assert [c['id'] for c in got] == ['UC' + 'a' * 22, 'UC' + 'b' * 22]
    assert got[0]['url'] == 'https://yt3.ggpht.com/x=s176' and got[0]['abone'] == 1160 and got[0]['kulp'] == '@imcoliez'
    assert got[1]['url'] == '' and got[1]['ad'] == 'Baska'
    assert ci.parse_search({}) == []


def test_safe_channel_and_validation():
    assert ci.safe_channel('https://youtube.com.evil.site/@x') == ''
    assert ci.safe_channel('http://www.youtube.com/@x') == ''
    assert ci.safe_channel('https://u:p@www.youtube.com/@x') == ''
    assert ci.safe_channel('https://www.youtube.com:8443/@x') == ''
    assert ci.safe_channel('https://WWW.YouTube.com/@x#f') == 'https://www.youtube.com/@x'
    assert ci.safe_channel('a b') == ''
    assert ci.https_only('http://x/a.jpg') == '' and ci.https_only('https://x/a.jpg') == 'https://x/a.jpg'
    assert ci.CID_RE.fullmatch('UC' + 'a' * 22) and not ci.CID_RE.fullmatch('UCa')
    d = {'entries': [{'id': 'UC' + 'b' * 22, 'thumbnails': [{'url': 'http://x/y.jpg'}]}, {'id': 'UC../../x'}]}
    got = ci.parse_search(d)
    assert len(got) == 1 and got[0]['url'] == ''


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('channel_info: %d test gecti' % n)
