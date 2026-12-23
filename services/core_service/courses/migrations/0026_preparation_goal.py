from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('courses', '0025_preparation_preference')]

    operations = [
        migrations.AddField(
            model_name='preparationpreference',
            name='goal',
            field=models.JSONField(blank=True, null=True),
        ),
    ]
