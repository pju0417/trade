"""Repeatable web classroom scenario audit. Run from the repository root.

Use different PYTHONHASHSEED values for independent runs, then compare JSON
outputs. Use --replay on one run to also check midgame restore and full replay.
Outputs are written only to the supplied file.
"""
import argparse
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
from itertools import combinations
import json
from pathlib import Path
import random
from statistics import mean
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'webapp' / 'tests'))
import paths  # noqa: F401
import classroom as C
from human_policy import keep_amount, play
from test_actions import random_action

TRIO = ('Tropia', 'Oilia', 'Mineria')
MECHANIA_GROUPS = (
    ('Mechania',),
    ('Tropia', 'Grainia', 'Oilia', 'Mechania', 'Technia'),
    C.ORIGINAL,
)


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def scenarios():
    for n in range(7):
        for students in combinations(C.ORIGINAL, n):
            for event in (False, True):
                yield ('roster', 191000, students, event)
    for seed in range(191001, 191009):
        for name in ('idle', 'careful', 'board', 'mixed', 'fuzz', 'substitute', 'solo'):
            for event in (False, True):
                yield (name, seed, ('Tropia',) if name == 'solo' else TRIO, event)


def mechania_scenarios():
    for seed in range(191009, 191017):
        for students in MECHANIA_GROUPS:
            for name in ('careful', 'board'):
                yield (name, seed, students, False)


class OrderedStudentGame:
    """Keep the existing random-action generator independent of set iteration."""

    def __init__(self, game):
        self.game = game

    @property
    def students(self):
        return sorted(self.game.students)

    def __getattr__(self, attr):
        return getattr(self.game, attr)


def work(spec):
    name, seed, students, event, replay = spec
    session = C.Session(seed, students, events=event)
    rng = random.Random(seed)
    actions = []
    checks = []
    stats = Counter()
    event_kinds = []
    changed = []

    def act(a):
        result = session.apply(a)
        actions.append((a, result))
        stats['applied'] += 1
        stats['rule_refusals'] += not result['ok'] and 'error' not in result
        stats['ai_refusals'] += result.get('accepted') is False
        if 'error' in result:
            raise AssertionError((spec, a, result))
        return result

    # Reuse the existing strategy with a wrapper that records every result.
    class StudentStrategy:
        def __getattr__(self, attr):
            return getattr(session, attr)

        apply = staticmethod(act)

    strategy = StudentStrategy()

    class RandomStrategy(StudentStrategy):
        g = OrderedStudentGame(session.g)

    random_strategy = RandomStrategy()

    def checkpoint(s):
        return sha256(encode({
            'teacher': s.teacher_view(),
            'students': {c: s.view(c) for c in students},
            'transactions': s.g.transactions,
            'events': s.events,
        }).encode()).hexdigest()

    while session.phase != 'finished':
        round_no, phase = session.g.r, session.phase
        if phase == 'listing' and round_no in session.events:
            event_kinds.append(session.events[round_no]['kind'])
        if name == 'substitute' and phase == 'listing' and round_no in (3, 6):
            mode = 'ai' if round_no == 3 else 'student'
            assert act({'type': 'set_controller', 'country': students[1], 'mode': mode})['ok']
            changed.append(round_no)
        for i, country in enumerate(students):
            if country not in session.g.students or name == 'idle' or (name == 'mixed' and i == 1):
                continue
            if name == 'fuzz' or (name == 'mixed' and i == 2):
                for _ in range(rng.randint(3, 8)):
                    act(random_action(rng, random_strategy, country))
                continue
            play(strategy, country)
            if name == 'board' and phase == 'trading':
                for order in session.view(country)['my_orders']:
                    assert act({'type': 'cancel', 'country': country, 'oid': order['oid']})['ok']
                while True:
                    view = session.view(country)
                    surplus = {r['good']: max(0, r['free'] - keep_amount(view, r['good']))
                               for r in view['stock'] if r['gen'] == 1}
                    offer = next((q for q in view['requests'] if surplus.get(q['good'], 0)), None)
                    if not offer:
                        break
                    qty = min(offer['qty'], surplus[offer['good']])
                    result = act({'type': 'offer', 'country': country, 'kind': 'sell',
                                  'to': offer['country'], 'give': {'good': offer['good'], 'gen': 1, 'qty': qty},
                                  'cash': qty * offer['price']})
                    if result.get('accepted') is not True:
                        stats['board_offer_refusals'] += 1
                        break
                    stats['board_sales'] += 1
        assert act({'type': 'advance'})['ok']
        checks.append((len(actions), checkpoint(session)))
    assert session.g.r == 9 and len(checks) == 27
    assert sorted(event_kinds) == (sorted(e['kind'] for e in session.events.values()) if event else [])
    assert len(set(event_kinds)) == (7 if event else 0)
    assert all(0 <= r['total'] <= 100 and C.grade(r['total']) == r['grade'] for r in session.results.values())
    assert changed == ([3, 6] if name == 'substitute' else [])
    if replay:
        positions = dict(checks)
        prefix = checks[11][0]  # start of round 5
        restored = C.Session.replay(seed, students, [a for a, _ in actions[:prefix]], events=event)
        assert checkpoint(restored) == positions[prefix], (spec, 'midgame')
        for i, (action, expected) in enumerate(actions[prefix:], prefix + 1):
            assert restored.apply(action) == expected, (spec, i)
            if i in positions:
                assert checkpoint(restored) == positions[i], (spec, i)
    return {'scenario': name, 'seed': seed, 'students': students, 'events': event,
            'trace_hash': sha256(encode([actions, checks]).encode()).hexdigest(),
            'counts': dict(stats), 'transactions': len(session.g.transactions),
            'scores': {n: session.results[n] for n in students}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--workers', default=1, type=int)
    parser.add_argument('--replay', action='store_true')
    parser.add_argument('--scenario', choices=('roster', 'idle', 'careful', 'board', 'mixed', 'fuzz', 'substitute', 'solo'),
                        action='append', help='limit the main matrix to the named scenarios')
    parser.add_argument('--mechania', action='store_true', help='run the follow-up on Mechania')
    args = parser.parse_args()
    cases = mechania_scenarios() if args.mechania else scenarios()
    specs = [(*s, args.replay) for s in cases if not args.scenario or s[0] in args.scenario]
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(work, specs))
    args.out.write_text(json.dumps(rows, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    for name in dict.fromkeys(r['scenario'] for r in rows):
        batch = [r for r in rows if r['scenario'] == name]
        scores = [s['total'] for r in batch for s in r['scores'].values()]
        print(name, 'games', len(batch), 'mean score', round(mean(scores), 1) if scores else None)
    print('games', len(rows), 'actions', sum(r['counts']['applied'] for r in rows), 'replay', args.replay)


if __name__ == '__main__':
    main()
