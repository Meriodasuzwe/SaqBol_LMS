import uuid
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('quizzes', '0013_bank_exam_classification')]
    operations = [
        migrations.CreateModel(name='QuestionImage', fields=[
            ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ('content', models.BinaryField()),
        ]),
        migrations.AddField(model_name='bankquestion', name='image',
            field=models.ForeignKey(blank=True, null=True, editable=False, on_delete=models.PROTECT, to='quizzes.questionimage')),
    ]
