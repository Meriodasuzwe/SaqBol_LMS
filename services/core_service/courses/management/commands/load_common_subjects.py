from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from courses.models import Program, ProgramSubject, Subject


class Command(BaseCommand):
    help = 'Добавить общие предметы КТ без создания уроков и пробников.'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true')

    @transaction.atomic
    def handle(self, *args, **options):
        program, _ = Program.objects.select_for_update().get_or_create(
            code=Program.COMMON, defaults={'title': 'Общие предметы', 'title_kk': 'Ортақ пәндер'})
        if program.title != 'Общие предметы' or program.subject_links.exclude(
                subject__code__in=['TGO', 'ENGLISH']).exists():
            raise CommandError('Код COMMON уже используется другим направлением.')
        for position, (code, title, title_kk) in enumerate([
            ('TGO', 'ТГО', 'Оқуға дайындығын анықтау тесті'),
            ('ENGLISH', 'Английский язык', 'Ағылшын тілі'),
        ], start=1):
            subject, _ = Subject.objects.get_or_create(
                code=code, defaults={'title': title, 'title_kk': title_kk})
            if program.subject_links.filter(subject=subject).exclude(position=position).exists():
                raise CommandError(f'Конфликт позиции {code}. Изменения отменены.')
            link, _ = ProgramSubject.objects.get_or_create(
                program=program, position=position, defaults={'subject': subject})
            if subject.title != title or link.subject_id != subject.pk:
                raise CommandError(f'Конфликт предмета {code}. Изменения отменены.')
        if options['dry_run']:
            transaction.set_rollback(True)
            self.stdout.write('Проверено без сохранения.')
        else:
            self.stdout.write('Общие предметы доступны в конструкторе.')
