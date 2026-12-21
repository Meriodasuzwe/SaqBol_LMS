import json
import os

from django.core.management.base import BaseCommand, CommandError

from courses.lesson_package import export_package


class Command(BaseCommand):
    help = 'Экспортировать уроки и тренировочные тесты курса программы в закрытый JSON-файл.'

    def add_arguments(self, parser):
        parser.add_argument('--course-id', required=True, type=int)
        parser.add_argument('--output', required=True)

    def handle(self, *args, **options):
        package = export_package(options['course_id'])
        try:
            with open(options['output'], 'x', encoding='utf-8',
                      opener=lambda path, flags: os.open(path, flags, 0o600)) as output:
                json.dump(package, output, ensure_ascii=False, indent=2)
                output.write('\n')
        except OSError as exc:
            raise CommandError(f'Файл не записан: {exc}') from exc
        self.stdout.write(f"Экспортировано уроков: {len(package['lessons'])}. Файл содержит ключи ответов.")
