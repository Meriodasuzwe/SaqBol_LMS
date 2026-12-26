from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('quizzes', '0017_bank_materials')]
    operations = [
        migrations.AlterField(model_name='result', name='scoring_mode', field=models.CharField(
            choices=[('training', 'Тренировка'), ('kt_profile', 'Пробник профильного блока КТ'),
                     ('kt_scientific', 'Научно-педагогический пробник КТ')],
            default='training', editable=False, max_length=20)),

        migrations.CreateModel(name='ExamRecording', fields=[
            ('digest', models.CharField(max_length=64, primary_key=True, serialize=False)),
            ('audio', models.BinaryField()),
            ('content_type', models.CharField(max_length=32)),
        ]),
    ]
