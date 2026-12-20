from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction

from courses.models import Program, ProgramSubject, Subject, Topic
from quizzes.exam_blueprint import TOPIC_RULES, VERSION
from quizzes.exam_config import get_configuration


class Command(BaseCommand):
    help = 'Добавить справочник M094 по спецификации 2024 года без изменения существующих записей.'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='Проверить без сохранения.')

    def handle(self, *args, **options):
        if VERSION != 'm094_profile_spec_2024_v1':
            raise CommandError('Проверьте соответствие тем новой версии спецификации.')
        ru = get_configuration('m094_profile_ru_v1')
        kk = get_configuration('m094_profile_kk_v1')
        created = 0

        def ensure(model, lookup, **fields):
            nonlocal created
            row, added = model.objects.get_or_create(**lookup, defaults=fields)
            if added:
                created += 1
            for field, value in fields.items():
                if getattr(row, field) != value:
                    raise CommandError(f'Конфликт: {row}, поле {field}. Изменения отменены.')
            return row

        try:
            with transaction.atomic():
                program = ensure(Program, {'code': 'M094'}, title=ru['program']['title'],
                                 title_kk=kk['program']['title'])
                for position, (section, code, count) in enumerate((
                    ('first_subject', 'ADS', 10), ('second_subject', 'DB', 16),
                ), start=1):
                    rules = [r for r in TOPIC_RULES if r['subject'] == section]
                    if [r['code'] for r in rules] != [f'{code}-{i:02}' for i in range(1, count + 1)]:
                        raise CommandError(f'Неверный состав тем {code}.')
                    subject = ensure(Subject, {'code': code},
                                     title=ru['sections'][position - 1]['title'],
                                     title_kk=kk['sections'][position - 1]['title'])
                    ensure(ProgramSubject, {'program': program, 'subject': subject}, position=position)
                    for number, rule in enumerate(rules, start=1):
                        ensure(Topic, {'code': rule['code']}, subject=subject, position=number, title=rule['title'])
                if options['dry_run']:
                    transaction.set_rollback(True)
        except IntegrityError as exc:
            raise CommandError('Конфликт порядка предметов или тем. Изменения отменены.') from exc

        action = 'Проверка без сохранения. Новых записей' if options['dry_run'] else 'Создано записей'
        self.stdout.write(f'M094 · ADS: 10 тем · DB: 16 тем. {action}: {created}.')
