from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('quizzes', '0014_question_image')]
    operations = [
        migrations.CreateModel(
            name='PracticeCorrection',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('question_id', models.PositiveIntegerField()),
                ('corrected_at', models.DateTimeField(auto_now_add=True)),
                ('attempt', models.ForeignKey(on_delete=models.CASCADE, to='quizzes.examattempt')),
            ],
            options={'constraints': [
                models.UniqueConstraint(fields=['attempt', 'question_id'], name='unique_exam_practice_correction'),
            ]},
        ),
    ]
