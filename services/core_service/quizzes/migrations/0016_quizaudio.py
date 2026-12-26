import uuid

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [('quizzes', '0015_practice_correction')]

    operations = [
        migrations.CreateModel(
            name='QuizAudio',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('content_type', models.CharField(max_length=32)),
                ('content', models.BinaryField()),
                ('quiz', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE,
                                              related_name='listening', to='quizzes.quiz')),
            ],
        ),
    ]
