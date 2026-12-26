from django.db.models import Count
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .common_subjects import RULES, valid_language
from .listening import read_recording
from .models import BankMaterial
from .question_bank import CanEditBank, manager


class MaterialInput(serializers.Serializer):
    title = serializers.CharField(max_length=150)
    language = serializers.ChoiceField(choices=['ru', 'kk', 'en'])
    topic_code = serializers.ChoiceField(choices=tuple(RULES))
    passage = serializers.CharField(max_length=50000, required=False, trim_whitespace=False)
    audio = serializers.FileField(required=False, write_only=True)

    def validate(self, attrs):
        rule = RULES[attrs['topic_code']]
        if not valid_language(rule['subject'], attrs['language']):
            raise serializers.ValidationError({'language': 'Проверьте язык.'})
        uploaded = attrs.pop('audio', None)
        if rule['material'] == 'audio' and uploaded and 'passage' not in attrs:
            attrs['content_type'], attrs['audio'] = read_recording(uploaded)
        elif rule['material'] != 'text' or uploaded or not attrs.get('passage', '').strip():
            raise serializers.ValidationError('Добавьте материал выбранного типа.')
        return attrs


def accessible(user):
    query = BankMaterial.objects.all()
    return query if manager(user) else query.filter(owner=user)


class Materials(APIView):
    permission_classes = [CanEditBank]

    def get(self, request):
        rows = accessible(request.user).filter(
            topic_code=request.query_params.get('topic_code'), language=request.query_params.get('language'))
        return Response(rows.values('id', 'title').annotate(count=Count('questions')).order_by('-created_at'))

    def post(self, request):
        serializer = MaterialInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        row = BankMaterial.objects.create(owner=request.user, **serializer.validated_data)
        return Response(dict(id=row.pk, title=row.title, count=0), status=201)


class MaterialDetail(APIView):
    permission_classes = [CanEditBank]

    def get(self, request, pk):
        row = get_object_or_404(accessible(request.user), pk=pk)
        if row.content_type:
            return HttpResponse(bytes(row.audio), content_type=row.content_type, headers={
                'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
            })
        return Response({'passage': row.passage})
