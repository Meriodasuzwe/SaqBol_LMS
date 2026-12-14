"""Only for runBankPreview.mjs --excel. Browser multipart bytes go to real DRF."""
import base64
import json
import re
from urllib.parse import urlsplit

import run_builder_roundtrip as harness

harness.MAX_MESSAGE_BYTES = 2 * 1024 * 1024
harness.LOGIN.clear()
harness.IDS.clear()


def seed():
    global client
    from django.contrib.auth import get_user_model
    from rest_framework.test import APIClient
    client = APIClient()
    client.force_authenticate(get_user_model().objects.create_user(username='synthetic_bank_editor', role='admin'))


def dispatch(_, message, requests, faults):
    path = message['path']
    if not re.fullmatch(r'/quizzes/bank/(?:images/[0-9a-f-]{36}/|topics/|exam-pool/|exam-review/|import/(?:preview|confirm|template)/|\d+/(?:exam-review/)?)?',
                        urlsplit(path).path) or message['method'] not in ('GET', 'POST', 'PUT'):
        return 403, {}
    response = client.generic(message['method'], path, data=base64.b64decode(message['body'], validate=True),
                              content_type=message['type'], HTTP_HOST='testserver')
    if path == '/quizzes/bank/import/template/' and response.status_code == 200:
        return 200, {'xlsx': base64.b64encode(response.content).decode()}
    if response.status_code >= 500:
        return response.status_code, {}
    return response.status_code, json.loads(response.content)


if __name__ == '__main__':
    harness.seed_synthetic_content = seed
    harness.dispatch = dispatch
    raise SystemExit(harness.main())
