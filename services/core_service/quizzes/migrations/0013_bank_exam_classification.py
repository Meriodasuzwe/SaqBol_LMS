from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('quizzes', '0012_bankcreatereceipt')]
    operations = [
        migrations.AddField(model_name='bankquestion', name='exam_topic_code', field=models.CharField(blank=True, default='', max_length=10)),
        migrations.AddField(model_name='bankquestion', name='difficulty', field=models.CharField(blank=True, choices=[('A','A'),('B','B'),('C','C')], default='', max_length=1)),
        migrations.AddField(model_name='bankquestion', name='exam_status', field=models.CharField(choices=[('draft','Не проверен'),('approved','Проверен')], default='draft', editable=False, max_length=10)),
    ]
