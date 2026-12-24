from django import forms
from django.contrib import admin

from .covers import clean_course_cover

from .models import Category, Course, Lesson, Enrollment, LessonStep, StepProgress, B2BLead, CorporateInvite
from .models import Program, Subject, ProgramSubject, Topic


class CatalogAdmin(admin.ModelAdmin):
    list_display = ('code', 'title', 'title_kk')
    search_fields = ('code', 'title', 'title_kk')

    def get_readonly_fields(self, request, obj=None):
        return ('code',) if obj else ()


class ProgramSubjectInline(admin.TabularInline):
    model = ProgramSubject
    autocomplete_fields = ('subject',)
    extra = 0

    def get_formset(self, request, obj=None, **kwargs):
        formset = super().get_formset(request, obj, **kwargs)

        class LinkedSubjects(formset):
            def add_fields(self, form, index):
                super().add_fields(form, index)
                if form.instance.pk and form.instance.courses.exists():
                    form.fields['subject'].disabled = True

        return LinkedSubjects


@admin.register(Program)
class ProgramAdmin(CatalogAdmin):
    inlines = (ProgramSubjectInline,)


@admin.register(Subject)
class SubjectAdmin(CatalogAdmin):
    pass


@admin.register(Topic)
class TopicAdmin(CatalogAdmin):
    list_display = ('code', 'subject', 'position', 'title', 'title_kk')
    list_filter = ('subject',)
    list_select_related = ('subject',)
    autocomplete_fields = ('subject',)

    def get_readonly_fields(self, request, obj=None):
        fields = super().get_readonly_fields(request, obj)
        return fields + ('subject',) if obj and obj.pk and obj.lessons.exists() else fields


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'title') 
    search_fields = ('title',)     

class CourseAdminForm(forms.ModelForm):
    class Meta:
        model = Course
        fields = '__all__'

    def clean_cover_image(self):
        return clean_course_cover(self.cleaned_data['cover_image'])


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    form = CourseAdminForm
    readonly_fields = ('program_subject', 'language')
    # Добавили 'status', чтобы сразу видеть состояние курса
    list_display = ('title', 'teacher', 'category', 'status', 'price', 'created_at') 
    
    # Добавили 'status' в фильтры сбоку (удобно искать "На модерации")
    list_filter = ('status', 'category', 'teacher') 
    
    # Добавили поиск по имени учителя
    search_fields = ('title', 'description', 'teacher__username', 'teacher__email') 
    
    #  Позволяет менять статус (одобрять/отклонять) прямо в таблице списка курсов!
    list_editable = ('status',) 

@admin.register(Lesson)
class LessonAdmin(admin.ModelAdmin):
    readonly_fields = ('topic',)

    def get_readonly_fields(self, request, obj=None):
        return ('topic', 'course') if obj and obj.topic_id else ('topic',)
    list_display = ('title', 'course', 'order') 
    list_filter = ('course',) 
    ordering = ('course', 'order') 

@admin.register(LessonStep)
class LessonStepAdmin(admin.ModelAdmin):
    list_display = ('lesson', 'step_type', 'order')
    list_filter = ('step_type', 'lesson__course')

@admin.register(Enrollment)
class EnrollmentAdmin(admin.ModelAdmin):
    list_display = ('student', 'course', 'enrolled_at')
    list_filter = ('course', 'student')
    search_fields = ('student__username', 'course__title')

@admin.register(StepProgress)
class StepProgressAdmin(admin.ModelAdmin):
    list_display = ('student', 'step', 'is_completed', 'score_earned')
    # Добавил удобный фильтр по пройденным шагам и курсам
    list_filter = ('is_completed', 'step__lesson__course')
    search_fields = ('student__username',)

@admin.register(B2BLead)
class B2BLeadAdmin(admin.ModelAdmin):
    # Эти поля будут отображаться в виде колонок в списке
    list_display = ('company', 'name', 'email', 'target_course', 'status', 'created_at')
    # Добавляем панель фильтрации справа
    list_filter = ('status', 'created_at')
    # Добавляем строку поиска
    search_fields = ('company', 'name', 'email')

@admin.register(CorporateInvite)
class CorporateInviteAdmin(admin.ModelAdmin):
    list_display = ('code', 'course', 'lead', 'used_count', 'max_uses', 'is_active', 'created_at')
    list_filter = ('is_active', 'course')
    search_fields = ('code', 'lead__company')
