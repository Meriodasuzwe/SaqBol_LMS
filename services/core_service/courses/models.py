from django.db import models
from django.conf import settings
import uuid
from django.core.validators import MinValueValidator, MaxValueValidator, RegexValidator


catalog_code = RegexValidator(r'^[A-Z0-9]+(?:-[A-Z0-9]+)*\Z', 'Используйте латинские заглавные буквы, цифры и дефис.')


class CatalogEntry(models.Model):
    code = models.CharField('Код', max_length=32, unique=True, validators=[catalog_code])
    title = models.CharField('Название (русский)', max_length=512)
    title_kk = models.CharField('Название (казахский)', max_length=512, blank=True)

    class Meta:
        abstract = True
        ordering = ('code',)

    def __str__(self):
        return f'{self.code} · {self.title}'


class Subject(CatalogEntry):
    class Meta(CatalogEntry.Meta):
        verbose_name = 'Предмет'
        verbose_name_plural = 'Предметы'


class Program(CatalogEntry):
    COMMON = 'COMMON'  # Course grouping only, never an admission programme.
    subjects = models.ManyToManyField(Subject, through='ProgramSubject', related_name='programs')

    class Meta(CatalogEntry.Meta):
        verbose_name = 'Направление подготовки'
        verbose_name_plural = 'Направления подготовки'


class ProgramSubject(models.Model):
    program = models.ForeignKey(Program, on_delete=models.PROTECT, related_name='subject_links', verbose_name='Направление')
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name='program_links', verbose_name='Предмет')
    position = models.PositiveSmallIntegerField('Порядок', validators=[MinValueValidator(1)])

    class Meta:
        verbose_name = 'Предмет направления'
        verbose_name_plural = 'Предметы направления'
        ordering = ('program', 'position')
        constraints = [
            models.UniqueConstraint(fields=('program', 'subject'), name='unique_program_subject'),
            models.UniqueConstraint(fields=('program', 'position'), name='unique_program_position'),
            models.CheckConstraint(check=models.Q(position__gte=1), name='program_position_positive'),
        ]

    def __str__(self):
        return f'{self.program.code} · {self.position}. {self.subject.title}'


class Topic(CatalogEntry):
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name='topics', verbose_name='Предмет')
    position = models.PositiveSmallIntegerField('Порядок', validators=[MinValueValidator(1)])

    class Meta:
        verbose_name = 'Тема'
        verbose_name_plural = 'Темы'
        ordering = ('subject', 'position')
        constraints = [
            models.UniqueConstraint(fields=('subject', 'position'), name='unique_subject_topic_position'),
            models.CheckConstraint(check=models.Q(position__gte=1), name='topic_position_positive'),
        ]

# 1. Категории курсов
class Category(models.Model):
    title = models.CharField(max_length=200, verbose_name="Название категории")
    description = models.TextField(blank=True, verbose_name="Описание")

    class Meta:
        verbose_name = "Категория"
        verbose_name_plural = "Категории"

    def __str__(self):
        return self.title


# 2. Сам Курс 
class Course(models.Model):
    program_subject = models.ForeignKey(ProgramSubject, null=True, blank=True, on_delete=models.PROTECT,
                                        related_name='courses', verbose_name='Предмет направления')
    language = models.CharField('Язык курса', max_length=2, blank=True, null=True,
                                choices=[('ru', 'Русский'), ('kk', 'Қазақша')])
    STATUS_CHOICES = (
        ('draft', 'Черновик (Видит только автор)'),
        ('review', 'На модерации (Проверяется админом)'),
        ('published', 'Опубликован (Видят все студенты)'),
        ('rejected', 'Отклонен (Нужны правки)'),
        ('archived', 'В архиве (Скрыт из каталога)'),
    )
    #  Категория связана через внешний ключ удаление через каскад что бы при удалении все курсы удалялись related имя для удобного доступа к курсам категории verbose_name для отображения в админке
    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name='courses', verbose_name="Категория")
    # Преподаватель так же связан через внешний ключ вход через auth_user_model удаление аналогично категории и related имя для доступа к курсам преподавателя verbose_name для админки
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='taught_courses', verbose_name="Преподаватель")
    # Название курса органичение на 255 символов и verbose_name для админки
    title = models.CharField(max_length=255, verbose_name="Название курса")
    # Краткое описание визитки курса можно оставить пустым Null=true так как это не обязательно verbose_name для админки
    short_description = models.TextField(blank=True, null=True, verbose_name="Краткое описание (визитка)")
    # Поле для загрузки обложки курса с указанием папки для хранения и разрешением на пустое значение blank и null verbose_name для админки
    cover_image = models.ImageField(upload_to='course_covers/', blank=True, null=True, verbose_name="Обложка курса")
    # Поле для полного описания курса
    description = models.TextField(verbose_name="Описание курса")
    # Поле для цены курса
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0.00, verbose_name="Цена")

    status = models.CharField(
        max_length=20, 
        choices=STATUS_CHOICES, 
        default='draft', 
        verbose_name="Статус модерации"
    )
    
    # Даты создания и обновления auto_now_add для автоматической установки при создании и auto_now для обновления при каждом сохранении verbose_name для админки
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def open_study(self):
        return bool(self.program_subject_id and self.status == 'published' and self.price == 0)
    

    class Meta:
        # Класс мета для указания дополнительных параметров модели
        verbose_name = "Курс"
        verbose_name_plural = "Курсы"
        
    # Метод dunder str для удобного отображения объектов курса в админке и при отладке возвращает название курса
    def __str__(self):
        return self.title


# 3. Урок (Теперь это просто контейнер для шагов)
class Lesson(models.Model):
    topic = models.ForeignKey(Topic, null=True, blank=True, on_delete=models.PROTECT,
                              related_name='lessons', verbose_name='Тема спецификации')
    # Урок связан с курсом через внешний ключ и если курс удаляется удаляется все уроки а так же related name для получения всех уроков
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name='lessons', verbose_name="Курс")
    # Название урока ограничение на 255 символов
    title = models.CharField(max_length=255, verbose_name="Название урока")
    # Порядок урока для сортировки внутри курса
    order = models.PositiveIntegerField(default=0, verbose_name="Порядок урока")

    class Meta:
        # Класс мета для указания дополнительных параметров модели
        verbose_name = "Урок"
        verbose_name_plural = "Уроки"
        # Упорядочение по порядку урока для отображения в правильной последовательности в админке и при выводе уроков курса
        ordering = ['order']
    # Метод dunder str для удобного отображения объектов урока в админке и при отладке возвращает название урока и название курса для контекста
    def __str__(self):
        return f"{self.course.title} - {self.title}"


# 4. Шаг урока  (Теперь объединяет все форматы: текст, видео, симуляции и тесты)
class LessonStep(models.Model):
    # step types для разных форматов контента в уроке текст видео симуляция тест и тд для удобства админки и логики отображения
    STEP_TYPES = (
        ('text', 'Теория (Текст + Markdown + Код)'),
        ('video_url', 'Видео (YouTube/Ссылка)'),
        ('video_file', 'Локальное видео (Загрузка файла)'), 
        ('simulation_chat', 'Симуляция: Чат (WhatsApp/Telegram)'),
        ('simulation_email', 'Симуляция: Email (Фишинг)'),
        ('quiz', 'Тест/Опрос'),
        ('interactive_code', 'Тренажер кода (Написание скрипта)'), 
        ('terminal', 'Эмулятор терминала (Linux/Хак)'), 
    )
    # урок связан с шагом через внешний ключ и если урок удаляется удаляются все шаги а так же related name для получения всех шагов урока verbose_name для админки
    lesson = models.ForeignKey(Lesson, on_delete=models.CASCADE, related_name='steps', verbose_name="Урок")
    # Заголовок шага (необязательно)
    title = models.CharField(max_length=255, blank=True, verbose_name="Заголовок шага (необязательно)")
    # Тип шага для определения формата контента и логики отображения
    step_type = models.CharField(max_length=20, choices=STEP_TYPES, default='text', verbose_name="Тип шага")
    
    # Текст теории или URL ссылка
    content = models.TextField(verbose_name="Текст/Ссылка", blank=True)

    # Файл для локальной загрузки (видео, PDF) blank разрешение для django admin и форм, null для базы данных verbose_name для админки
    file = models.FileField(upload_to='lesson_files/', blank=True, null=True, verbose_name="Файл (Видео/Документ)")
    
    # Данные для симуляций в формате JSON для хранения сценариев и логики взаимодействия
    scenario_data = models.JSONField(
        blank=True, 
        null=True, 
        verbose_name="Сценарий симуляции (JSON)",
        help_text="Заполняется только для симуляций"
    )
    # Порядок шага для сортировки внутри урока
    order = models.PositiveIntegerField(default=0, verbose_name="Порядок шага")

    class Meta:
        # Класс мета для указания дополнительных параметров модели
        verbose_name = "Шаг урока"
        verbose_name_plural = "Шаги уроков"
        ordering = ['order']
    # Метод dunder str для удобного отображения объектов шага в админке и при отладке возвращает тип шага и название урока для контекста
    def __str__(self):
        return f"Шаг {self.order} ({self.get_step_type_display()}) - {self.lesson.title}"


class PreparationPreference(models.Model):
    goal = models.JSONField(null=True, blank=True)
    student = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    # A grant goal may exist before the student chooses a course programme.
    program = models.ForeignKey(Program, on_delete=models.CASCADE, null=True)
    language = models.CharField(max_length=2, choices=Course._meta.get_field('language').choices)


class StudyPosition(models.Model):
    # Reading a step never enrols the student or awards credit.
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    course = models.ForeignKey(Course, on_delete=models.CASCADE)
    step = models.ForeignKey(LessonStep, on_delete=models.CASCADE)
    viewed_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=('student', 'course'), name='unique_study_position'),
        ]


# 5. Запись на курс (Без изменений)
class Enrollment(models.Model):
    # Студент вызван для связи с конкретным пользователем и при удалении пользователя удаляются все записи на курсы related name для получения всех записей студента verbose_name для админки
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='enrollments')
    # Курс вызван для связи с конкретным курсом и при удалении курса удаляются все записи на курс related name для получения всех записей курса verbose_name для админки
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name='enrolled_students')
    # Дата и время зачисления на курс с автоматической установкой при создании записи verbose_name для админки
    enrolled_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        # unique_together для обеспечения уникальности записи на курс для каждого студента (один студент не может записаться на один и тот же курс несколько раз) verbose_name для админки
        unique_together = ('student', 'course')
        verbose_name = "Зачисление"
        verbose_name_plural = "Зачисления"

    def __str__(self):
        return f"{self.student.username} -> {self.course.title}"


# 6. Прогресс по шагам урока для каждого студента
class StepProgress(models.Model):
    # Студент вызван для связи с конкертным пользователем
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    # Шаг урока вызван для связи с конкретным шагом урока и при удалении шага удаляются все связанные записи прогресса
    step = models.ForeignKey(LessonStep, on_delete=models.CASCADE)
    # Флаг для отслеживания завершенности шага по умолчанию False verbose_name для админки
    is_completed = models.BooleanField(default=False, verbose_name="Пройден")
    # Дата и время завершения шага с автоматической установкой при создании записи verbose_name для админки
    completed_at = models.DateTimeField(auto_now_add=True)
    
    # Очки за конкретный квадратик
    score_earned = models.IntegerField(default=0, verbose_name="Полученные очки (XP)")

    class Meta:
        unique_together = ('student', 'step')
        verbose_name = "Прогресс шага"
        verbose_name_plural = "Прогресс шагов"

    def __str__(self):
        return f"{self.student.username} - {self.step}"


# 7. Отзывы и рейтинги курсов
class Review(models.Model):
    # Вызван course для связи отзыва с конкретным курсом
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name='reviews', verbose_name="Курс")
    # Вызван user для связи отзыва с конкретным пользователем
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, verbose_name="Пользователь")
    # Рейтинг отзыва с валидацией от 1 до 5
    rating = models.IntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)],
        help_text="Оценка от 1 до 5",
        verbose_name="Рейтинг"
    )
    text = models.TextField(blank=True, null=True, help_text="Текст отзыва", verbose_name="Текст отзыва")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Дата создания")

    class Meta:
        # Защита: один пользователь может оставить только один отзыв на конкретный курс
        unique_together = ('course', 'user')
        ordering = ['-created_at']
        verbose_name = "Отзыв"
        verbose_name_plural = "Отзывы"

    def __str__(self):
        return f"Отзыв от {self.user.email} на курс {self.course.title} ({self.rating}/5)"
    

class Certificate(models.Model):
    
    id=models.UUIDField(primary_key=True,default=uuid.uuid4,editable=False)

    student=models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE,related_name='certificates')
    course=models.ForeignKey('Course', on_delete=models.CASCADE, related_name='certificates')
    
    issued_at=models.DateTimeField(auto_now_add=True,verbose_name="Дата выдачи")
    
    file=models.ImageField(upload_to='certificates/',null=True,blank=True)
    is_valid=models.BooleanField(default=True,verbose_name="Действителен")
    
    class Meta:
        unique_together=('student','course')
        verbose_name="Сертификат"
        verbose_name_plural="Сертификаты"
    
    def __str__(self):
        return f"Сертификат {self.id} | {self.student.username} - {self.course.title}"
        
        

#  Заявки от корпоративных клиентов (B2B)
class B2BLead(models.Model):
    name = models.CharField(max_length=255, verbose_name="Имя")
    company = models.CharField(max_length=255, verbose_name="Компания")
    email = models.EmailField(verbose_name="Рабочий Email")
    employees = models.CharField(max_length=50, verbose_name="Штат сотрудников")
    
    # Связь с курсом. null=True и blank=True позволяют оставить заявку без выбора конкретного курса
    target_course = models.ForeignKey(
        Course, 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name='b2b_leads',
        verbose_name="Целевой курс"
    )
    
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Дата заявки")
    status = models.CharField(
        max_length=20, 
        choices=[('new', 'Новая'), ('contacted', 'Связались'), ('closed', 'Закрыта'), ('rejected', 'Отклонена')],
        default='new',
        verbose_name="Статус"
    )

    class Meta:
        verbose_name = "B2B Заявка"
        verbose_name_plural = "B2B Заявки"

    def __str__(self):
        course_info = f" ({self.target_course.title})" if self.target_course else ""
        return f"{self.company} - {self.name}{course_info}"


# Модель для корпоративных инвайт-кодов
class CorporateInvite(models.Model):
    code = models.CharField(max_length=50, unique=True, verbose_name="Инвайт-код")
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name='invites', verbose_name="Целевой курс")
    lead = models.ForeignKey(B2BLead, on_delete=models.SET_NULL, null=True, blank=True, related_name='invites', verbose_name="B2B Заявка")
    
    max_uses = models.PositiveIntegerField(default=50, verbose_name="Лимит использований")
    used_count = models.PositiveIntegerField(default=0, verbose_name="Использовано раз")
    activated_by = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='corporate_invites', verbose_name="Активировали код")
    is_active = models.BooleanField(default=True, verbose_name="Активен")
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Дата создания")

    class Meta:
        verbose_name = "Инвайт-код"
        verbose_name_plural = "Инвайт-коды"

    def __str__(self):
        return f"{self.code} - {self.course.title} ({self.used_count}/{self.max_uses})"
