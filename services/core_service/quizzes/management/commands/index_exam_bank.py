"""Validate existing approvals once after migration or direct data imports."""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from quizzes.exam_bank_selection import checked_candidates
from quizzes.exam_pool import installed, mark_checked, pending
from quizzes.models import BankQuestion


class Command(BaseCommand):
    help = 'Проверить ранее одобренные вопросы и обновить индекс подбора PostgreSQL.'

    def handle(self, **options):
        if not installed():
            raise CommandError('Нужна миграция quizzes.0019 на PostgreSQL.')
        last = passed = invalid = 0
        while True:
            with transaction.atomic():
                batch = pending(BankQuestion.objects.filter(
                    pk__gt=last, exam_status='approved'
                )).order_by('pk').select_for_update()[:500]
                checked = list(checked_candidates(batch, lock=False))
                if not checked:
                    break
                valid = [row for row, errors in checked if errors is None]
                if valid:
                    mark_checked(valid)
                passed += len(valid)
                invalid += len(checked) - len(valid)
                last = checked[-1][0].pk
        self.stdout.write(f'Прошли проверку {passed}. Требуют исправления {invalid}.')
