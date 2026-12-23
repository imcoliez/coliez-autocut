import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import compact_json as cj  # noqa: E402


def obj(props, req=None):
    return {'type': 'object', 'required': list(props) if req is None else req, 'properties': props}


def test_every_schema_of_the_app_is_supported():
    import cover_text, llm, moments, sub_check, video_meta  # noqa: E401
    for s in (llm.EVENT_SCHEMA, llm.event_schema(['0:12 ali', '1:02:03 veli']), moments.find_schema(3, 90), moments.judge_schema(4),
              sub_check.SCHEMA, video_meta.META_SCHEMA, video_meta.SPELL_SCHEMA, cover_text.write_schema(['0', '1']),
              cover_text.judge_schema(['0a', '1b'])):
        g = cj.grammar(s)
        assert g.startswith('root ::= r')


def test_no_indentation_but_items_start_on_a_new_line():
    g = cj.grammar(obj({'a': {'type': 'array', 'maxItems': 3, 'items': obj({'n': {'type': 'integer', 'minimum': 2, 'maximum': 4}})}}))
    assert '"2" | "3" | "4"' in g and '{0,2}' in g
    assert '\\n  ' not in g


def test_optional_fields_are_refused_so_the_caller_uses_the_server_schema():
    try:
        cj.grammar(obj({'a': {'type': 'string'}}, req=[]))
        assert False
    except ValueError:
        pass


if __name__ == '__main__':
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith('test_') and callable(fn):
            fn()
            n += 1
    print('compact_json: %d test gecti' % n)
