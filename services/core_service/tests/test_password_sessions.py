import re
import secrets

import pytest
from django.core import mail
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


def login(user, password):
    response = APIClient().post('/users/login/', {
        'username': user.username, 'password': password,
    }, format='json')
    assert response.status_code == 200
    return response.data


def device(tokens):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION='Bearer ' + tokens['access'])
    return client


def refresh(tokens):
    return APIClient().post('/users/token/refresh/', {'refresh': tokens['refresh']}, format='json')


def active(tokens, user):
    assert device(tokens).get('/users/me/').data['id'] == user.pk
    renewed = refresh(tokens)
    assert renewed.status_code == 200
    assert device(renewed.data).get('/users/me/').data['id'] == user.pk


def revoked(tokens):
    status = device(tokens).get('/users/me/').status_code
    assert status == 401
    response = refresh(tokens)
    assert response.status_code == 401 and 'access' not in response.data


@pytest.mark.parametrize('action', ['change', 'reset'])
def test_password_sessions(django_user_model, action):
    old, new = secrets.token_urlsafe(24), secrets.token_urlsafe(24)
    user = django_user_model.objects.create_user(
        username='learner', email='learner@example.invalid', password=old)
    other = django_user_model.objects.create_user(username='other', password=old)
    first, second, unrelated = login(user, old), login(user, old), login(other, old)
    active(second, user)
    if action == 'change':
        failed = device(first).post('/users/change-password/', {
            'old_password': new, 'new_password': new,
        }, format='json')
        assert failed.status_code == 400
        active(second, user)
        result = device(first).post('/users/change-password/', {
            'old_password': old, 'new_password': new,
        }, format='json')
    else:
        guest = APIClient()
        assert guest.post('/users/password-reset/', {'email': user.email}, format='json').status_code == 200
        active(second, user)
        uid, token = re.search(r'/reset-password/([^/]+)/([a-zA-Z0-9-]+)', mail.outbox[-1].body).groups()
        result = guest.post('/users/password-reset-confirm/', {
            'uidb64': uid, 'token': token, 'password': new,
        }, format='json')
    assert result.status_code == 200
    revoked(second)
    revoked(first)
    active(unrelated, other)
    active(login(user, new), user)
    if action == 'change':
        active(result.data, user)
    else:
        assert not {'access', 'refresh'}.intersection(result.data)
