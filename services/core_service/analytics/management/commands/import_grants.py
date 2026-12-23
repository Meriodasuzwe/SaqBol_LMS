"""Import only the reviewed, anonymous files shipped with the application."""
import hashlib
import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from analytics.grant_sources import SOURCES
from analytics.models import GrantStatistics


DIGESTS = {
    2024: '2ba2ba0ee75f4f40d4b115cb7f6c2c4e629f622a059dc69986098ce5538a1f6f',
    2025: 'c5a4c9d4c6553aa38e9f6c23d661f15fb8a40b2d8db142d165ab37a16491010b',
    2026: 'bf38b2928e966bda5d5c04a80060dd748c6398cee1de6b18bf50880b74f2780c',
}


def read_rows(year):
    path = Path(__file__).resolve().parents[2] / 'grants' / f'{year}.json'
    source, digest, _, _, totals = SOURCES[year]
    raw = path.read_text(encoding='utf8')
    if hashlib.sha256(raw.encode()).hexdigest() != DIGESTS[year]:
        raise CommandError(f'{year}: unexpected data file')
    records = json.loads(raw)
    if sum(r['recipients'] for r in records) != sum(totals):
        raise CommandError(f'{year}: inconsistent totals')
    for r in records:
        count = r['recipients']
        unscored = r['scope'] in ('international', 'branch_unscored')
        if (sum(r['places'].values()) != count
                or sum(r['scores'].values()) != (0 if unscored else count)
                or any(not 0 <= int(score) <= (70 if r['track'] == 'profile' else 150)
                       for score in r['scores'])):
            raise CommandError(f"{year}: inconsistent totals, page {r['page']}")
        yield dict(r, year=year, season='summer', source_url=source, source_sha256=digest)


class Command(BaseCommand):
    help = 'Check summer grant statistics. Use --apply to insert missing lists.'

    def add_arguments(self, parser):
        parser.add_argument('--apply', action='store_true')
        parser.add_argument('--year', type=int, choices=sorted(SOURCES))

    @transaction.atomic
    def handle(self, *args, **options):
        years = [options['year']] if options['year'] else sorted(SOURCES)
        keys = ('year', 'program', 'track', 'scope', 'university')
        existing = {
            tuple(row[k] for k in keys): row
            for row in GrantStatistics.objects.filter(year__in=years, season='summer').values()
        }
        missing, seen = [], set()
        for year in years:
            for row in read_rows(year):
                key = tuple(row[k] for k in keys)
                if key in seen:
                    raise CommandError(f'Duplicate list: {key}')
                seen.add(key)
                old = existing.get(key)
                if old is None:
                    missing.append(GrantStatistics(**row))
                elif any(old[field] != value for field, value in row.items()):
                    raise CommandError(f'Conflicting list: {key}')
        if options['apply']:
            GrantStatistics.objects.bulk_create(missing, batch_size=100)
        label = 'inserted' if options['apply'] else 'would insert'
        self.stdout.write(f'{len(seen)} lists checked, {label} {len(missing)}')
