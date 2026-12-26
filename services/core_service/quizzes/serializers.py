# Выгрузка сериализаторов для моделей тестов. Сериализаторы преобразуют модели в формат JSON для API и обратно, обеспечивая правильное отображение данных и безопасность
from rest_framework import serializers
# Загрузка таблиц для создания сериализаторов
from .models import Quiz, Question, Choice, Result
from courses.serializers import LessonStepSerializer

# Сериализатор для вариантов ответа
# ModelSerializer автоматически создает поля на основе модели Choice.
def can_read_training_key(quiz, context):
    request = context.get('request')
    if quiz.mode != Quiz.Mode.TRAINING or not request or request.GET.get('edit') != '1':
        return False
    user = request.user
    return user.is_authenticated and (
        user.is_superuser or user.role == 'admin' or quiz.lesson.course.teacher_id == user.pk
    )


class ChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ['id', 'text', 'is_correct']

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        if not can_read_training_key(instance.question.quiz, self.context):
            ret.pop('is_correct', None)
        return ret

# Сериализатор вопросов теста
# choices = ChoiceSerializer(many=True, read_only=True) позволяет вложить список вариантов ответа внутри каждого вопроса при сериализации.
# many=True указывает, что это список, а read_only=True означает, что эти данные не будут изменяться через этот сериализатор 
class QuestionSerializer(serializers.ModelSerializer):
    choices = ChoiceSerializer(many=True, read_only=True)
    class Meta:
        model = Question
        fields = ['id', 'text', 'explanation', 'choices', 'kt_subject', 'topic']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not can_read_training_key(instance.quiz, self.context):
            data.pop('explanation', None)
        return data

# Сериализатор тестов
# вызываем сериализатор вопросов внутри сериализатора тестов чтобы получить данные о вопросах вместе с тестом
class QuizSerializer(serializers.ModelSerializer):
    audio_id = serializers.UUIDField(read_only=True)
    questions = serializers.SerializerMethodField()
    class Meta:
        model = Quiz
        fields = ['id', 'title', 'description', 'questions', 'lesson', 'mode', 'audio_id']

    def get_questions(self, instance):
        questions = instance.questions.all()
        if instance.mode == Quiz.Mode.KT_PROFILE:
            questions = questions.order_by('kt_subject', 'id')
        return QuestionSerializer(questions, many=True, context=self.context).data

class SubmissionIdField(serializers.IntegerField):
    """IDs in a JSON submission must be integers, not coerced strings or floats."""

    def to_internal_value(self, data):
        if type(data) is not int:
            self.fail('invalid')
        return super().to_internal_value(data)


class AnswerItemSerializer(serializers.Serializer):
    question_id = SubmissionIdField(min_value=1)
    choice_ids = serializers.ListField(
        child=SubmissionIdField(min_value=1),
        allow_empty=True,
    )

    def validate_choice_ids(self, choice_ids):
        if len(choice_ids) != len(set(choice_ids)):
            raise serializers.ValidationError('Выбранный вариант не должен повторяться.')
        return choice_ids


class SubmissionUUIDField(serializers.UUIDField):
    def to_internal_value(self, data):
        if not isinstance(data, str):
            self.fail('invalid', value=data)
        return super().to_internal_value(data)


class QuizSubmissionSerializer(serializers.Serializer):
    submission_id = SubmissionUUIDField(required=False)
    time_spent_seconds = SubmissionIdField(min_value=0, max_value=2147483647, required=False, default=0)
    answers = serializers.ListField(
        child=AnswerItemSerializer(),
        allow_empty=True,
        max_length=50
    )

    def validate_answers(self, answers):
        # Built once from this quiz's prefetched questions and choices by submit.
        # Replay checks structure first; new submissions also validate live membership.
        question_choices = self.context.get('question_choices')
        seen_questions = set()
        for index, answer in enumerate(answers):
            question_id = answer['question_id']
            if question_id in seen_questions:
                raise serializers.ValidationError({
                    index: {'question_id': 'Вопрос не должен повторяться.'},
                })
            seen_questions.add(question_id)
            if question_choices is None:
                continue
            if question_id not in question_choices:
                raise serializers.ValidationError({
                    index: {'question_id': 'Вопрос не принадлежит сдаваемому тесту.'},
                })
            if any(choice_id not in question_choices[question_id] for choice_id in answer['choice_ids']):
                raise serializers.ValidationError({
                    index: {'choice_ids': 'Выбранный вариант не принадлежит указанному вопросу.'},
                })
        return answers


class GeneratePreviewSerializer(serializers.Serializer):
    lesson_id = serializers.IntegerField(required=False, min_value=1)
    custom_text = serializers.CharField(required=False, allow_blank=True, max_length=50000)
    count = serializers.IntegerField(default=3, min_value=1, max_value=20)
    difficulty = serializers.ChoiceField(choices=['easy', 'medium', 'hard'], default='medium')
    language = serializers.CharField(default='Русский')


class GeneratedQuestionSerializer(serializers.Serializer):
    topic = serializers.CharField(max_length=255, required=False, allow_blank=True, default='', trim_whitespace=False)
    kt_subject = serializers.ChoiceField(choices=['', 'first_subject', 'second_subject'], required=False, default='')
    question = serializers.CharField(trim_whitespace=False)
    explanation = serializers.CharField(required=False, allow_blank=True, default='', trim_whitespace=False)
    options = serializers.ListField(child=serializers.CharField(max_length=255, trim_whitespace=False), min_length=2)
    correct_index = serializers.ListField(child=serializers.IntegerField(min_value=0), min_length=1)

    def to_internal_value(self, data):
        # Older clients submit one index instead of an array.
        if isinstance(data, dict) and isinstance(data.get('correct_index'), (int, str)):
            data = {**data, 'correct_index': [data['correct_index']]}
        return super().to_internal_value(data)

    def validate(self, attrs):
        if not attrs['question'].strip():
            raise serializers.ValidationError({'question': 'Введите вопрос.'})
        if any(not option.strip() for option in attrs['options']):
            raise serializers.ValidationError({'options': 'Варианты не должны быть пустыми.'})
        if any(index >= len(attrs['options']) for index in attrs['correct_index']):
            raise serializers.ValidationError({'correct_index': 'Индекс ответа вне списка вариантов.'})
        return attrs


class BuilderQuizStepSerializer(LessonStepSerializer):
    """Only the quiz-step fields included in an atomic builder save."""

    title = serializers.CharField(allow_blank=True, max_length=255)
    content = serializers.CharField(allow_blank=True, trim_whitespace=False)
    step_type = serializers.ChoiceField(choices=['quiz'])
    scenario_data = serializers.DictField()

    class Meta(LessonStepSerializer.Meta):
        fields = ['title', 'content', 'step_type', 'scenario_data']
        extra_kwargs = {}

    def validate_scenario_data(self, value):
        if 'quiz_id' in value and (type(value['quiz_id']) is not int or value['quiz_id'] < 1):
            raise serializers.ValidationError('Идентификатор теста должен быть положительным целым числом.')
        return value


class SaveGeneratedSerializer(serializers.Serializer):
    remove_audio = serializers.BooleanField(required=False, default=False)
    previous_audio = serializers.UUIDField(required=False, allow_null=True)
    lesson_id = serializers.IntegerField(min_value=1)
    quiz_id = serializers.IntegerField(required=False, min_value=1)
    quiz_title = serializers.CharField(required=False, allow_blank=True, max_length=255)
    questions = GeneratedQuestionSerializer(many=True, allow_empty=False)
    step_id = SubmissionIdField(required=False, min_value=1)
    step = BuilderQuizStepSerializer(required=False)

    def validate(self, attrs):
        if ('step_id' in attrs) != ('step' in attrs):
            raise serializers.ValidationError('Поля step_id и step необходимо передавать вместе.')
        return attrs

# Сериализатор для отображения результатов теста после сдачи
class QuizResultSerializer(serializers.ModelSerializer):
    # Безопасное получение названия теста. Если тест удален, вернем null или заглушку.
    quiz_title = serializers.ReadOnlyField(source='quiz.title')
    class Meta:
        model = Result
        fields = ['id', 'quiz_title', 'score', 'completed_at']

# Сериализатор для отображения результатов тестов конкретного пользователя
class MyResultSerializer(serializers.ModelSerializer):
    mode = serializers.CharField(source='scoring_mode', read_only=True)
    grading = serializers.JSONField(source='scoring_details', read_only=True)
    # Безопасное получение ID теста. Если тест удален, вернем null или заглушку.
    quiz_id = serializers.IntegerField(read_only=True, allow_null=True)
    #  MethodField позволяет нам создать кастомное поле для получения названия теста с проверкой на существование теста и его связей
    quiz_title = serializers.SerializerMethodField()
    lesson_title = serializers.SerializerMethodField()
    course_title = serializers.SerializerMethodField()

    class Meta:
        model = Result
        fields = ['id', 'score', 'completed_at', 'quiz_id', 'quiz_title', 'lesson_title', 'course_title', 'mode', 'grading']
    # Метод для получения названия теста с проверкой на существование теста и его связей. Если тест удален, возвращаем заглушку "Тест удален".
    # obj - это экземпляр модели Result, который мы сериализуем. Мы проверяем наличие связанного теста и возвращаем его название или заглушку, если тест удален.
    # self - это экземпляр сериализатора, который позволяет нам использовать методы и поля внутри класса сериализатора. В данном случае мы используем self для вызова метода get_quiz_title внутри сериализатора.
    def get_quiz_title(self, obj):
        return obj.recorded_quiz_title
    # Метод для получения названия урока с проверкой на существование теста и его связей. Если тест или урок удалены, возвращаем None.
    def get_lesson_title(self, obj):
        # Цепочка проверок: Result -> Quiz -> Lesson
        if obj.quiz and obj.quiz.lesson:
            # Если тест и урок существуют, возвращаем название урока
            return obj.quiz.lesson.title
        # Если тест или урок удалены, возвращаем None
        return None
    # Метод для получения названия курса с проверкой на существование теста и его связей. Если тест, урок или курс удалены, возвращаем None.
    def get_course_title(self, obj):
        # Цепочка: Result -> Quiz -> Lesson -> Course
        if obj.quiz and obj.quiz.lesson and obj.quiz.lesson.course:
            # Если тест, урок и курс существуют, возвращаем название курса
            return obj.quiz.lesson.course.title
        # Если тест, урок или курс удалены, возвращаем None
        return None
