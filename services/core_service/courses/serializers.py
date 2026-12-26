import hashlib
import json
from rest_framework import serializers
from django.db.models import Avg 

from .covers import clean_course_cover
from .models import Course, Lesson, Category, LessonStep, StepProgress, Review, Certificate, Enrollment, B2BLead

def text_step_version(step):
    """State token, not a user-editable revision. Reordering alone is independent."""
    data = [step.pk, step.step_type, step.title, step.content,
            step.scenario_data, getattr(step.file, 'name', '') or '']
    return hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True,
                                    separators=(',', ':')).encode()).hexdigest()

class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ['id', 'title']

class LessonStepSerializer(serializers.ModelSerializer):
    edit_version = serializers.SerializerMethodField()
    is_completed = serializers.SerializerMethodField()

    class Meta:
        model = LessonStep
        fields = ['id', 'title', 'step_type', 'content', 'file', 'scenario_data', 'order', 'is_completed', 'edit_version']
        extra_kwargs = {
            'content': {'required': False, 'allow_blank': True},
            'scenario_data': {'required': False}, 
        }

    def get_edit_version(self, obj):
        return text_step_version(obj) if obj.step_type == 'text' else None

    def get_is_completed(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False

        from quizzes.models import Quiz, Result 

        if obj.step_type == 'quiz':
            # Ищем конкретный ID теста, привязанный к этому квадратику
            quiz_id = obj.scenario_data.get('quiz_id') if obj.scenario_data else None
            if quiz_id:
                return Result.objects.filter(student=request.user, quiz_id=quiz_id, quiz__mode='training', scoring_mode='training', score__gte=70).exists()
            return False

        return StepProgress.objects.filter(
            student=request.user,
            step=obj,
            is_completed=True
        ).exists()
        
class LessonSerializer(serializers.ModelSerializer):
    steps = LessonStepSerializer(many=True, read_only=True)

    class Meta:
        model = Lesson
        fields = ['id', 'title', 'order', 'course', 'steps', 'topic']
        read_only_fields = ['course']

    def validate(self, attrs):
        course_id = self.instance.course_id if self.instance else self.context['view'].kwargs['course_id']
        if 'course' in self.initial_data and str(self.initial_data['course']) != str(course_id):
            raise serializers.ValidationError({'course': 'Нельзя переносить раздел в другой курс.'})
        topic = attrs.get('topic')
        if topic:
            course = Course.objects.select_for_update().filter(pk=course_id).first()
            if not course or not course.program_subject_id or course.program_subject.subject_id != topic.subject_id:
                raise serializers.ValidationError({'topic': 'Тема не относится к предмету курса.'})
        return attrs

class CourseSerializer(serializers.ModelSerializer):
    study_subject = serializers.SerializerMethodField()

    def get_study_subject(self, obj):
        if not obj.program_subject_id:
            return None
        subject = obj.program_subject.subject
        return dict(code=subject.code, title=subject.title, title_kk=subject.title_kk)

    category_title = serializers.ReadOnlyField(source='category.title')
    teacher_name = serializers.ReadOnlyField(source='teacher.username')
    lessons = LessonSerializer(many=True, read_only=True)
    
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(), required=False,
        write_only=True
    )

    progress = serializers.SerializerMethodField()
    average_rating = serializers.SerializerMethodField()
    reviews_count = serializers.SerializerMethodField()
    is_enrolled = serializers.SerializerMethodField()

    # === НОВЫЕ ПОЛЯ ДЛЯ ЛЕНДИНГА ===
    modules_count = serializers.SerializerMethodField()
    # 🔥 ИЗМЕНЕНИЕ 1: Заменили students_count на enrolled_students_count
    enrolled_students_count = serializers.SerializerMethodField()
    
    # Создаем алиас, чтобы React сразу увидел картинку по ключу image_url
    image_url = serializers.ImageField(source='cover_image', read_only=True)

    def validate_cover_image(self, value):
        return clean_course_cover(value)

    class Meta:
        model = Course
        fields = [
            'id', 'title', 'description', 'program_subject', 'study_subject', 'language', 'open_study',
            'short_description', 'cover_image', 'image_url',
            'price', 'category', 'category_title', 
            'teacher_name', 'lessons', 'progress', 'status',
            'average_rating', 'reviews_count', 
            'is_enrolled', 'modules_count', 'enrolled_students_count' # 🔥 ИЗМЕНЕНИЕ 2: Обновили в fields
        ]

    def validate(self, attrs):
        if not self.instance and 'category' not in attrs and not attrs.get('program_subject'):
            raise serializers.ValidationError({'program_subject': 'Выберите предмет курса.'})
        if 'program_subject' not in attrs and 'language' not in attrs:
            return attrs
        user = self.context['request'].user
        if user.role not in ('teacher', 'admin') and not user.is_superuser:
            raise serializers.ValidationError({'program_subject': 'Только для преподавателей.'})
        link = attrs.get('program_subject', getattr(self.instance, 'program_subject', None))
        language = attrs.get('language', getattr(self.instance, 'language', ''))
        if link and not language:
            raise serializers.ValidationError({'language': 'Укажите язык курса.'})
        if 'language' in attrs and not language:
            attrs['language'] = None
        if self.instance and self.instance.program_subject != link:
            linked = self.instance.lessons.filter(topic__isnull=False)
            if link:
                linked = linked.exclude(topic__subject_id=link.subject_id)
            if linked.exists():
                raise serializers.ValidationError({'program_subject': 'Сначала снимите несовместимые темы разделов.'})
        return attrs

    # Метод для подсчета модулей (уроков)
    def get_modules_count(self, obj):
        return obj.lessons.count() if hasattr(obj, 'lessons') else 0

    # 🔥 ИЗМЕНЕНИЕ 3: Новый метод для подсчета студентов
    def get_enrolled_students_count(self, obj):
        # На всякий случай проверяем оба варианта связи (с related_name и без него)
        if hasattr(obj, 'enrolled_students'):
            return obj.enrolled_students.count()
        elif hasattr(obj, 'enrollment_set'):
            return obj.enrollment_set.count()
        return 0
        
    def create(self, validated_data):
        # Existing packages and older clients still depend on the required foreign key.
        if 'category' not in validated_data:
            validated_data['category'], _ = Category.objects.get_or_create(title='Подготовка к КТ')
        return Course.objects.create(**validated_data)

    def get_is_enrolled(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return Enrollment.objects.filter(course=obj, student=request.user).exists()
        return False

    def get_progress(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return 0
        
        if not Enrollment.objects.filter(course=obj, student=request.user).exists():
            return 0
        
        steps = LessonStep.objects.filter(lesson__course=obj)
        if obj.program_subject_id:
            return self.programme_progress(obj, steps, request.user)[0]
        total_steps = steps.count()
        if total_steps == 0:
            return 0
            
        completed_count = 0
        from quizzes.models import Quiz, Result

        for step in steps:
            if step.step_type == 'quiz':
                quiz_id = step.scenario_data.get('quiz_id') if step.scenario_data else None
                if quiz_id and Result.objects.filter(student=request.user, quiz_id=quiz_id, quiz__mode='training', scoring_mode='training', score__gte=70).exists():
                    completed_count += 1
            else:
                if StepProgress.objects.filter(student=request.user, step=step, is_completed=True).exists():
                    completed_count += 1
                    
        return int((completed_count / total_steps) * 100)

    @staticmethod
    def programme_progress(course, steps, student):
        """Return the weighted percentage and the same completion decisions for navigation."""
        from collections import Counter
        from fractions import Fraction
        from quizzes.models import Quiz, Result

        topics = set(course.program_subject.subject.topics.values_list('pk', flat=True))
        if not topics:
            return 0, {}
        done = set(StepProgress.objects.filter(
            student=student, step__lesson__course=course, is_completed=True
        ).values_list('step_id', flat=True))
        passed = set(Result.objects.filter(
            student=student, quiz__lesson__course=course, quiz__mode=Quiz.Mode.TRAINING,
            scoring_mode=Quiz.Mode.TRAINING, score__gte=70
        ).values_list('quiz__lesson_id', 'quiz_id'))
        totals, completed = Counter(), Counter()
        outline = {}
        for step in steps.filter(lesson__topic_id__in=topics).select_related('lesson').only(
                'lesson__topic_id', 'step_type', 'scenario_data', 'title').order_by('order', 'pk'):
            topic_id = step.lesson.topic_id
            totals[topic_id] += 1
            if step.step_type == 'quiz':
                data = step.scenario_data if isinstance(step.scenario_data, dict) else {}
                quiz_id = data.get('quiz_id')
                complete = type(quiz_id) is int and (step.lesson_id, quiz_id) in passed
            else:
                complete = step.pk in done
            completed[topic_id] += int(complete)
            outline.setdefault(step.lesson_id, []).append(dict(id=step.pk, title=step.title, done=complete))
        share = sum(Fraction(completed[key], size) for key, size in totals.items())
        return int(100 * share / len(topics)), outline

    def get_average_rating(self, obj):
        avg = obj.reviews.aggregate(Avg('rating'))['rating__avg']
        return round(avg, 1) if avg else 0.0

    def get_reviews_count(self, obj):
        return obj.reviews.count()
    
class ReviewSerializer(serializers.ModelSerializer):
    user_name = serializers.ReadOnlyField(source='user.username')

    class Meta:
        model = Review
        fields = ['id', 'user_name', 'rating', 'text', 'created_at']
        
class CertificateSerializer(serializers.ModelSerializer):
    course_title = serializers.CharField(source='course.title', read_only=True)
    student_name = serializers.SerializerMethodField()

    class Meta:
        model = Certificate
        fields = ['id', 'course_title', 'student_name', 'issued_at', 'file', 'is_valid']

    def get_student_name(self, obj):
        return f"{obj.student.first_name} {obj.student.last_name}".strip() or obj.student.username

class B2BLeadSerializer(serializers.ModelSerializer):
    course_title = serializers.CharField(source='target_course.title', read_only=True)
    class Meta:
        model = B2BLead
        fields = '__all__'
