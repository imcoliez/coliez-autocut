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


def test_rss_shorts_without_hashtag_are_left_out():
    xml = ('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Kisa</title><link href="https://www.youtube.com/shorts/a"/></entry>'
           '<entry><title>Uzun</title><link href="https://www.youtube.com/watch?v=b"/></entry></feed>')
    assert ci.parse_rss(xml) == ['Uzun']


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



def test_channel_url_quotes_handles_and_replaces_the_tab():
    q = 'https://www.youtube.com/@%C3%A7a%C4%9Fr%C4%B1'
    assert ci.channel_url('@çağrı') == q and ci.channel_url(q, 'videos') == q + '/videos'
    for link in ('https://www.youtube.com/@x?si=abc', 'https://www.youtube.com/@x/featured', 'https://www.youtube.com/@x/videos/', '@x' + 'yz'):
        got = ci.channel_url(link, 'about')
        assert got in ('https://www.youtube.com/@x/about', 'https://www.youtube.com/@xyz/about'), got
    assert ci.channel_url('https://www.youtube.com/watch?v=dQw4w9WgXcQ') == 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    assert ci.handle_of({'uploader_id': '@%C3%A7a'}) == '@ça' and ci.handle_of({'uploader_id': 'UCx'}) == ''


def test_messages_are_plain_turkish():
    raw = ('HTTP Error 429: Too Many Requests', '[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed', 'The read operation timed out',
           '[WinError 10054] An existing connection was forcibly closed', "('Unable to connect to proxy', OSError())", ci.ytdlp_run.NO_START + ': [WinError 2] The system')
    for e in raw:
        m = ci.friendly(e)
        assert not any(w in m for w in ('Error', 'time', 'The ', 'SSL')), m
    assert 'İnternete' in ci.friendly(raw[2]) and 'İnternete' in ci.friendly(raw[3]) and 'Antivirüs' in ci.friendly(raw[5])


def test_broken_saved_titles_do_not_stop_the_job():
    import tempfile
    from unittest import mock
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 't.json')
        with open(p, 'w', encoding='utf-8') as f:
            f.write('["yarim')
        boom = mock.Mock(side_effect=OSError('timed out'))
        with mock.patch.object(ci, 'titles_rss', boom), mock.patch.object(ci, 'titles_ytdlp', boom):
            assert ci.fetch_titles('@abc', 'y', p)[:2] == ([], '')
        with mock.patch.object(ci, 'titles_rss', return_value=['A']), mock.patch.object(ci, 'titles_ytdlp', boom):
            assert ci.fetch_titles('@abc', 'y', p)[0] == ['A']
        with mock.patch.object(ci, 'titles_rss', boom), mock.patch.object(ci, 'titles_ytdlp', boom):
            assert ci.fetch_titles('@abc', 'y', p)[:2] == (['A'], 'kayitli')
        assert os.listdir(d) == ['t.json']


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('channel_info: %d test gecti' % n)
