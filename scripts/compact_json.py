"""JSON semasindan BOSLUKSUZ cevap yazdiran dil kurali (llama.cpp GBNF).

llama-server'in kendi semasi modele satir basi ve girinti yazdiriyor; olcumde cevabin ucte biri bosluktu ve her bosluk
yazma suresi aliyor. Yalnizca bizim semalarda gecen turler: object, array, string (enum, maxLength), integer (minimum, maximum).
"""
import json

CHAR = r'char ::= [^"\\\x7F\x00-\x1F] | "\\" (["\\/bfnrt] | "u" [0-9a-fA-F]{4})'
INT_ANY = '"0" | [1-9] [0-9]{0,5}'
RANGE_MAX = 4000        # araligi acik acik yazmak icin ust sinir


def lit(text):
    """Dil kuralinda sabit yazi."""
    return json.dumps(text, ensure_ascii=False)


def grammar(schema):
    rules, names = [], {}

    def rule(body):
        """Ayni govde bir kez yazilir: sema buyuse de kural sayisi az kalir."""
        if body not in names:
            names[body] = 'r%d' % len(names)
            rules.append('%s ::= %s' % (names[body], body))
        return names[body]

    def obj(s):
        props = s.get('properties') or {}
        if set(s.get('required') or []) != set(props):
            raise ValueError('butun alanlar zorunlu olmali')
        parts = [lit('%s%s: ' % (', ' if i else '', json.dumps(k, ensure_ascii=False))) + ' ' + make(v) for i, (k, v) in enumerate(props.items())]
        return ' '.join(['"{"'] + parts + ['"}"'])

    def array(s):
        one, low, high = make(s['items']), s.get('minItems', 0), s.get('maxItems')
        if high == 0:
            return '"[]"'
        more = '(",\\n" %s){%d,%s}' % (one, max(0, low - 1), '' if high is None else high - 1)
        full = '%s %s' % (one, more)
        body = '"[\\n" %s "\\n]"' % full
        return body if low else '"[]" | %s' % body

    def integer(s):
        low, high = s.get('minimum'), s.get('maximum')
        if low is None or high is None or high - low > RANGE_MAX:
            return INT_ANY
        return ' | '.join(lit(str(n)) for n in range(low, high + 1))

    def string(s):
        if s.get('enum'):
            return ' | '.join(lit(json.dumps(str(x), ensure_ascii=False)) for x in s['enum'])
        return r'"\"" char%s "\""' % ('{0,%d}' % s['maxLength'] if s.get('maxLength') else '*')

    def make(s):
        return rule({'object': obj, 'array': array, 'integer': integer, 'string': string}[s['type']](s))

    top = make(schema)
    return '\n'.join(['root ::= ' + top] + rules + [CHAR])
