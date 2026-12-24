import pytest
from rest_framework.test import APIClient

from bug_reports.models import BugReport
from users.models import TeacherApplication

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize('role, staff, superuser, expected', [
    (None, False, False, 401),
    ('student', False, False, 403),
    ('teacher', False, False, 403),
    ('teacher', True, False, 403),
    ('student', True, False, 403),
    ('admin', False, False, 200),
    ('admin', True, False, 200),
    ('student', True, True, 200),
])
def test_platform_admin_access(django_user_model, role, staff, superuser, expected):
    client = APIClient()
    if role:
        actor = django_user_model.objects.create_user(
            username='reviewer', role=role, is_staff=staff, is_superuser=superuser)
        client.force_authenticate(actor)
    student = django_user_model.objects.create_user(username='applicant', role='student')
    application = TeacherApplication.objects.create(user=student, cv_text='Teaching')
    report = BugReport.objects.create(title='Test report', description='Layout')
    detail = f'/bugs/{report.pk}/'
    for url in ['/users/admin/applications/pending/', '/users/stats/', '/bugs/list/',
                detail, '/courses/admin/pending/']:
        assert client.get(url).status_code == expected, url

    assert client.patch(detail, {'status': 'resolved'}, format='json').status_code == expected
    decision = client.patch(f'/users/admin/applications/{application.pk}/update/',
                            {'status': 'accepted'}, format='json')
    assert decision.status_code == expected
    student.refresh_from_db()
    application.refresh_from_db()
    report.refresh_from_db()
    allowed = expected == 200
    assert student.role == ('teacher' if allowed else 'student')
    assert not student.is_staff and not student.is_superuser
    assert report.status == ('resolved' if allowed else 'new')
    assert (application.status == 'pending') == (not allowed)
    if role:
        actor.refresh_from_db()
        assert (actor.role, actor.is_staff, actor.is_superuser) == (role, staff, superuser)
