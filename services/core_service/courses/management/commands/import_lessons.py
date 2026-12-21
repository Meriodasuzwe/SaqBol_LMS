import json

from django.core.management.base import BaseCommand, CommandError

from courses.lesson_package import import_package


def unique_fields(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise CommandError(f'Повтор поля JSON: {key}')
        obj[key] = value
    return obj


class Command(BaseCommand):
    help = 'Проверить или добавить уроки в черновик курса без перезаписи.'

    def add_arguments(self, parser):
        parser.add_argument('file')
        target = parser.add_mutually_exclusive_group(required=True)
        target.add_argument('--course-id', type=int)
        target.add_argument('--teacher-id', type=int)
        mode = parser.add_mutually_exclusive_group(required=True)
        mode.add_argument('--dry-run', action='store_true')
        mode.add_argument('--apply', action='store_true')

    def handle(self, *args, **options):
        try:
            with open(options['file'], encoding='utf-8-sig') as source:
                package = json.load(source, object_pairs_hook=unique_fields)
        except (OSError, ValueError, RecursionError) as exc:
            raise CommandError(f'Не удалось прочитать пакет: {exc}') from exc
        course, count = import_package(package, course_id=options['course_id'],
                                       teacher_id=options['teacher_id'], apply=options['apply'])
        mode = 'Добавлено' if options['apply'] else 'Проверка без записи. К добавлению'
        self.stdout.write(f"Курс: {course.pk if course else 'новый черновик'}. {mode}: {count}. "
                          f"Совпало: {len(package['lessons']) - count}.")
